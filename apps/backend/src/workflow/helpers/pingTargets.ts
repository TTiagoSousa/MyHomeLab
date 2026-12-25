import { MonitorKind } from 'src/generated/prisma/client/client';
import { appLabel } from 'src/docs/docs.service';
import { appMonitorTarget } from 'src/service-monitor/helpers/appMonitorTarget';
import { NodeContext, configList, configText } from '../nodes/nodeContext';
import { renderTemplate } from './renderTemplate';
import { tcpTarget } from './tcpTarget';

/** Um endereço que o passo "Ping" vai testar. */
export interface PingTarget {
  /** O que fica no assunto da notificação e da tarefa (a app ou o endereço). */
  key: string;
  name: string;
  url: string;
  kind: MonitorKind;
  server: string;
  vmid: number | null;
  accountId: string | null;
  serverConnectionId: string | null;
}

/** "https://a.b/c" → HTTP; "host:porta" → TCP; o resto não é um endereço. */
function parseAddress(text: string) {
  const value = text.trim();
  if (/^https?:\/\/\S+$/i.test(value)) {
    return { url: value, kind: MonitorKind.HTTP, name: new URL(value).host };
  }
  if (/^\[?[\w.:-]+\]?:\d+$/.test(value)) {
    return { url: value, kind: MonitorKind.TCP, name: value };
  }
  return null;
}

function addressTargets(text: string): PingTarget[] {
  const seen = new Set<string>();
  const targets: PingTarget[] = [];
  for (const line of text.split(/[\n,;]+/)) {
    const address = parseAddress(line);
    if (!address || seen.has(address.url)) continue;
    seen.add(address.url);
    targets.push({
      ...address,
      key: address.url,
      server: '',
      vmid: null,
      accountId: null,
      serverConnectionId: null,
    });
  }
  return targets;
}

/**
 * As apps ligadas que correm no servidor escolhido (todas, ou só as escolhidas): por HTTP
 * no endereço da app, ou por TCP no host:porta das que não falam HTTP (as bases de dados).
 */
async function serverTargets(context: NodeContext): Promise<PingTarget[]> {
  const serverId = configText(context, 'serverId');
  if (!serverId) throw new Error('Escolhe o servidor.');
  const server = await context.deps.prisma.serverConnection.findFirst({
    where: { id: serverId, userId: context.userId },
    select: { id: true, name: true },
  });
  if (!server) {
    throw new Error('O servidor escolhido já não está ligado: escolhe outro.');
  }
  const chosen = configList(context, 'accountIds');
  const accounts = (
    await context.deps.accounts.findAllByUser(context.userId)
  ).filter(
    (account) =>
      account.isActive &&
      account.serverConnectionId === server.id &&
      (!chosen.length || chosen.includes(account.id)),
  );
  const targets: PingTarget[] = [];
  for (const account of accounts) {
    const http = appMonitorTarget(account);
    const url = http ?? tcpTarget(account.baseUrl);
    if (!url) continue;
    targets.push({
      key: account.id,
      name: appLabel(account),
      url,
      kind: http ? MonitorKind.HTTP : MonitorKind.TCP,
      server: server.name,
      vmid: account.guestVmid,
      accountId: account.id,
      serverConnectionId: server.id,
    });
  }
  return targets;
}

/**
 * As apps ligadas escolhidas, estejam onde estiverem (também as que vivem na casa sem
 * servidor, como o SONOFF Dongle). Sem nenhuma escolhida, todas as dos `providers` do passo
 * (o que os modelos usam: ex. todos os dongles Zigbee). Levam o id da app, por isso a caixa
 * dela na Estrutura e o serviço dela ficam com a cor deste ping.
 */
async function appTargets(context: NodeContext): Promise<PingTarget[]> {
  const chosen = configList(context, 'accountIds');
  const providers = configList(context, 'providers');
  if (!chosen.length && !providers.length) {
    throw new Error('Escolhe as apps que o passo testa.');
  }
  const [accounts, servers] = await Promise.all([
    context.deps.accounts.findAllByUser(context.userId),
    context.deps.prisma.serverConnection.findMany({
      where: { userId: context.userId },
      select: { id: true, name: true },
    }),
  ]);
  const serverName = new Map(servers.map((server) => [server.id, server.name]));
  const targets: PingTarget[] = [];
  for (const account of accounts) {
    if (!account.isActive) continue;
    if (
      chosen.length
        ? !chosen.includes(account.id)
        : !providers.includes(account.provider)
    )
      continue;
    const http = appMonitorTarget(account);
    const url = http ?? tcpTarget(account.baseUrl);
    if (!url) continue;
    targets.push({
      key: account.id,
      name: appLabel(account),
      url,
      kind: http ? MonitorKind.HTTP : MonitorKind.TCP,
      server: account.serverConnectionId
        ? (serverName.get(account.serverConnectionId) ?? '')
        : '',
      vmid: account.guestVmid,
      accountId: account.id,
      serverConnectionId: account.serverConnectionId,
    });
  }
  if (!targets.length) {
    throw new Error(
      chosen.length
        ? 'As apps escolhidas já não estão ligadas (ou não têm endereço): escolhe outras.'
        : 'Não há nenhuma app ligada desse tipo para testar.',
    );
  }
  return targets;
}

/**
 * O que o passo testa, conforme o modo: um endereço, uma lista, as apps de um servidor ou
 * as apps escolhidas.
 */
export async function pingTargets(context: NodeContext): Promise<PingTarget[]> {
  const mode = configText(context, 'mode') || 'server';
  if (mode === 'server') return serverTargets(context);
  if (mode === 'apps') return appTargets(context);
  const text = renderTemplate(
    configText(context, mode === 'urls' ? 'urls' : 'url'),
    context.outputs,
  );
  const targets = addressTargets(text);
  if (!targets.length) {
    throw new Error(
      'Põe um endereço (https://… ou host:porta) para o passo testar.',
    );
  }
  return mode === 'url' ? targets.slice(0, 1) : targets;
}
