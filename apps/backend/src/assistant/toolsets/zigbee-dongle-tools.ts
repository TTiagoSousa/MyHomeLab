import { AgentTool } from '../claude-agent.client';
import { AgentContext } from '../agents/agent-context';
import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { refreshZigbeeDongleAccount } from 'src/connected-account/helpers/refreshZigbeeDongleAccount';
import { lisbonStamp } from 'src/utils/lisbonTime';

const fold = (text: string) => text.trim().toLowerCase();

const ACCOUNT = {
  type: 'string' as const,
  description: 'O dongle (nome ou endereço). Omite quando só há um ligado.',
};

const duration = (seconds: number | null) => {
  if (seconds === null) return '—';
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days
    ? `${days} d ${hours} h`
    : hours
      ? `${hours} h ${minutes} min`
      : `${minutes} min`;
};

const version = (current: string | null, latest: string | null) =>
  !current
    ? '?'
    : latest && latest !== current
      ? `${current} (há versão nova: ${latest})`
      : `${current}${latest ? ' (atualizado)' : ''}`;

/** O dongle a usar: o único, ou o que bate com o nome ou o endereço. */
async function zigbeeDongleTarget(
  context: AgentContext,
  wanted?: string,
): Promise<ConnectedAccount | string> {
  const accounts = (
    await context.connectedAccountRepository.findAllByUser(
      context.userId,
      ConnectionProvider.ZIGBEE_DONGLE,
    )
  ).filter((account) => account.isActive && account.baseUrl);
  if (!accounts.length) {
    return 'Não há nenhum SONOFF Dongle ligado. Liga-o em Apps ligadas → SONOFF Dongle.';
  }
  const label = (account: ConnectedAccount) =>
    `${account.displayName ?? 'Dongle'} (${account.baseUrl})`;
  const matches = wanted?.trim()
    ? accounts.filter((account) => fold(label(account)).includes(fold(wanted)))
    : accounts;
  if (matches.length !== 1) {
    return `Diz qual o dongle: ${accounts.map(label).join(', ')}.`;
  }
  return matches[0];
}

/** O SONOFF Dongle-M (coordenador Zigbee): só se lê, nunca se muda nada nele. */
export function buildZigbeeDongleTools(context: AgentContext): AgentTool[] {
  return [
    {
      name: 'zigbee_dongle_status',
      description:
        'O SONOFF Dongle (coordenador Zigbee da casa) agora: se responde, se o Home Assistant/Zigbee2MQTT está ligado a ele e há quanto tempo, o modo do chip Zigbee, as versões (e se há novas), o IEEE, o IP e as últimas notificações. Só lê.',
      inputSchema: { type: 'object', properties: { account: ACCOUNT } },
      handler: async (input: { account?: string }) => {
        const account = await zigbeeDongleTarget(context, input.account);
        if (typeof account === 'string') return account;
        try {
          const status = await refreshZigbeeDongleAccount(
            account.id,
            context.userId,
            context.connectedAccountRepository,
          );
          const name = account.displayName ?? 'SONOFF Dongle';
          const dongle = status.dongle;
          if (!dongle) {
            return [
              `${name} (${account.baseUrl}): ${status.online ? 'responde, mas não deu para entrar' : 'não responde'}.`,
              status.error ? `Motivo: ${status.error}` : '',
              status.passwordRequired
                ? 'Para ver os detalhes, liga-o outra vez com a password do painel dele.'
                : '',
            ]
              .filter(Boolean)
              .join('\n');
          }
          return [
            `${dongle.name ?? name} (${dongle.model}, ${account.baseUrl}) — ligado.`,
            `Home Assistant/Zigbee2MQTT: ${dongle.haConnected === null ? '?' : dongle.haConnected ? `ligado há ${duration(dongle.connectedFor)}` : 'NÃO está ligado'}.`,
            `Chip Zigbee (MG24): modo ${dongle.mg24Mode ?? '?'}, firmware ${version(dongle.mg24Firmware, dongle.mg24Latest)}${dongle.baudrate ? `, ${dongle.baudrate} baud` : ''}${dongle.ieee ? `, IEEE ${dongle.ieee}` : ''}.`,
            `ESP32: ${version(dongle.esp32Version, dongle.esp32Latest)}; ligado há ${duration(dongle.uptime)}.`,
            `Rede: ${dongle.network ?? '?'} · IP ${dongle.ip ?? '?'} · MAC ${dongle.mac ?? '?'}.`,
            dongle.notifications.length
              ? `Últimas notificações:\n${dongle.notifications
                  .map(
                    (item) =>
                      `- ${item.at ? `${lisbonStamp(item.at)} · ` : ''}${item.text}`,
                  )
                  .join('\n')}`
              : '',
          ]
            .filter(Boolean)
            .join('\n');
        } catch (error) {
          return `Falhou: ${error instanceof Error ? error.message : String(error)}`;
        }
      },
    },
  ];
}
