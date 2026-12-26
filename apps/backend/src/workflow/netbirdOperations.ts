/**
 * As operações do nó "NetBird": só leituras (a VPN nunca se muda a partir de um workflow: as
 * mudanças são do Jarvis, com o sim dele num cartão). "peers.check" vê os peers em baixo e
 * fecha os avisos dos que voltaram (os avisos são deste workflow; no NetBird nada muda).
 */
export const NETBIRD_OPERATIONS = {
  'status.get': { label: 'Estado', write: false },
  'peers.list': { label: 'Peers', write: false },
  'peers.check': { label: 'Peers em baixo', write: false },
} as const;

export type NetbirdOperation = keyof typeof NETBIRD_OPERATIONS;

export const netbirdOperation = (operation: unknown) =>
  NETBIRD_OPERATIONS[operation as NetbirdOperation] as
    (typeof NETBIRD_OPERATIONS)[NetbirdOperation] | undefined;
