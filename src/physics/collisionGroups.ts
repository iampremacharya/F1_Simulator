/**
 * Rapier 3D collision group bitmasks.
 * Upper 16 bits = membership mask; lower 16 bits = filter mask.
 */
export const LAYER_GROUND = 0x0001;
export const LAYER_BARRIER = 0x0002;
export const LAYER_PLAYER = 0x0004;
export const LAYER_AI = 0x0008;
export const LAYER_PROP = 0x0010;

export function makeCollisionGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export const GROUPS_GROUND = makeCollisionGroups(
  LAYER_GROUND,
  LAYER_PLAYER | LAYER_AI
);

export const GROUPS_BARRIER = makeCollisionGroups(
  LAYER_BARRIER,
  LAYER_PLAYER | LAYER_AI
);

export const GROUPS_PLAYER = makeCollisionGroups(
  LAYER_PLAYER,
  LAYER_GROUND | LAYER_BARRIER | LAYER_AI | LAYER_PROP
);

export const GROUPS_AI = makeCollisionGroups(
  LAYER_AI,
  LAYER_GROUND | LAYER_BARRIER | LAYER_PLAYER | LAYER_AI | LAYER_PROP
);

export const GROUPS_PROP = makeCollisionGroups(
  LAYER_PROP,
  LAYER_PLAYER | LAYER_AI
);
