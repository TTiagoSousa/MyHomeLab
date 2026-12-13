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

/** O que o passo testa, conforme o modo: um endereço, uma lista ou as apps de um servidor. */
export async function pingTargets(context: NodeContext): Promise<PingTarget[]> {
  const mode = configText(context, 'mode') || 'server';
  if (mode === 'server') return serverTargets(context);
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
