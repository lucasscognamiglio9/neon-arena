// Constantes compartidas entre cliente y servidor.
// El servidor es autoritativo; el cliente las usa para predicción/render.

export const ARENA = {
  width: 2400,
  height: 2400,
  tickRate: 20, // ticks de simulación por segundo en el server
  patchRate: 20, // envíos de estado por segundo a clientes
} as const;

export const PLAYER = {
  radius: 18,
  baseSpeed: 220, // px/seg
  baseHp: 100,
} as const;

export const ROOM_NAME = "arena";

// XP necesaria para alcanzar `level` (curva simple).
export function xpForLevel(level: number): number {
  return Math.floor(10 * level * Math.pow(1.25, level - 1));
}
