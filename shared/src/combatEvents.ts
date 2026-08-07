import type { WeaponId } from "./weapons.js";

/** One authoritative projectile created by a single weapon trigger. */
export interface ShotProjectileEvent {
  id: string;
  kind: WeaponId;
  vx: number;
  vy: number;
  radius: number;
  splashRadius: number;
}

/**
 * Authoritative fire seam.  One message is emitted per trigger (not once per
 * shotgun pellet), while `projectiles` retains each projectile's velocity and
 * type for deterministic trail/muzzle clients.
 */
export interface ShotEvent {
  id: string;
  shotId: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  aimX: number;
  aimY: number;
  weapon: WeaponId;
  projectiles: ShotProjectileEvent[];
}

/** A sustained flamethrower tick, repeated at weapon cooldown cadence. */
export interface FlameEvent {
  id: string;
  tick: number;
  x: number;
  y: number;
  originX: number;
  originY: number;
  aimX: number;
  aimY: number;
  range: number;
  coneDeg: number;
  duration: number;
  weapon: "flamethrower";
}

export type ProjectileImpactReason = "edge" | "obstacle" | "entity";

/** Point where an authoritative projectile stopped existing. */
export interface ImpactEvent {
  projectileId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  weapon: WeaponId;
  reason: ProjectileImpactReason;
  directHitId?: string;
  splashRadius: number;
}

/** Rocket/other splash impact, with the same point as the generic impact seam. */
export interface ExplosionEvent extends ImpactEvent {
  radius: number;
}
