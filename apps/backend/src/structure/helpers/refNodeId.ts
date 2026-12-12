import { DiagramRefType } from '../structure.types';

/**
 * O id fixo de uma caixa que vem do MyHomeLab ("server:<id>", "guest:<servidor>:<vmid>"…):
 * o mesmo servidor tem sempre a mesma caixa, e a posição que ele lhe deu fica.
 */
export const refNodeId = (type: DiagramRefType, id: string) =>
  `${type}:${type === 'device' ? normalizeDeviceMac(id) : id}`;

/** O MAC de um aparelho sempre da mesma forma ("aa:bb:…"): o router escreve "AA-BB-…". */
export const normalizeDeviceMac = (mac: string) =>
  mac.trim().toLowerCase().replace(/-/g, ':');
