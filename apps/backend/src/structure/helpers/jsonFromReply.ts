/** O objeto JSON de uma resposta da IA (aceita um bloco ```json à volta ou texto antes e depois). */
export function jsonFromReply(
  reply: string,
): { nodes?: unknown; edges?: unknown } | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(reply);
  const text = fenced ? fenced[1] : reply;
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    return typeof parsed === 'object' && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}
