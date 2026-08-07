// Exact gameplay arsenal. The server/PracticeRoom are authoritative for
// cooldown, damage and collision; clients only use this data for feedback.

export type WeaponKind = "ranged";
export type WeaponAttack = "bullet" | "spread" | "beam" | "flame" | "rocket";
export type Rarity = "comun" | "raro" | "epico" | "legendario";

export interface Weapon {
  id: string;
  name: string;
  kind: WeaponKind;
  attack: WeaponAttack;
  rarity: Rarity;
  damage: number;
  cooldown: number; // segundos entre ataques
  range: number; // alcance efectivo para aim/AI/feedback
  recoil: number; // kick visual/aim scalar; 0 = estable
  projectileSpeed?: number;
  projectileCount?: number;
  spreadDeg?: number;
  pierce?: number;
  projectileRadius?: number;
  splashRadius?: number;
  splashDamage?: number; // multiplicador del daño directo (rocket)
  coneDeg?: number; // ancho de llama en grados
  arcDeg?: number; // legacy sim helper; no current archetype is melee
  /**
   * Authored barrel geometry, measured outward from the actor's collision
   * edge at PLAYER.radius=18.  Keeping this in the shared weapon contract
   * makes authoritative projectile spawn and client muzzle feedback agree.
   */
  muzzleReach: number;
  /** Signed perpendicular offset from the aim line at PLAYER.radius=18. */
  muzzleLateral: number;
}

export const RARITY_COLOR: Record<Rarity, number> = {
  comun: 0xb8c0d0,
  raro: 0x18e0ff,
  epico: 0xb066ff,
  legendario: 0xffb020,
};

export const WEAPONS = {
  pistol: {
    id: "pistol",
    name: "Pistola",
    kind: "ranged",
    attack: "bullet",
    rarity: "comun",
    damage: 10,
    cooldown: 0.24,
    range: 920,
    recoil: 0.04,
    projectileSpeed: 1000,
    projectileCount: 1,
    spreadDeg: 0,
    pierce: 0,
    projectileRadius: 3,
    muzzleReach: 29,
    muzzleLateral: 0,
  },
  shotgun: {
    id: "shotgun",
    name: "Escopeta",
    kind: "ranged",
    attack: "spread",
    rarity: "raro",
    damage: 9,
    cooldown: 0.72,
    range: 650,
    recoil: 0.42,
    projectileSpeed: 720,
    projectileCount: 3,
    spreadDeg: 22,
    pierce: 0,
    projectileRadius: 4,
    muzzleReach: 36,
    muzzleLateral: 0,
  },
  rifle: {
    id: "rifle",
    name: "Rifle",
    kind: "ranged",
    attack: "beam",
    rarity: "epico",
    damage: 48,
    cooldown: 1.05,
    range: 1400,
    recoil: 0.24,
    projectileSpeed: 1600,
    projectileCount: 1,
    spreadDeg: 0,
    pierce: 1,
    projectileRadius: 5,
    muzzleReach: 43,
    muzzleLateral: 0,
  },
  smg: {
    id: "smg",
    name: "Metralleta",
    kind: "ranged",
    attack: "bullet",
    rarity: "raro",
    damage: 4.5,
    cooldown: 0.085,
    range: 760,
    recoil: 0.2,
    projectileSpeed: 900,
    projectileCount: 1,
    spreadDeg: 8,
    pierce: 0,
    projectileRadius: 3,
    muzzleReach: 31,
    muzzleLateral: 0,
  },
  flamethrower: {
    id: "flamethrower",
    name: "Lanzallamas",
    kind: "ranged",
    attack: "flame",
    rarity: "epico",
    damage: 6,
    cooldown: 0.12,
    range: 250,
    recoil: 0.08,
    coneDeg: 42,
    muzzleReach: 34,
    muzzleLateral: 1,
  },
  rocket: {
    id: "rocket",
    name: "Lanzacohetes",
    kind: "ranged",
    attack: "rocket",
    rarity: "legendario",
    damage: 52,
    cooldown: 1.25,
    range: 1100,
    recoil: 0.5,
    projectileSpeed: 500,
    projectileCount: 1,
    spreadDeg: 1,
    pierce: 0,
    projectileRadius: 7,
    splashRadius: 125,
    splashDamage: 0.6,
    muzzleReach: 42,
    muzzleLateral: 0,
  },
} as const satisfies Record<string, Weapon>;

export type WeaponId = keyof typeof WEAPONS;

export interface MuzzlePoint {
  x: number;
  y: number;
}

/**
 * Resolve the exact world-space barrel endpoint for a weapon shot.
 *
 * `muzzleReach`/`muzzleLateral` are authored at the standard player radius
 * (18 world units) and scale with an entity's radius so a visual and an
 * authoritative projectile stay attached for every actor size.  The helper
 * accepts an arbitrary aim vector and never returns NaN for a zero vector.
 */
export function weaponMuzzleOrigin(
  x: number,
  y: number,
  aimX: number,
  aimY: number,
  weaponId: string,
  radius = 18,
): MuzzlePoint {
  const length = Math.hypot(aimX, aimY);
  const dx = length > 1e-6 ? aimX / length : 1;
  const dy = length > 1e-6 ? aimY / length : 0;
  const scale = Math.max(0, radius) / 18;
  const weapon = getWeapon(weaponId);
  const reach = radius + weapon.muzzleReach * scale;
  const lateral = weapon.muzzleLateral * scale;
  return {
    x: x + dx * reach - dy * lateral,
    y: y + dy * reach + dx * lateral,
  };
}

export const STARTER_WEAPON: WeaponId = "pistol";

export function getWeapon(id: string): Weapon {
  return WEAPONS[id as WeaponId] ?? WEAPONS[STARTER_WEAPON];
}

// El arma inicial no aparece como loot; las cinco restantes sí pueden cambiar
// el perfil de combate durante una partida.
export const EPIC_LOOT: readonly WeaponId[] = [
  "shotgun",
  "rifle",
  "smg",
  "flamethrower",
  "rocket",
];
