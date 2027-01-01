import { assistantPermissionKey } from '@myhomelab/shared';
import { AppAccessLevel } from 'src/generated/prisma/client/client';

/** O que um MCP direto pode nesta volta: nada (sem ligação), só ler, ou ler e mudar. */
export type DirectMcpMode = 'none' | 'read' | 'write';

/**
 * O modo de um MCP direto: o acesso do agente à app, as permissões dele (Assistente →
 * Definições → Permissões) para a área e se é ele a falar. Sem leitura na área, o MCP
 * nem liga; sem escrita (ou num disparo), só as ferramentas que leem.
 */
export function directMcpMode(
  area: string,
  denied: string[],
  level: AppAccessLevel,
  userSpeaking: boolean,
): DirectMcpMode {
  if (
    level === AppAccessLevel.NONE ||
    denied.includes(assistantPermissionKey(area, 'read'))
  ) {
    return 'none';
  }
  if (
    level === AppAccessLevel.READ ||
    !userSpeaking ||
    denied.includes(assistantPermissionKey(area, 'write'))
  ) {
    return 'read';
  }
  return 'write';
}

/**
 * Apagar, enviar, reencaminhar, responder, repor: nunca pelo MCP direto. Isso passa
 * pelas ferramentas do MyHomeLab, com os cartões do chat e os travões delas.
 */
const DESTRUCTIVE =
  /(^|_)(delete|remove|destroy|drop|purge|trash|wipe|erase|uninstall|revoke|rollback|restore|reset|truncate|kill|send|forward|reply|cancel|unlink|unsubscribe|overwrite|book|pay|purchase|checkout|transfer)(_|$)/i;

/**
 * O nome em palavras separadas por "_": "deleteTrip", "send-email", "Trips.Remove" e
 * "HTTPDelete" ficam "delete_trip", "send_email", "trips_remove" e "http_delete".
 */
const words = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .toLowerCase();

export const isDestructiveMcpTool = (name: string) =>
  DESTRUCTIVE.test(words(name));

/**
 * A lista explícita das ferramentas permitidas de um MCP (mcp__<servidor>__<nome>), nunca
 * um *: as que leem e, no modo de escrita, as que mudam sem apagar (com allowDestructive,
 * no modo de escrita, também as de apagar). As de `never` (que devolvem segredos, por
 * exemplo) ficam sempre de fora.
 */
export function directAllowedTools<T extends { name: string }>(
  server: string,
  tools: T[],
  mode: DirectMcpMode,
  isRead: (tool: T) => boolean,
  never: ReadonlySet<string> = new Set(),
  allowDestructive = false,
): string[] {
  if (mode === 'none') return [];
  return tools
    .filter(
      (tool) =>
        !never.has(tool.name) &&
        (!isDestructiveMcpTool(tool.name) ||
          (allowDestructive && mode === 'write')) &&
        (mode === 'write' || isRead(tool)),
    )
    .map((tool) => `mcp__${server}__${tool.name}`);
}
