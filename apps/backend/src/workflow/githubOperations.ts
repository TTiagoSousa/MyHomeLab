/**
 * As operações do nó "GitHub": as issues, os pull requests e o CI (Actions) de um
 * repositório. As "write" mudam alguma coisa no GitHub (criar, comentar, fechar, reabrir)
 * e não correm a sério num "Testar passo" simulado.
 */
export const GITHUB_OPERATIONS = {
  'issues.list': { label: 'Ver as issues', write: false },
  'issue.get': { label: 'Ler uma issue', write: false },
  'issue.create': { label: 'Criar uma issue', write: true },
  'issue.comment': { label: 'Comentar uma issue', write: true },
  'issue.close': { label: 'Fechar uma issue', write: true },
  'issue.reopen': { label: 'Reabrir uma issue', write: true },
  'pulls.list': { label: 'Ver os pull requests', write: false },
  'runs.list': { label: 'Ver o CI (Actions)', write: false },
} as const;

export type GithubOperation = keyof typeof GITHUB_OPERATIONS;

export const githubOperation = (operation: unknown) =>
  GITHUB_OPERATIONS[operation as GithubOperation] as
    (typeof GITHUB_OPERATIONS)[GithubOperation] | undefined;
