/** Um email por enviar: o rascunho do Gmail e o que o cartão mostra. */
export interface EmailSendPayload {
  accountEmail: string;
  draftId: string;
  mode: 'new' | 'reply' | 'forward';
  to: string;
  cc?: string;
  subject: string;
  text: string;
  attachments: string[];
  /** Destinatários com quem a conta nunca trocou emails (o cartão avisa). */
  newRecipients: string[];
}

export interface AgentToolChange {
  name: string;
  /** Altera alguma coisa (o cartão marca-a com ⚠). */
  write: boolean;
}

/** Criar, mudar ou apagar um agente: o pedido da ferramenta e o resumo para o cartão. */
export interface AgentChangePayload {
  action: 'create' | 'update' | 'delete';
  agentKey?: string;
  agentName: string;
  /** O que a ferramenta recebeu; volta a validar-se ao aprovar. */
  input: Record<string, unknown>;
  addedTools: AgentToolChange[];
  removedTools: string[];
  promptBefore?: string | null;
  promptAfter?: string | null;
  /** Os outros campos que mudam (nome, descrição, modelo, esforço, chefe, ligado). */
  changes: { field: string; before: string | null; after: string | null }[];
}

/**
 * Uma ferramenta que apaga ou não se desfaz, pedida no chat: corre (com o pedido tal e
 * qual) só quando ele aprova o cartão.
 */
export interface ToolRunPayload {
  tool: string;
  /** O pedido numa linha, para o cartão. */
  summary: string;
  /** Para reconhecer o mesmo pedido outra vez (substitui o cartão antigo). */
  inputKey: string;
  /** O que o "Sim, e não perguntes mais isto" passa a deixar correr nesta conversa. */
  rule?: ToolRule;
}

/** Uma regra "não perguntes mais": a chave e o que ele lê no botão. */
export interface ToolRule {
  key: string;
  label: string;
}

/** Instalar uma atualização: passa a Ready to update com o comentário. */
export interface UpdateInstallPayload {
  updateId: string;
  label: string;
  comment: string;
}
