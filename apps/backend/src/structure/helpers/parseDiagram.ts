import { BadRequestException } from '@nestjs/common';
import {
  Diagram,
  DiagramEdge,
  DiagramNode,
  DiagramStatusFrom,
  EDGE_KINDS,
  NODE_KINDS,
  REF_TYPES,
} from '../structure.types';

const MAX_NODES = 300;
const MAX_EDGES = 600;

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim()
    ? value.trim().slice(0, max)
    : undefined;

const number = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value)
    : undefined;

/** { workflowId, nodeId, key } → o alvo; null → tirar; outra coisa → não mexer. */
const statusFromOf = (value: unknown): DiagramStatusFrom | null | undefined => {
  if (value === null) return null;
  if (typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  const workflowId = text(raw.workflowId, 60);
  const nodeId = text(raw.nodeId, 120);
  const key = text(raw.key, 250);
  return workflowId && nodeId && key ? { workflowId, nodeId, key } : undefined;
};

const oneOf = <T extends string>(list: readonly T[], value: unknown) =>
  list.includes(value as T) ? (value as T) : undefined;

const objects = (value: unknown, what: string, max: number) => {
  if (value === undefined) return [];
  if (!Array.isArray(value))
    throw new BadRequestException(`${what} tem de ser uma lista.`);
  if (value.length > max)
    throw new BadRequestException(`No máximo ${max} ${what}.`);
  return value.filter(
    (item): item is Record<string, unknown> =>
      typeof item === 'object' && item !== null,
  );
};

/**
 * Lê um diagrama que veio de fora (da IA ou da página) e deixa só o que é válido: tipos
 * conhecidos, textos curtos, posições numéricas. Caixas sem nome e ligações sem pontas saem.
 */
export function parseDiagram(input: {
  nodes?: unknown;
  edges?: unknown;
}): Diagram {
  const nodes: DiagramNode[] = [];
  for (const raw of objects(input.nodes, 'caixas', MAX_NODES)) {
    const id = text(raw.id, 120);
    const label = text(raw.label, 80);
    if (!id || !label) continue;
    const refRaw = raw.ref as Record<string, unknown> | undefined;
    const refType = refRaw ? oneOf(REF_TYPES, refRaw.type) : undefined;
    const refId = refRaw ? text(refRaw.id, 120) : undefined;
    const statusFrom = statusFromOf(raw.statusFrom);
    nodes.push({
      id,
      kind: oneOf(NODE_KINDS, raw.kind) ?? 'custom',
      label,
      ...(text(raw.detail, 160) ? { detail: text(raw.detail, 160) } : {}),
      roomId: typeof raw.roomId === 'string' ? raw.roomId : null,
      ...(refType && refId ? { ref: { type: refType, id: refId } } : {}),
      ...(number(raw.x) !== undefined && number(raw.y) !== undefined
        ? { x: number(raw.x), y: number(raw.y) }
        : {}),
      ...(raw.manual === true ? { manual: true } : {}),
      ...(statusFrom !== undefined ? { statusFrom } : {}),
    });
  }
  const edges: DiagramEdge[] = [];
  for (const raw of objects(input.edges, 'ligações', MAX_EDGES)) {
    const source = text(raw.source, 120);
    const target = text(raw.target, 120);
    if (!source || !target) continue;
    const kind = oneOf(EDGE_KINDS, raw.kind);
    const label = text(raw.label, 60);
    edges.push({
      id: text(raw.id, 200) ?? `${source}->${target}`,
      source,
      target,
      ...(kind ? { kind } : {}),
      ...(label ? { label } : {}),
      ...(raw.manual === true ? { manual: true } : {}),
    });
  }
  return { nodes, edges };
}
