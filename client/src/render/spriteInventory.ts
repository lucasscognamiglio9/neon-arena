import { CREEP_TYPES, RARITY_COLOR, UPGRADES, getWeapon } from "@neon/shared";

/**
 * The procedural sprite contract shared by the gallery and the arena adapter.
 * This file is deliberately Phaser-free so it can be checked in Node/Vitest.
 */
export const SPRITE_ANIMATIONS = ["idle", "walk", "attack", "hit", "death"] as const;
export type SpriteAnimationName = (typeof SPRITE_ANIMATIONS)[number];

/**
 * Timing contract consumed by PixelSpriteView and the Visual Atlas timeline.
 * Keeping this table Phaser-free makes the animation language inspectable in
 * Node tests and prevents every entity from feeling like the same bobbing
 * mannequin. `durationMs` is the useful scrub window for one-shot clips;
 * looping clips use the same value as a deterministic preview cycle.
 */
export interface SpriteAnimationProfile {
  readonly fps: number;
  readonly durationMs: number;
  readonly loop: boolean;
  readonly emphasis: "breath" | "stride" | "impact" | "flash" | "collapse";
}

/** Perceptual keyframe count (not bitmap frame count) for procedural acting. */
export const SPRITE_ANIMATION_PHASES: Readonly<Record<SpriteAnimationName, number>> = {
  idle: 4,
  walk: 4,
  attack: 5,
  hit: 3,
  death: 5,
};

export type SpriteAnimationProfileMap = Readonly<Record<SpriteAnimationName, SpriteAnimationProfile>>;

export const SPRITE_DIRECTIONS = 8 as const;

export type SpriteInventoryKind =
  | "player"
  | "grunt"
  | "rusher"
  | "tank"
  | "elite"
  | "boss"
  | "ally"
  | "loot"
  | "power"
  | "weapon";

export interface SpriteInventoryEntry {
  readonly kind: SpriteInventoryKind;
  readonly motif: string;
  readonly source: "procedural-pixel";
  readonly animations: readonly SpriteAnimationName[];
  readonly directions: number;
  readonly weaponIds?: readonly string[];
  readonly creepKinds?: readonly string[];
  readonly upgradeIds?: readonly string[];
}

const ALL_ANIMATIONS = SPRITE_ANIMATIONS;

/**
 * Source-of-truth visual inventory. Gameplay IDs remain sourced from shared;
 * this table only describes how the procedural renderer presents them.
 */
export const PIXEL_SPRITE_INVENTORY: readonly SpriteInventoryEntry[] = [
  {
    kind: "player",
    motif: "hoplite helmet, laurel crest, round aegis and facing arm",
    source: "procedural-pixel",
    animations: ALL_ANIMATIONS,
    directions: SPRITE_DIRECTIONS,
  },
  {
    kind: "grunt",
    motif: "minotaur mask, horns and bronze jaw",
    source: "procedural-pixel",
    animations: ALL_ANIMATIONS,
    directions: SPRITE_DIRECTIONS,
    creepKinds: ["grunt"],
  },
  {
    kind: "rusher",
    motif: "Hermes dart with wing fins and an eye",
    source: "procedural-pixel",
    animations: ALL_ANIMATIONS,
    directions: SPRITE_DIRECTIONS,
    creepKinds: ["rusher"],
  },
  {
    kind: "tank",
    motif: "Aegis shield, column plates and bronze rivets",
    source: "procedural-pixel",
    animations: ALL_ANIMATIONS,
    directions: SPRITE_DIRECTIONS,
    creepKinds: ["tank"],
  },
  {
    kind: "elite",
    motif: "Medusa crown, eight rays and a hostile core",
    source: "procedural-pixel",
    animations: ALL_ANIMATIONS,
    directions: SPRITE_DIRECTIONS,
    creepKinds: ["elite"],
  },
  {
    kind: "boss",
    motif: "Hydra/kraken crown with three orbiting heads",
    source: "procedural-pixel",
    animations: ALL_ANIMATIONS,
    directions: SPRITE_DIRECTIONS,
  },
  {
    kind: "ally",
    motif: "oracle automaton with a laurel halo",
    source: "procedural-pixel",
    animations: ALL_ANIMATIONS,
    directions: SPRITE_DIRECTIONS,
  },
  {
    kind: "loot",
    motif: "facet-cut relic crystal with a weapon glyph",
    source: "procedural-pixel",
    animations: ["idle", "hit", "death"],
    directions: SPRITE_DIRECTIONS,
    weaponIds: ["pistol", "shotgun", "rifle", "smg", "flamethrower", "rocket"],
  },
  {
    kind: "power",
    motif: "Olympian rune shard with a rotating sigil",
    source: "procedural-pixel",
    animations: ["idle", "hit", "death"],
    directions: SPRITE_DIRECTIONS,
    upgradeIds: ["dmg", "rate", "multishot", "pierce", "projspeed", "speed", "hp"],
  },
  {
    kind: "weapon",
    motif: "pixel glyph rendered from the equipped weapon family",
    source: "procedural-pixel",
    animations: ["idle", "attack", "hit", "death"],
    directions: SPRITE_DIRECTIONS,
    weaponIds: ["pistol", "shotgun", "rifle", "smg", "flamethrower", "rocket"],
  },
] as const;

