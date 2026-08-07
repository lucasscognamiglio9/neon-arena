// Zonas del mapa: fuente de verdad compartida (cliente render, minimapa, server).
// Son anillos concéntricos: el centro es la zona caliente (alto riesgo/recompensa),
// el borde es la más calma. El "anillo que se cierra" (battle-royale) es aparte:
// vive en ArenaState.zoneRadius y se contrae con el tiempo.

import { ARENA } from "./constants.js";

export interface ZoneDef {
  index: number;
  name: string;
  outerR: number; // radio exterior en px desde el centro
  color: number; // tinte de fondo de la zona
  gridColor: number; // color de la grilla/acento en la zona
  risk: number; // 0..1 — peso de riesgo y de recompensa (loot/creeps duros)
}

export const ARENA_CENTER = { x: ARENA.width / 2, y: ARENA.height / 2 };

// Radio hasta la esquina (cubre toda la arena).
export const ARENA_MAXR = Math.hypot(ARENA.width, ARENA.height) / 2;

// Anillos: núcleo → brasa → campo → borde. Tintes neón distintos por zona,
// pensados para mezclarse suave en las transiciones (gradiente radial).
export const ZONES: ZoneDef[] = [
  { index: 0, name: "Núcleo", outerR: ARENA_MAXR * 0.22, color: 0x2a0a16, gridColor: 0xff2d6b, risk: 1.0 },
  { index: 1, name: "Brasa", outerR: ARENA_MAXR * 0.46, color: 0x1d0a26, gridColor: 0xb066ff, risk: 0.65 },
  { index: 2, name: "Campo", outerR: ARENA_MAXR * 0.72, color: 0x0a1426, gridColor: 0x18e0ff, risk: 0.35 },
  { index: 3, name: "Borde", outerR: ARENA_MAXR * 1.02, color: 0x06121a, gridColor: 0x2bd49a, risk: 0.12 },
];

// Distancia al centro de la arena.
export function distToCenter(x: number, y: number): number {
  return Math.hypot(x - ARENA_CENTER.x, y - ARENA_CENTER.y);
}

// Zona en la que cae un punto (por radio).
export function zoneAt(x: number, y: number): ZoneDef {
  const d = distToCenter(x, y);
  for (const z of ZONES) if (d <= z.outerR) return z;
  return ZONES[ZONES.length - 1];
}

export function zoneRiskAt(x: number, y: number): number {
  return zoneAt(x, y).risk;
}

// Punto aleatorio sesgado hacia el centro (para loot/creeps de alto riesgo).
// bias 0 = uniforme, bias 1 = bien al centro.
export function biasedPoint(bias: number, rnd: () => number = Math.random): { x: number; y: number } {
  // r con sesgo: elevar a potencia >1 acerca al centro
  const t = Math.pow(rnd(), 1 + bias * 2);
  const r = t * ARENA_MAXR * 0.95;
  const a = rnd() * Math.PI * 2;
  return {
    x: ARENA_CENTER.x + Math.cos(a) * r,
    y: ARENA_CENTER.y + Math.sin(a) * r,
  };
}
