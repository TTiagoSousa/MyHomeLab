import { WorkflowNode } from '../workflow.types';

/**
 * Os passos que mudam coisas mas que, corridos outra vez, dão o mesmo: pôr ou tirar uma
 * etiqueta, arquivar, marcar como lido, correr as regras, abrir as atualizações para
 * estudo, atualizar as listas do AdGuard. Num reinício ou num tempo máximo a meio repetem-se
 * (como os que só leem); os outros (enviar, apagar, criar) não, porque podem já ter feito
 * a ação. É a única lista: o motor e o editor perguntam aqui.
 */
const REPEATABLE_GMAIL = new Set([
  'message.addLabel',
  'message.removeLabel',
  'message.markRead',
  'message.markUnread',
  'message.archive',
  'message.star',
  'thread.addLabel',
  'thread.removeLabel',
  'rules.run',
  'rules.doc',
]);

const REPEATABLE_APP = new Set([
  'updates.open',
  // A "Saúde dos discos": voltar a abrir o mesmo aviso não muda nada.
  'disks.check',
  'blocklists.refresh',
  'allowlists.refresh',
  // GitHub: fechar ou reabrir uma issue que já está assim não muda nada.
  'issue.close',
  'issue.reopen',
]);

export function isRepeatableWrite(
  node: Pick<WorkflowNode, 'type' | 'config'>,
): boolean {
  const operation =
    typeof node.config.operation === 'string' ? node.config.operation : '';
  if (node.type === 'gmail') return REPEATABLE_GMAIL.has(operation);
  if (node.type === 'update') return operation === 'update.open';
  return REPEATABLE_APP.has(operation);
}
