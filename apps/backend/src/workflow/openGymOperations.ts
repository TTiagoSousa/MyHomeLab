/**
 * As operações do nó "openGym": uma por rota da API do openGym que o MyHomeLab conhece
 * (a saúde do servidor, o perfil, as rotinas, o plano da semana, os treinos, o catálogo
 * de exercícios e as atualizações). As "write" mudam alguma coisa no openGym (ou abrem
 * atualizações) e não correm a sério num "Testar passo" simulado.
 */
export const OPENGYM_OPERATIONS = {
  'health.get': { label: 'Estado do servidor', write: false },
  'profile.get': { label: 'Resumo do perfil', write: false },
  'routines.list': { label: 'Ver as rotinas', write: false },
  'week.get': { label: 'Ver o plano da semana', write: false },
  'workouts.list': { label: 'Ver os treinos', write: false },
  'exercises.search': { label: 'Procurar exercícios', write: false },
  'routine.create': { label: 'Criar uma rotina', write: true },
  'routine.delete': { label: 'Apagar uma rotina', write: true },
  'week.schedule': { label: 'Marcar uma rotina num dia', write: true },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type OpenGymOperation = keyof typeof OPENGYM_OPERATIONS;

export const openGymOperation = (operation: unknown) =>
  OPENGYM_OPERATIONS[operation as OpenGymOperation] as
    (typeof OPENGYM_OPERATIONS)[OpenGymOperation] | undefined;
