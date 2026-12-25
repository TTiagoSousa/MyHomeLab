import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { refreshZigbeeDongleAccount } from 'src/connected-account/helpers/refreshZigbeeDongleAccount';
import {
  ZigbeeDongleOperation,
  zigbeeDongleOperation,
} from '../zigbeeDongleOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "SONOFF Dongle", sem IA e só de leitura: o estado do coordenador Zigbee (se responde,
 * se o Home Assistant/Zigbee2MQTT está ligado, o modo, as versões) e as versões novas do
 * firmware. Desligado não faz falhar o passo: dá `online: false`, para um "Se" decidir.
 */

/** O dongle escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.ZIGBEE_DONGLE,
    )
  ).filter((account) => account.isActive && account.baseUrl);
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum SONOFF Dongle ligado. Liga-o em Apps ligadas → SONOFF Dongle.',
    );
  }
  const chosen = configText(context, 'accountId');
  const account = chosen
    ? accounts.find((item) => item.id === chosen)
    : accounts.length === 1
      ? accounts[0]
      : undefined;
  if (!account) {
    throw new Error(
      chosen
        ? 'O dongle escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} dongles ligados: escolhe um no passo.`,
    );
  }
  return account;
}

const newer = (current: string | null, latest: string | null) =>
  Boolean(current && latest && current !== latest);

/** O estado lido agora, com as fichas para os passos seguintes. */
async function read(account: ConnectedAccount, context: NodeContext) {
  const status = await refreshZigbeeDongleAccount(
    account.id,
    context.userId,
    context.deps.accounts,
  );
  const dongle = status.dongle;
  const esp32UpdateAvailable = newer(
    dongle?.esp32Version ?? null,
    dongle?.esp32Latest ?? null,
  );
  const mg24UpdateAvailable = newer(
    dongle?.mg24Firmware ?? null,
    dongle?.mg24Latest ?? null,
  );
  return {
    name: account.displayName ?? dongle?.name ?? 'SONOFF Dongle',
    status,
    dongle,
    esp32UpdateAvailable,
    mg24UpdateAvailable,
  };
}

async function statusGet(
  account: ConnectedAccount,
  context: NodeContext,
): Promise<NodeResult> {
  const { name, status, dongle, esp32UpdateAvailable, mg24UpdateAvailable } =
    await read(account, context);
  const haConnected = dongle?.haConnected ?? null;
  const notifications = dongle?.notifications ?? [];
  return {
    output: {
      name,
      online: status.online,
      loggedIn: status.loggedIn,
      error: status.error ?? '',
      haConnected,
      // Responde mas ninguém (Home Assistant/Zigbee2MQTT) está ligado à rede Zigbee.
      haDown: status.online && haConnected === false,
      connectedFor: dongle?.connectedFor ?? null,
      mode: dongle?.mg24Mode ?? '',
      esp32Version: dongle?.esp32Version ?? '',
      esp32Latest: dongle?.esp32Latest ?? '',
      mg24Firmware: dongle?.mg24Firmware ?? '',
      mg24Latest: dongle?.mg24Latest ?? '',
      esp32UpdateAvailable,
      mg24UpdateAvailable,
      updateAvailable: esp32UpdateAvailable || mg24UpdateAvailable,
      ieee: dongle?.ieee ?? '',
      ip: dongle?.ip ?? '',
      mac: dongle?.mac ?? '',
      uptime: dongle?.uptime ?? null,
      lastNotifications: notifications,
      lastNotification: notifications[0]?.text ?? '',
    },
    summary: !status.online
      ? `${name} não responde${status.error ? `: ${status.error}` : ''}`
      : !dongle
        ? `${name} responde (sem detalhes: ${status.error ?? 'sem password'})`
        : `${name}: Home Assistant ${haConnected === null ? '?' : haConnected ? 'ligado' : 'DESLIGADO'}, ${dongle.mg24Mode ?? 'modo ?'}`,
  };
}

/** As versões do ESP32 e do chip Zigbee contra as mais recentes que o dongle conhece. */
async function updatesList(
  account: ConnectedAccount,
  context: NodeContext,
): Promise<NodeResult> {
  const { name, dongle, esp32UpdateAvailable, mg24UpdateAvailable } =
    await read(account, context);
  if (!dongle) {
    throw new Error(
      `Não deu para entrar no ${name}: as versões só se leem com a password do painel.`,
    );
  }
  const updates = [
    ...(esp32UpdateAvailable
      ? [
          {
            title: 'ESP32',
            installed: dongle.esp32Version,
            latest: dongle.esp32Latest,
          },
        ]
      : []),
    ...(mg24UpdateAvailable
      ? [
          {
            title: 'Zigbee (MG24)',
            installed: dongle.mg24Firmware,
            latest: dongle.mg24Latest,
          },
        ]
      : []),
  ];
  return {
    output: {
      count: 2,
      pending: updates.length,
      updates,
      text: updates
        .map(
          (item) => `${name} ${item.title}: ${item.installed} → ${item.latest}`,
        )
        .join('\n'),
    },
    summary: updates.length
      ? `versões novas: ${updates.map((item) => `${item.title} ${item.latest}`).join(', ')}`
      : 'firmware na versão mais recente que o dongle conhece',
  };
}

const RUNNERS: Record<
  ZigbeeDongleOperation,
  (account: ConnectedAccount, context: NodeContext) => Promise<NodeResult>
> = {
  'status.get': statusGet,
  'updates.list': updatesList,
};

/** "SONOFF Dongle": a leitura escolhida no dongle escolhido. */
export const runZigbeeDongle: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!zigbeeDongleOperation(operation)) {
    throw new Error(
      `Escolhe a operação do SONOFF Dongle ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as ZigbeeDongleOperation](account, context);
};
