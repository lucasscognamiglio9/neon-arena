// Identidad visual de cada entidad: color + emoji + etiqueta + silueta.
// El objetivo es legibilidad instantánea: de un vistazo sabés qué es cada cosa.
//
// El `emoji` se conserva por compatibilidad con la leyenda/HUD (legend.ts, hud.ts
// los siguen usando como icono chico). Para el render in-game de entidades, sin
// embargo, ya NO usamos el emoji-sobre-disco: cada criatura/jugador se dibuja
// proceduralmente con Graphics neon (ver entityView.ts). Por eso cada look
// declara también un `kind` (qué silueta dibujar) y, para jugadores, una `faction`.

import { getWeapon } from "@neon/shared";

// Silueta procedural a dibujar. Los `creep*` son criaturas de la horda; los
// `player` comparten cuerpo de jugador (cambian solo color + brazo/arma).
export type EntityKind =
  | "player"
  | "creepGrunt"
  | "creepRusher"
  | "creepTank"
  | "creepElite"
  | "ally"
  | "loot";

export interface FactionLook {
  color: number;
  emoji: string; // icono chico (leyenda/HUD) — NO se usa en el render in-game
  label: string;
  kind: EntityKind; // silueta procedural que dibuja entityView.ts
}

// Facciones de "jugadores" (entidades con HP que actúan). Todas comparten la
// silueta `player`; lo que cambia es el color (y el arma en la mano).
export const SELF_LOOK: FactionLook = { color: 0x39ff14, emoji: "😎", label: "TÚ", kind: "player" };
export const RIVAL_LOOK: FactionLook = { color: 0x18e0ff, emoji: "🥷", label: "Rival", kind: "player" };
export const BOT_LOOK: FactionLook = { color: 0xb066ff, emoji: "🤖", label: "Bot", kind: "player" };
export const ALLY_LOOK: FactionLook = { color: 0x44ffcc, emoji: "😇", label: "Aliado", kind: "ally" };

// Creeps (la horda mala) por tipo. Cada uno tiene su propia silueta neon.
export const CREEP_LOOK: Record<string, FactionLook> = {
  grunt: { color: 0xff2d6b, emoji: "👾", label: "Grunt", kind: "creepGrunt" },
  rusher: { color: 0xff8a3d, emoji: "💨", label: "Rusher", kind: "creepRusher" },
  tank: { color: 0x9b2dff, emoji: "🦏", label: "Tank", kind: "creepTank" },
  elite: { color: 0xff00ff, emoji: "💀", label: "Elite", kind: "creepElite" },
};

export function creepLook(kind: string): FactionLook {
  return CREEP_LOOK[kind] ?? CREEP_LOOK.grunt;
}

// Emoji por arma (para mostrar qué lleva cada uno y qué es cada loot).
export const WEAPON_EMOJI: Record<string, string> = {
  pistol: "▰",
  shotgun: "▰▰",
  rifle: "━",
  smg: "▦",
  flamethrower: "♨",
  rocket: "△",
};

export function weaponEmoji(id: string): string {
  return WEAPON_EMOJI[id] ?? "🔫";
}

export function weaponLabel(id: string): string {
  return `${weaponEmoji(id)} ${getWeapon(id).name}`;
}

// Familia de silueta del arma en la mano del jugador (la lectura es la forma,
// no el emoji). Derivada del weaponId; barato y estable.
//   - "gun":    cañón/pistola con boca brillante (pistol/shotgun/rifle/smg).
//   - "flame":  nozzle ancho con piloto y cono persistente (flamethrower).
//   - "rocket": tubo largo con warhead y backblast (rocket).
export type WeaponShape = "gun" | "blade" | "hammer";

export const WEAPON_SHAPE: Record<string, WeaponShape> = {
  pistol: "gun",
  shotgun: "gun",
  rifle: "gun",
  smg: "gun",
  flamethrower: "gun",
  rocket: "gun",
};

export function weaponShape(id: string): WeaponShape {
  return WEAPON_SHAPE[id] ?? "gun";
}
