export const NODE_KINDS = [
  'internet',
  'router',
  'extender',
  'switch',
  'server',
  'guest',
  'app',
  'database',
  'device',
  'custom',
] as const;
export type DiagramNodeKind = (typeof NODE_KINDS)[number];

export const REF_TYPES = [
  'server',
  'guest',
  'router',
  'app',
  'database',
  'device',
] as const;
export type DiagramRefType = (typeof REF_TYPES)[number];

export const EDGE_KINDS = ['wan', 'lan', 'wifi', 'mesh', 'runs'] as const;
export type DiagramEdgeKind = (typeof EDGE_KINDS)[number];

/** O alvo de um passo "Ping" de onde vem o estado de uma caixa, escolhido à mão. */
export interface DiagramStatusFrom {
  workflowId: string;
  nodeId: string;
  key: string;
}

/**
 * Uma caixa do diagrama. As que vêm do MyHomeLab têm `ref` (o servidor, o CT/VM, o router,
 * a app, uma base de dados de uma app — "<app>:<base>" — ou o dispositivo) e um id fixo tirado dele, para as posições sobreviverem a cada
 * vez que a IA refaz o diagrama. `manual` = posta por ele: a IA nunca a apaga.
 */
export interface DiagramNode {
  id: string;
  kind: DiagramNodeKind;
  label: string;
  detail?: string;
  roomId?: string | null;
  ref?: { type: DiagramRefType; id: string };
  x?: number;
  y?: number;
  manual?: boolean;
  /** null = tirar a ligação (num gravar); sem o campo, fica a que havia. */
  statusFrom?: DiagramStatusFrom | null;
}

export interface DiagramEdge {
  id: string;
  source: string;
  target: string;
  kind?: DiagramEdgeKind;
  label?: string;
  manual?: boolean;
}

export interface Diagram {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}

/** O que existe numa casa, lido do MyHomeLab (é contra isto que se validam os `ref`). */
export interface StructureInventory {
  house: { id: string; name: string; address: string | null };
  rooms: { id: string; name: string }[];
  servers: {
    id: string;
    name: string;
    host: string;
    roomId: string | null;
    guests: {
      vmid: number;
      name: string;
      type: 'lxc' | 'qemu';
      status: string;
    }[];
    error?: string;
  }[];
  routers: {
    id: string;
    name: string;
    kind: 'router' | 'extender';
    host: string;
    roomId: string | null;
    devices?: {
      mac: string;
      name: string;
      ip: string;
      connection: string;
      apName?: string | null;
    }[];
    error?: string;
  }[];
  apps: {
    id: string;
    name: string;
    provider: string;
    host: string | null;
    serverId: string | null;
    vmid: number | null;
    /** A app onde esta corre (o Coolify que a publicou), ou null. */
    hostAppId?: string | null;
    /** A divisão, nas apps que estão na casa sem servidor (o dongle Zigbee, por exemplo). */
    roomId?: string | null;
    /** As bases de dados da app que os pings às bases conhecem (o nome de cada uma). */
    databases?: string[];
  }[];
}
