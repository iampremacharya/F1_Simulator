import type { CircuitDefinition } from '../../core/types.ts';
import { SILVERMERE_GP } from './silvermere.ts';
import { AURELIA_BAY } from './aureliaBay.ts';

export const CIRCUITS: CircuitDefinition[] = [SILVERMERE_GP, AURELIA_BAY];

export function getCircuitById(id: string): CircuitDefinition {
  return CIRCUITS.find((c) => c.id === id) ?? SILVERMERE_GP;
}