const profile = (
  idle: SpriteAnimationProfile,
  walk: SpriteAnimationProfile,
  attack: SpriteAnimationProfile,
  hit: SpriteAnimationProfile,
  death: SpriteAnimationProfile,
): SpriteAnimationProfileMap => ({ idle, walk, attack, hit, death });

const loop = (fps: number, durationMs: number, emphasis: "breath" | "stride"): SpriteAnimationProfile => ({
  fps,
  durationMs,
  loop: true,
  emphasis,
});
const shot = (fps: number, durationMs: number, emphasis: "impact" | "flash" | "collapse"): SpriteAnimationProfile => ({
  fps,
  durationMs,
  loop: false,
  emphasis,
});

/**
 * Entity-specific animation profiles. These are intentionally different by
 * kind: a rusher snaps and leaves a long trail, a tank turns slowly, while a
 * power shard has a quick rune pulse. The renderer still owns the bitmap; the
 * profile owns its timing/reading.
 */
export const SPRITE_ANIMATION_PROFILES: Readonly<Record<SpriteInventoryKind, SpriteAnimationProfileMap>> = {
  player: profile(loop(8, 900, "breath"), loop(10, 420, "stride"), shot(12, 280, "impact"), shot(12, 150, "flash"), shot(8, 800, "collapse")),
  grunt: profile(loop(8, 1_400, "breath"), loop(8, 600, "stride"), shot(10, 340, "impact"), shot(10, 180, "flash"), shot(8, 900, "collapse")),
  rusher: profile(loop(10, 520, "breath"), loop(12, 300, "stride"), shot(14, 220, "impact"), shot(14, 130, "flash"), shot(10, 680, "collapse")),
  tank: profile(loop(8, 2_000, "breath"), loop(8, 1_000, "stride"), shot(8, 460, "impact"), shot(8, 240, "flash"), shot(8, 1_050, "collapse")),
  elite: profile(loop(9, 700, "breath"), loop(10, 520, "stride"), shot(12, 260, "impact"), shot(14, 140, "flash"), shot(9, 820, "collapse")),
  boss: profile(loop(8, 2_200, "breath"), loop(8, 1_200, "stride"), shot(10, 620, "impact"), shot(10, 260, "flash"), shot(8, 1_250, "collapse")),
  ally: profile(loop(8, 850, "breath"), loop(9, 720, "stride"), shot(11, 320, "impact"), shot(12, 150, "flash"), shot(8, 820, "collapse")),
  loot: profile(loop(8, 1_500, "breath"), loop(8, 1_500, "breath"), shot(10, 300, "impact"), shot(12, 160, "flash"), shot(8, 700, "collapse")),
  power: profile(loop(10, 600, "breath"), loop(10, 600, "breath"), shot(10, 280, "impact"), shot(14, 130, "flash"), shot(9, 650, "collapse")),
  weapon: profile(loop(8, 1_100, "breath"), loop(8, 1_100, "breath"), shot(10, 300, "impact"), shot(12, 150, "flash"), shot(8, 760, "collapse")),
};

/** Return the immutable profile for a sprite kind, with a player fallback. */
export function getSpriteAnimationProfile(kind: string, animation: SpriteAnimationName = "idle"): SpriteAnimationProfile {
  return SPRITE_ANIMATION_PROFILES[kind as SpriteInventoryKind]?.[animation]
    ?? SPRITE_ANIMATION_PROFILES.player[animation];
}

export function spriteAnimationDuration(kind: string, animation: SpriteAnimationName): number {
  return getSpriteAnimationProfile(kind, animation).durationMs;
}

