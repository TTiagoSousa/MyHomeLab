/**
 * As ferramentas de escrita com uma ação que só lê ("list" nas gravações e nos backups):
 * essa ação conta como leitura nas permissões, para quem só pode ler ver a lista e uma
 * consulta não contar como escrita.
 */
const READ_ACTIONS: Record<string, string[]> = {
  dispatcharr_recordings: ['list'],
  dispatcharr_backups: ['list'],
  jellyfin_server_backup: ['list'],
  ha_backups: ['list'],
};

export function readOnlyAction(toolName: string, input: unknown): boolean {
  const action = (input as { action?: unknown } | null)?.action;
  return (
    typeof action === 'string' &&
    Boolean(READ_ACTIONS[toolName]?.includes(action))
  );
}
