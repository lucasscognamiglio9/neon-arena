// Deterministic simulation primitives shared by the Colyseus room and the
// client-only Practice Mode. No network, Phaser, or platform APIs belong here.

import { xpForLevel } from "./constants.js";

export interface Vec { x: number; y: number; }

export function dist2(a: Vec, b: Vec): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function normalize(x: number, y: number): Vec {
  const len = Math.hypot(x, y);
  if (len === 0) return { x: 1, y: 0 };
  return { x: x / len, y: y / len };
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function moveClamped(
  pos: Vec,
  dir: Vec,
  speed: number,
  dt: number,
  bounds: { width: number; height: number },
  radius: number,
): Vec {
  return {
    x: clamp(pos.x + dir.x * speed * dt, radius, bounds.width - radius),
    y: clamp(pos.y + dir.y * speed * dt, radius, bounds.height - radius),
  };
}

export function nearestTarget<T extends Vec & { id: string }>(
  from: Vec,
  targets: Iterable<T>,
  maxRange: number,
): string | null {
  let best: string | null = null;
  let bestD = maxRange * maxRange;
  for (const target of targets) {
    const distance = dist2(from, target);
    if (distance < bestD) {
      bestD = distance;
      best = target.id;
    }
  }
  return best;
}

export function assistedAim(raw: Vec, toTarget: Vec | null, assist: number): Vec {
  if (!toTarget) return normalize(raw.x, raw.y);
  return normalize(raw.x * (1 - assist) + toTarget.x * assist, raw.y * (1 - assist) + toTarget.y * assist);
}

export interface LevelResult { level: number; xp: number; leveledUp: boolean; }

export function gainXp(level: number, xp: number, amount: number): LevelResult {
  let nextLevel = level;
  let total = xp + amount;
  let leveledUp = false;
  while (total >= xpForLevel(nextLevel)) {
    total -= xpForLevel(nextLevel);
    nextLevel += 1;
    leveledUp = true;
  }
  return { level: nextLevel, xp: total, leveledUp };
}

export interface BotView {
  x: number;
  y: number;
  weaponKind: "ranged" | "melee";
  preferredRange: number;
  target: Vec | null;
}

export interface BotAction { moveX: number; moveY: number; aimX: number; aimY: number; fire: boolean; }

export function botDecision(view: BotView, strafeSign: number): BotAction {
  if (!view.target) return { moveX: 0, moveY: 0, aimX: 1, aimY: 0, fire: false };
  const toTarget = normalize(view.target.x - view.x, view.target.y - view.y);
  const distance = Math.hypot(view.target.x - view.x, view.target.y - view.y);
  if (view.weaponKind === "melee") {
    return { moveX: toTarget.x, moveY: toTarget.y, aimX: toTarget.x, aimY: toTarget.y, fire: true };
  }
  let move: Vec;
  if (distance > view.preferredRange * 1.15) move = toTarget;
  else if (distance < view.preferredRange * 0.85) move = { x: -toTarget.x, y: -toTarget.y };
  else move = { x: -toTarget.y * strafeSign, y: toTarget.x * strafeSign };
  return { moveX: move.x, moveY: move.y, aimX: toTarget.x, aimY: toTarget.y, fire: true };
}

export function segCircleHit(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const length2 = dx * dx + dy * dy;
  let t = length2 === 0 ? 0 : ((cx - ax) * dx + (cy - ay) * dy) / length2;
  t = clamp(t, 0, 1);
  const px = ax + t * dx;
  const py = ay + t * dy;
  const ddx = cx - px;
  const ddy = cy - py;
  return ddx * ddx + ddy * ddy <= radius * radius;
}

export interface CombatMods {
  damageMult: number;
  projectileBonus: number;
  pierceBonus: number;
  speedMult: number;
}

export const NO_MODS: CombatMods = { damageMult: 1, projectileBonus: 0, pierceBonus: 0, speedMult: 1 };

export interface ShotSpec {
  vx: number;
  vy: number;
  dmg: number;
  pierce: number;
  radius: number;
  splashRadius: number;
  splashDamage: number;
}

export function computeShots(
  weapon: {
    damage: number;
    projectileSpeed?: number;
    projectileCount?: number;
    spreadDeg?: number;
    recoil?: number;
    pierce?: number;
    projectileRadius?: number;
    splashRadius?: number;
    splashDamage?: number;
  },
  aimX: number,
  aimY: number,
  mods: CombatMods = NO_MODS,
  recoilPhase = 0,
): ShotSpec[] {
  const base = normalize(aimX, aimY);
  const count = Math.max(1, (weapon.projectileCount ?? 1) + mods.projectileBonus);
  const speed = (weapon.projectileSpeed ?? 600) * mods.speedMult;
  const spread = ((weapon.spreadDeg ?? 0) + (weapon.recoil ?? 0) * 8) * (Math.PI / 180);
  const baseAngle = Math.atan2(base.y, base.x);
  const shots: ShotSpec[] = [];
  for (let index = 0; index < count; index += 1) {
    let angle: number;
    if (spread >= Math.PI * 2 - 1e-6) angle = baseAngle + (index / count) * Math.PI * 2;
    else if (count === 1) angle = baseAngle + Math.sin(recoilPhase) * spread / 2;
    else angle = baseAngle - spread / 2 + (spread * index) / (count - 1);
    shots.push({
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      dmg: weapon.damage * mods.damageMult,
      pierce: (weapon.pierce ?? 0) + mods.pierceBonus,
      radius: weapon.projectileRadius ?? 3,
      splashRadius: weapon.splashRadius ?? 0,
      splashDamage: weapon.splashDamage ?? 0,
    });
  }
  return shots;
}

/** Targets inside a short-range cone (flamethrower tick / melee-compatible). */
export function coneHits<T extends Vec & { id: string }>(
  from: Vec,
  aimX: number,
  aimY: number,
  range: number,
  coneDeg: number,
  targets: Iterable<T>,
): string[] {
  const aim = normalize(aimX, aimY);
  const aimAngle = Math.atan2(aim.y, aim.x);
  const halfArc = (coneDeg * Math.PI) / 360;
  const hits: string[] = [];
  for (const target of targets) {
    const dx = target.x - from.x;
    const dy = target.y - from.y;
    if (dx * dx + dy * dy > range * range) continue;
    let difference = Math.abs(Math.atan2(dy, dx) - aimAngle);
    if (difference > Math.PI) difference = Math.PI * 2 - difference;
    if (difference <= halfArc) hits.push(target.id);
  }
  return hits;
}

export function meleeArcHits<T extends Vec & { id: string }>(
  from: Vec,
  aimX: number,
  aimY: number,
  weapon: { range?: number; arcDeg?: number },
  targets: Iterable<T>,
): string[] {
  const range = weapon.range ?? 70;
  const halfArc = ((weapon.arcDeg ?? 90) * Math.PI) / 360;
  const aim = normalize(aimX, aimY);
  const aimAngle = Math.atan2(aim.y, aim.x);
  const hits: string[] = [];
  for (const target of targets) {
    const dx = target.x - from.x;
    const dy = target.y - from.y;
    if (dx * dx + dy * dy > range * range) continue;
    let difference = Math.abs(Math.atan2(dy, dx) - aimAngle);
    if (difference > Math.PI) difference = Math.PI * 2 - difference;
    if (difference <= halfArc) hits.push(target.id);
  }
  return hits;
}

export function shrinkRadius(timeLeftFrac: number, maxR: number, minFrac = 0.3): number {
  const fraction = clamp(timeLeftFrac, 0, 1);
  const minR = maxR * minFrac;
  return minR + (maxR - minR) * fraction;
}

export function winnerByKills(players: Iterable<{ id: string; kills: number }>): string {
  let best = "";
  let bestKills = -1;
  for (const player of players) {
    if (player.kills > bestKills) {
      bestKills = player.kills;
      best = player.id;
    }
  }
  return best;
}

export function lastManStanding(players: Iterable<{ id: string; alive: boolean }>): { ended: boolean; winnerId: string } {
  const alive: string[] = [];
  let total = 0;
  for (const player of players) {
    total += 1;
    if (player.alive) alive.push(player.id);
  }
  return total >= 2 && alive.length <= 1
    ? { ended: true, winnerId: alive[0] ?? "" }
    : { ended: false, winnerId: "" };
}

export function matchEndCheck(
  players: Iterable<{ id: string; isBot: boolean; alive: boolean; kills: number }>,
  timeUp: boolean,
): { ended: boolean; winnerId: string } {
  const humans = [...players].filter((player) => !player.isBot);
  if (timeUp) return { ended: true, winnerId: winnerByKills(humans) };
  const aliveHumans = humans.filter((player) => player.alive);
  if (humans.length >= 2 && aliveHumans.length <= 1) return { ended: true, winnerId: aliveHumans[0]?.id ?? "" };
  if (humans.length === 1 && aliveHumans.length === 0) return { ended: true, winnerId: "" };
  return { ended: false, winnerId: "" };
}