export function spriteAnimationFps(kind: string, animation: SpriteAnimationName): number {
  return getSpriteAnimationProfile(kind, animation).fps;
}

/** Deterministic collapse stage used by the renderer and Atlas scrubber. */
export function spriteDeathStage(kind: string, elapsedMs: number): number {
  const duration = spriteAnimationDuration(kind, "death");
  const left = Math.max(0, duration - Math.max(0, elapsedMs));
  return Math.min(3, 3 - Math.floor((left / duration) * 4));
}

export function spriteAnimationPhaseCount(animation: SpriteAnimationName): number {
  return SPRITE_ANIMATION_PHASES[animation];
}

/** Return the discrete perceptual phase at a scrubbed/live timeline position. */
export function spriteAnimationPhase(kind: string, animation: SpriteAnimationName, elapsedMs: number): number {
  const profile = getSpriteAnimationProfile(kind, animation);
  const duration = Math.max(1, profile.durationMs);
  const elapsed = profile.loop
    ? ((Math.max(0, elapsedMs) % duration) + duration) % duration
    : Math.min(duration, Math.max(0, elapsedMs));
  return Math.min(SPRITE_ANIMATION_PHASES[animation] - 1, Math.floor((elapsed / duration) * SPRITE_ANIMATION_PHASES[animation]));
}

export interface SpriteJointPose {
  x: number;
  y: number;
  rotation: number;
}

export interface SpriteRigPose {
  pelvis: SpriteJointPose;
  torso: SpriteJointPose;
  head: SpriteJointPose;
  leftUpperArm: SpriteJointPose;
  leftLowerArm: SpriteJointPose;
  leftHand: SpriteJointPose;
  rightUpperArm: SpriteJointPose;
  rightLowerArm: SpriteJointPose;
  rightHand: SpriteJointPose;
  leftUpperLeg: SpriteJointPose;
  leftLowerLeg: SpriteJointPose;
  leftFoot: SpriteJointPose;
  rightUpperLeg: SpriteJointPose;
  rightLowerLeg: SpriteJointPose;
  rightFoot: SpriteJointPose;
  weapon: SpriteJointPose & { parent: "rightHand" };
}

const RIG_AMPLITUDE: Readonly<Record<SpriteInventoryKind, number>> = {
  player: 1,
  ally: 0.58,
  grunt: 0.8,
  rusher: 1.3,
  tank: 0.5,
  elite: 1.1,
  boss: 0.7,
  loot: 0.5,
  power: 0.75,
  weapon: 0.42,
};

function joint(): SpriteJointPose { return { x: 0, y: 0, rotation: 0 }; }

export function createSpriteRigPose(): SpriteRigPose {
  return {
    pelvis: joint(), torso: joint(), head: joint(),
    leftUpperArm: joint(), leftLowerArm: joint(), leftHand: joint(),
    rightUpperArm: joint(), rightLowerArm: joint(), rightHand: joint(),
    leftUpperLeg: joint(), leftLowerLeg: joint(), leftFoot: joint(),
    rightUpperLeg: joint(), rightLowerLeg: joint(), rightFoot: joint(),
    weapon: { x: 0, y: 0, rotation: 0, parent: "rightHand" },
  };
}

function resetJoint(pose: SpriteRigPose): void {
  for (const name of [
    "pelvis", "torso", "head", "leftUpperArm", "leftLowerArm", "leftHand",
    "rightUpperArm", "rightLowerArm", "rightHand", "leftUpperLeg", "leftLowerLeg",
    "leftFoot", "rightUpperLeg", "rightLowerLeg", "rightFoot", "weapon",
  ] as const) {
    pose[name].x = 0;
    pose[name].y = 0;
    pose[name].rotation = 0;
  }
  pose.weapon.parent = "rightHand";
}

/**
 * Deterministic articulated pose output. Angles are radians and positions are
 * logical pixels relative to each joint pivot. Callers can reuse `out` in a
 * hot loop; tests can omit it and receive a fresh pose object.
 */
