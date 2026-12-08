/**
 * O nome do MCP ligado diretamente numa ação ("no Trivago: trivago-accommodation-search"
 * → "Trivago"; "no Gmail (a@example.com): search" → "Gmail"), para o chat mostrar ao vivo
 * o que está a ser usado. As ferramentas do próprio MyHomeLab não contam.
 */
export function directMcpName(toolName: string, action: string): string | null {
  if (
    !toolName.startsWith('mcp__') ||
    toolName.startsWith('mcp__myhomelab__')
  ) {
    return null;
  }
  const match = /^no (.+?)(?: \([^)]*\))?: /.exec(action);
  return match ? match[1] : null;
}
