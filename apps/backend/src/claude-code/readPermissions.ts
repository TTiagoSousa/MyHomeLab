/**
 * Um caminho absoluto na forma das regras de permissões do Claude Code: //<caminho>, e no
 * Windows em POSIX com a letra da drive em minúscula (C:\Users\x → //c/Users/x).
 */
export function permissionPath(path: string): string {
  const posix = path.replace(/\\/g, '/').replace(/\/+$/, '');
  const drive = /^([A-Za-z]):\//.exec(posix);
  const rooted = drive
    ? `/${drive[1].toLowerCase()}${posix.slice(2)}`
    : posix.startsWith('/')
      ? posix
      : `/${posix}`;
  return `/${rooted}`;
}

/**
 * As regras do Read numa corrida com ficheiros: só a pasta dos ficheiros. A configuração
 * da corrida (mcp.json com os tokens, as instruções), o código do MyHomeLab, os .env e as
 * credenciais da máquina ficam negados — uma regra de negação ganha sempre a uma de
 * permissão. Vai em --settings (JSON): um caminho com espaços partia a lista do
 * --allowedTools.
 */
export function readPermissions(
  filesDir: string,
  deniedDirs: string[],
): { permissions: { allow: string[]; deny: string[] } } {
  const files = permissionPath(filesDir);
  // Uma pasta negada que contenha a dos ficheiros (a casa do utilizador, no Windows)
  // tirava-lhe a leitura: essa fica de fora.
  const denied = deniedDirs
    .map(permissionPath)
    .filter((dir) => !`${files}/`.startsWith(`${dir}/`));
  return {
    permissions: {
      allow: [`Read(${files}/**)`, 'Read(./files/**)'],
      deny: [
        ...denied.map((dir) => `Read(${dir}/**)`),
        'Read(**/.env)',
        'Read(**/.env.*)',
        'Read(**/mcp.json)',
        'Read(~/.claude/**)',
        'Read(~/.claude.json)',
        'Read(~/.ssh/**)',
        'Read(~/.config/**)',
      ],
    },
  };
}
