/**
 * O endereço web do repositório a partir do URL do remote do git: aceita https
 * (sem as credenciais que lá estejam) e SSH (git@host:dono/repo.git ou
 * ssh://git@host/dono/repo.git). Null se não for nenhum destes.
 */
export function repoWebUrl(remote: string): string | null {
  const url = remote
    .trim()
    .replace(/\.git$/, '')
    .replace(/\/+$/, '');
  if (/^https?:\/\//.test(url)) return url.replace(/\/\/[^@/]+@/, '//');
  const ssh = /^ssh:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+)$/.exec(url);
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`;
  const scp = /^(?:[^@/]+@)?([^/:]+):(?!\/)(.+)$/.exec(url);
  if (scp) return `https://${scp[1]}/${scp[2]}`;
  return null;
}
