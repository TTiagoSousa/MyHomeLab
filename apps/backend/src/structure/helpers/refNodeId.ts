import { DiagramRefType } from '../structure.types';

/**
 * O id fixo de uma caixa que vem do MyHomeLab ("server:<id>", "guest:<servidor>:<vmid>"…):
 * o mesmo servidor tem sempre a mesma caixa, e a posição que ele lhe deu fica.
 */
export const refNodeId = (type: DiagramRefType, id: string) => `${type}:${id}`;
