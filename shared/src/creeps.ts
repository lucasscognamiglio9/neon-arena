// Tipos de Creep (horda mala). El server deriva stats de acá por `kind`; el
// cliente deriva color/tamaño. El schema sólo guarda kind + hp (lean).

export interface CreepType {
  kind: string;
  hp: number;
  speed: number; // px/seg
  damage: number; // daño por contacto (por segundo aprox)
  radius: number;
  color: number;
  xp: number; // XP que da al morir
}

export const CREEP_TYPES: Record<string, CreepType> = {
  grunt: { kind: "grunt", hp: 10, speed: 90, damage: 8, radius: 12, color: 0xff2d6b, xp: 5 },
  rusher: { kind: "rusher", hp: 6, speed: 205, damage: 6, radius: 9, color: 0xff8a3d, xp: 6 },
  tank: { kind: "tank", hp: 36, speed: 48, damage: 16, radius: 22, color: 0x9b2dff, xp: 18 },
  elite: { kind: "elite", hp: 16, speed: 120, damage: 12, radius: 14, color: 0xff00ff, xp: 9 },
};

export function getCreepType(kind: string): CreepType {
  return CREEP_TYPES[kind] ?? CREEP_TYPES.grunt;
}

// Stats del Ally (bot bueno neutral).
export const ALLY = {
  hp: 30,
  speed: 115,
  damage: 16, // por segundo a creeps en contacto
  radius: 13,
  color: 0x44ffcc,
  count: 3, // cuántos mantener vivos
} as const;

// Elige un tipo de creep según la oleada: más variedad y peligro con el tiempo.
export function rollCreepType(wave: number, rnd: () => number = Math.random): string {
  const r = rnd();
  // probabilidad de elite/rusher/tank sube con la oleada (cap)
  const pElite = Math.min(0.15, wave * 0.01);
  const pRusher = Math.min(0.35, 0.05 + wave * 0.02);
  const pTank = Math.min(0.2, wave * 0.012);
  // umbrales acumulados: elite < tank < rusher < grunt
  if (r < pElite) return "elite";
  if (r < pElite + pTank) return "tank";
  if (r < pElite + pTank + pRusher) return "rusher";
  return "grunt";
}