export function spriteRigPose(
  kind: string,
  animation: SpriteAnimationName,
  elapsedMs: number,
  out: SpriteRigPose = createSpriteRigPose(),
): SpriteRigPose {
  resetJoint(out);
  const safeKind = (kind in RIG_AMPLITUDE ? kind : "player") as SpriteInventoryKind;
  const a = RIG_AMPLITUDE[safeKind];
  const profile = getSpriteAnimationProfile(safeKind, animation);
  const duration = Math.max(1, profile.durationMs);
  const elapsed = profile.loop
    ? ((Math.max(0, elapsedMs) % duration) + duration) % duration
    : Math.min(duration, Math.max(0, elapsedMs));
  const cadence = Math.max(8, Math.min(14, Math.round(profile.fps * duration / 1000)));
  // Quantize joint output to the authored cadence; no blurred tweening sits
  // between pixel poses while scrubbing.
  const p = Math.round((elapsed / duration) * cadence) / cadence;
  const wave = Math.sin(p * Math.PI * 2);
  const half = Math.sin(p * Math.PI * 2 + Math.PI / 2);

  if (animation === "idle") {
    out.pelvis.y = wave * 1.5 * a;
    out.torso.y = wave * 0.45 * a;
    out.torso.rotation = half * 0.025 * a;
    out.head.y = -wave * 0.25 * a;
    out.head.rotation = -out.torso.rotation * 0.8;
    out.leftHand.y = wave * 0.4 * a;
    out.rightHand.y = -wave * 0.4 * a;
  } else if (animation === "walk") {
    // Two planted contacts per cycle. Feet stay at x=0; the root/pelvis moves
    // instead, so planted soles never slide.
    const step = Math.sin(p * Math.PI * 2);
    out.pelvis.y = (Math.abs(step) - 0.5) * 2.2 * a;
    out.pelvis.rotation = step * 0.035 * a;
    out.torso.rotation = step * 0.055 * a;
    out.head.y = -out.pelvis.y * 0.42;
    out.head.rotation = -out.torso.rotation * 0.9;
    out.leftUpperLeg.rotation = step * 0.42 * a;
    out.leftLowerLeg.rotation = Math.max(0, -step) * 0.55 * a;
    out.leftFoot.rotation = step * -0.14 * a;
    out.rightUpperLeg.rotation = -step * 0.42 * a;
    out.rightLowerLeg.rotation = Math.max(0, step) * 0.55 * a;
    out.rightFoot.rotation = step * 0.14 * a;
    out.leftUpperArm.rotation = -step * 0.24 * a;
    out.leftLowerArm.rotation = step * 0.15 * a;
    out.rightUpperArm.rotation = step * 0.24 * a;
    out.rightLowerArm.rotation = -step * 0.15 * a;
    out.leftHand.y = -step * 0.7 * a;
    out.rightHand.y = step * 0.7 * a;
  } else if (animation === "attack") {
    const melee = safeKind === "grunt" || safeKind === "rusher" || safeKind === "tank" || safeKind === "boss";
    if (melee) {
      // Hip/torso twist, shoulder→elbow→hand chain, then a low follow-through.
      const wind = p < 0.2 ? p / 0.2 : 0;
      const strike = p >= 0.2 && p < 0.52 ? (p - 0.2) / 0.32 : 0;
      const follow = p >= 0.52 ? Math.min(1, (p - 0.52) / 0.3) : 0;
      out.pelvis.y = (wind * 1.3 - strike * 1.7) * a;
      out.pelvis.rotation = (-wind * 0.14 + strike * 0.22 - follow * 0.08) * a;
      out.torso.rotation = (-wind * 0.22 + strike * 0.42 - follow * 0.16) * a;
      out.head.rotation = -out.torso.rotation * 0.42;
      out.rightUpperArm.rotation = (-wind * 1.65 + strike * 1.35 + follow * 0.25) * a;
      out.rightLowerArm.rotation = (-wind * 1.1 + strike * 0.9 + follow * 0.2) * a;
      out.rightHand.x = strike * 2.8 * a;
      out.rightHand.y = -strike * 1.4 * a;
      out.weapon.rotation = strike * 0.8 * a - follow * 0.35 * a;
      out.leftUpperArm.rotation = strike * -0.22 * a;
      out.leftLowerArm.rotation = strike * 0.16 * a;
      out.leftUpperLeg.rotation = -strike * 0.2 * a;
      out.rightUpperLeg.rotation = strike * 0.16 * a;
    } else {
      // Ranged: braced feet, small hip/torso recoil; weapon stays level and
      // follows the hand instead of sweeping the whole silhouette.
      const draw = p < 0.25 ? p / 0.25 : 0;
      const recoil = p >= 0.32 && p < 0.58 ? (p - 0.32) / 0.26 : 0;
      const settle = p >= 0.58 ? Math.min(1, (p - 0.58) / 0.3) : 0;
      out.pelvis.rotation = (-draw * 0.1 + recoil * 0.07 - settle * 0.03) * a;
      out.torso.rotation = (-draw * 0.26 + recoil * 0.16 - settle * 0.12) * a;
      out.head.rotation = -out.torso.rotation * 0.85;
      out.rightUpperArm.rotation = (-draw * 1.15 + recoil * 0.1 - settle * 0.1) * a;
      out.rightLowerArm.rotation = (-draw * 0.2 + recoil * 0.12) * a;
      out.rightHand.y = recoil * 0.65 * a;
      out.weapon.rotation = recoil * 0.14 * a;
      out.leftUpperLeg.rotation = -draw * 0.08 * a;
      out.rightUpperLeg.rotation = draw * 0.08 * a;
    }
  } else if (animation === "hit") {
    const recoil = p < 0.3 ? p / 0.3 : p < 0.72 ? 1 : 1 - (p - 0.72) / 0.28;
    const shake = p >= 0.3 && p < 0.72 ? Math.sin((p - 0.3) / 0.42 * Math.PI * 4) : 0;
    out.pelvis.x = -recoil * 2.4 * a;
    out.torso.x = -recoil * 1.3 * a + shake * 0.8 * a;
    out.head.x = -recoil * 0.8 * a - shake * 0.45 * a;
    out.torso.rotation = shake * 0.08 * a;
    out.head.rotation = -out.torso.rotation;
    out.rightUpperArm.rotation = -recoil * 0.2 * a;
    out.leftUpperArm.rotation = recoil * 0.2 * a;
  } else {
    const fall = Math.min(1, p * 1.25);
    out.pelvis.y = fall * 3.2 * a;
    out.pelvis.rotation = fall * 0.28 * a;
    out.torso.rotation = fall * 0.6 * a;
    out.head.rotation = fall * 0.35 * a;
    out.rightUpperArm.rotation = fall * 0.8 * a;
    out.leftUpperArm.rotation = -fall * 0.48 * a;
    out.rightUpperLeg.rotation = fall * 0.24 * a;
    out.leftUpperLeg.rotation = -fall * 0.18 * a;
  }
  out.weapon.x = out.rightHand.x;
  out.weapon.y = out.rightHand.y;
  out.weapon.rotation += out.rightHand.rotation;
  return out;
}

