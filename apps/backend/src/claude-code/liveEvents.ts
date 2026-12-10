/** O que o Claude Code vai fazendo, à medida que acontece (o chat mostra-o ao vivo). */
export type LiveEvent =
  | { type: 'text_start' }
  | { type: 'text'; delta: string }
  | { type: 'tool'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; id: string; output: string; isError: boolean }
  | { type: 'user_seen'; text: string };

interface ContentBlock {
  type?: string;
  text?: string;
  content?: unknown;
  tool_use_id?: string;
  is_error?: boolean;
}

/** O texto de um resultado de ferramenta (vem em texto ou em blocos). */
export function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return (content as ContentBlock[])
      .map((block) =>
        block.type === 'text' && typeof block.text === 'string'
          ? block.text
          : block.type === 'image'
            ? '[imagem]'
            : '',
      )
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

/**
 * Os eventos ao vivo de uma linha do stream: o texto (pelos pedaços parciais), o
 * resultado de cada ferramenta e o eco das mensagens dele (`isReplay`). As chamadas de
 * ferramentas vêm das mensagens completas (onToolUse), com o pedido inteiro.
 */
export function liveEventsOf(event: {
  type?: string;
  isReplay?: boolean;
  event?: {
    type?: string;
    content_block?: { type?: string };
    delta?: { type?: string; text?: string };
  };
  message?: { content?: unknown };
}): LiveEvent[] {
  if (event.type === 'stream_event' && event.event) {
    const inner = event.event;
    if (
      inner.type === 'content_block_start' &&
      inner.content_block?.type === 'text'
    ) {
      return [{ type: 'text_start' }];
    }
    if (
      inner.type === 'content_block_delta' &&
      inner.delta?.type === 'text_delta' &&
      inner.delta.text
    ) {
      return [{ type: 'text', delta: inner.delta.text }];
    }
    return [];
  }
  if (event.type !== 'user' || !event.message) return [];
  const content = event.message.content;
  if (event.isReplay) {
    return typeof content === 'string'
      ? [{ type: 'user_seen', text: content }]
      : [];
  }
  if (!Array.isArray(content)) return [];
  return (content as ContentBlock[])
    .filter((block) => block.type === 'tool_result' && block.tool_use_id)
    .map((block) => ({
      type: 'tool_result' as const,
      id: block.tool_use_id!,
      output: resultText(block.content),
      isError: Boolean(block.is_error),
    }));
}
