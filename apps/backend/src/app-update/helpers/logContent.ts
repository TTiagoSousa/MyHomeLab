import { lisbonTime } from 'src/docs/docs.service';
import { STATUS_NAMES } from '../app-update.constants';
import { UpdateWithAccount } from '../app-update.types';
import { afterSection, report, sourcesList } from './reportSections';
import { appName, historyOf, isHostUpdate } from './updateFields';
import { PastStudy, currentStudyFrom, pastStudiesOf } from './pastStudies';

/** Uma mensagem da conversa na tarefa (dele ou de um agente). */
export interface LogMessage {
  at: Date;
  who: string;
  text: string;
}

const GROUP_NAMES: Record<string, string> = {
  system: 'Sistema',
  addons: 'Add-on',
  hacs: 'HACS',
  firmware: 'Firmware',
  other: 'Integração',
};

const MESSAGE_MAX = 2_000;

/** O que se atualiza, com as versões: a app, a peça do Home Assistant, o Proxmox VE ou os pacotes. */
const updateSubject = (update: UpdateWithAccount) => {
  const versions = `${update.fromVersion} → ${update.toVersion}`;
  if (update.componentTitle) {
    return `${appName(update)} · ${GROUP_NAMES[update.componentGroup ?? 'other'] ?? 'Integração'} ${update.componentTitle} ${versions}`;
  }
  if (isHostUpdate(update)) {
    return update.hostPackages !== null
      ? 'Proxmox · Pacotes do sistema'
      : `Proxmox VE ${versions}`;
  }
  return `${appName(update)} ${versions}`;
};

/** O nome do registo: "Estudo da atualização · Forgejo 15.0.0 → 17.0.1 · HomeLab". */
export function logTitle(update: UpdateWithAccount, server: string | null) {
  return [
    'Estudo da atualização',
    updateSubject(update),
    update.hostServer?.name ?? server,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** A conversa de um período (de um estudo até ao seguinte), ou null se não houve. */
function conversation(
  messages: LogMessage[],
  heading: string,
  from: Date,
  to: Date | null,
) {
  const inside = messages.filter(
    (message) => message.at >= from && (!to || message.at < to),
  );
  if (!inside.length) return null;
  const lines = inside.map((message) => {
    const text = message.text.slice(0, MESSAGE_MAX).replace(/\s*\n+\s*/g, ' ');
    return `- **${lisbonTime(message.at)} · ${message.who}:** ${text}`;
  });
  return [heading, ...lines].join('\n');
}

/** Um estudo anterior: o que concluiu, como acabou e a conversa desse tempo. */
function pastStudy(study: PastStudy, index: number, messages: LogMessage[]) {
  const studied = new Date(study.studiedAt ?? study.from);
  return [
    `### Estudo ${index + 1} · ${lisbonTime(studied)}`,
    `> Acabou em **${study.decision}**${study.risk ? ` · risco ${study.risk}` : ''}`,
    study.summary,
    study.recommendation
      ? `**O que aconselhou:** ${study.recommendation}`
      : null,
    study.question ? `**Perguntou:** ${study.question}` : null,
    conversation(
      messages,
      '#### Conversa',
      new Date(study.from),
      new Date(study.to),
    ),
    study.study
      ? `<details><summary>Detalhes técnicos do estudo ${index + 1}</summary>\n\n${study.study}\n\n</details>`
      : null,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * O registo (documento LOG): o relatório, a conversa, os detalhes, os estudos anteriores
 * (cada um com a conversa do seu tempo), as fontes e tudo o que aconteceu.
 */
export function logContent(
  update: UpdateWithAccount,
  server: string | null,
  messages: LogMessage[] = [],
) {
  const history = historyOf(update);
  const past = pastStudiesOf(update);
  return [
    `# ${logTitle(update, server)}`,
    `> Estado: **${STATUS_NAMES[update.status]}**` +
      (update.boardTaskKey ? ` · tarefa ${update.boardTaskKey}` : '') +
      ` · aberta a ${lisbonTime(update.createdAt)}` +
      (update.finishedAt ? ` · acabou a ${lisbonTime(update.finishedAt)}` : ''),
    past.length ? `## Estudo ${past.length + 1} (o de agora)` : null,
    ...report(update),
    conversation(messages, '## Conversa', currentStudyFrom(update), null),
    update.spec ? `## Especificação\n${update.spec}` : null,
    afterSection(update),
    update.study ? `## Detalhes técnicos\n${update.study}` : null,
    update.snapshotName ? `## Snapshot\n\`${update.snapshotName}\`` : null,
    past.length
      ? `## Estudos anteriores\n\n${past
          .map((study, index) => pastStudy(study, index, messages))
          .reverse()
          .join('\n\n')}`
      : null,
    sourcesList(update),
    history.length
      ? `## Histórico\n\n${history.map((entry) => `### ${lisbonTime(new Date(entry.at))}\n\n${entry.text}`).join('\n\n')}`
      : null,
  ]
    .filter(Boolean)
    .join('\n\n');
}