export const SPRITE_WEAPON_IDS = ["pistol", "shotgun", "rifle", "smg", "flamethrower", "rocket"] as const;
export const SPRITE_UPGRADE_IDS = ["dmg", "rate", "multishot", "pierce", "projspeed", "speed", "hp"] as const;

const INVENTORY_BY_KIND: Readonly<Record<SpriteInventoryKind, SpriteInventoryEntry>> = PIXEL_SPRITE_INVENTORY.reduce(
  (out, entry) => {
    out[entry.kind] = entry;
    return out;
  },
  {} as Record<SpriteInventoryKind, SpriteInventoryEntry>,
);

/** Return the inventory entry without exposing mutable internals. */
export function getSpriteInventory(kind: string): SpriteInventoryEntry | undefined {
  return INVENTORY_BY_KIND[kind as SpriteInventoryKind];
}

/** Unknown server creep kinds intentionally fall back to the grunt silhouette. */
export function spriteKindForCreep(kind: string): Exclude<SpriteInventoryKind, "player" | "loot" | "power" | "weapon"> {
  if (kind === "rusher" || kind === "tank" || kind === "elite") return kind;
  if (kind === "boss") return "boss";
  if (kind === "ally") return "ally";
  return "grunt";
}

/** Resolve the accent color from shared gameplay data for gallery/adapters. */
export function spriteColorFor(kind: SpriteInventoryKind, id?: string): number {
  if (kind === "loot" && id) {
    const weapon = getWeapon(id);
    return weapon.id === id ? RARITY_COLOR[weapon.rarity] : RARITY_COLOR.comun;
  }
  if (kind === "power" && id && UPGRADES.some((upgrade) => upgrade.id === id)) return 0xb066ff;
  if ((kind === "grunt" || kind === "rusher" || kind === "tank" || kind === "elite") && CREEP_TYPES[kind]) {
    return CREEP_TYPES[kind].color;
  }
  if (kind === "player") return 0x39ff14;
  if (kind === "ally") return 0x44ffcc;
  if (kind === "boss") return 0xffb020;
  return 0x18e0ff;
}
