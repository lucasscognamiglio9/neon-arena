/**
 * Phaser-free weapon art contract shared by the live renderer and Visual Atlas.
 *
 * The arena deliberately has six names only. Keeping the visual vocabulary
 * here means a projectile, a held weapon, and an Atlas card cannot silently
 * drift into different silhouettes when the shared combat numbers change.
 */

export type WeaponVisualId =
  | "pistol"
  | "shotgun"
  | "rifle"
  | "smg"
  | "flamethrower"
  | "rocket";

export type WeaponProjectileVisual =
  | "pistol"
  | "pellet"
  | "beam"
  | "smg"
  | "flame"
  | "rocket";

export type WeaponMuzzleVisual = "star" | "fan" | "lance" | "burst" | "pilot" | "backblast";
export type WeaponImpactVisual = "ring" | "scatter" | "pierce" | "spark" | "burn" | "explosion";

export interface WeaponVisualSpec {
  readonly id: WeaponVisualId;
  readonly name: string;
  /** Authored pixel rows; the muzzle is the right-most physical feature. */
  readonly silhouette: readonly string[];
  /** Grip pivot in silhouette cells, measured from the top-left cell. */
  readonly handPivot: readonly [number, number];
  /** Muzzle cell in the same authored grid as `silhouette`. */
  readonly muzzleCell: readonly [number, number];
  /** Gameplay endpoint from actor centre at PLAYER.radius = 18. */
  readonly muzzleReach: number;
  /** Perpendicular muzzle offset at PLAYER.radius = 18. */
  readonly muzzleLateral: number;
  /** Canonical ground angle for a dropped weapon in the loot layer. */
  readonly pickupRotation: number;
  /** One-handed pistol; every other weapon is braced with two hands. */
  readonly hands: "one" | "two";
  readonly muzzle: WeaponMuzzleVisual;
  readonly projectile: WeaponProjectileVisual;
  readonly impact: WeaponImpactVisual;
  readonly accent: number;
  readonly outline: number;
}

const VISUALS: Record<WeaponVisualId, WeaponVisualSpec> = {
  pistol: {
    id: "pistol",
    name: "Pistola",
    // 3-part L read: slide, angled grip, and one-cell trigger guard.
    silhouette: [
      "...ooommmmmmo.",
      "..omllmmmmmmmo",
      ".ommmmmmmmmmee",
      ".omddddddom...",
      "..ommmmmom....",
      "...ommmom.....",
      "....omom......",
      "....od........",
      "....od........",
      "....od........",
    ],
    handPivot: [5, 5],
    muzzleCell: [13, 2],
    muzzleReach: 29,
    muzzleLateral: 0,
    pickupRotation: -0.24,
    hands: "one",
    muzzle: "star",
    projectile: "pistol",
    impact: "ring",
    accent: 0xffd60a,
    outline: 0x131b2e,
  },
  shotgun: {
    id: "shotgun",
    name: "Escopeta",
    // Wide stock + receiver + two parallel barrels are the defining read.
    silhouette: [
      "oom..................",
      "ommmmmoo.............",
      "omddddmmmmmmmmmmmoooo",
      "ommmmmmmmmmmmmmmmmmm.",
      "omllmmmmmmmmmmmmmmmmm",
      "ommmmmmmmmmmmmmmmmmm.",
      "ommmddmmmmmmmmmmmmmmm",
      "ommmmmmmmmmmmmmmmmmm.",
      ".ommmmmmmmmmmmmmmmmmm",
      "..ommmmmom...........",
      "...odddo.............",
    ],
    handPivot: [8, 6],
    muzzleCell: [19, 3],
    muzzleReach: 36,
    muzzleLateral: 0,
    pickupRotation: -0.12,
    hands: "two",
    muzzle: "fan",
    projectile: "pellet",
    impact: "scatter",
    accent: 0xff8f3d,
    outline: 0x2e211e,
  },
  rifle: {
    id: "rifle",
    name: "Rifle",
    // Long stock, box magazine, thin barrel, and top scope survive at 1×.
    silhouette: [
      "om......................",
      "ommmmmmmmmm..oo.........",
      "omddddddddmmmmmmmmmmmo..",
      "ommmmmmmmmmmmmmmmmmmmm..",
      "omllmmmmmmmmmmmmmmmmmm..",
      "ommmmmmmmmmmmmmmmmmmmm..",
      "ommmmmmmmmmmmmmmmmmmmm..",
      "ommmmmmmddmmmmmmmmmmmm..",
      ".ommmmmmmmmom...........",
      "..ommmmmmmom............",
      "...odddddo..............",
    ],
    handPivot: [9, 6],
    muzzleCell: [20, 3],
    muzzleReach: 43,
    muzzleLateral: 0,
    pickupRotation: -0.08,
    hands: "two",
    muzzle: "lance",
    projectile: "beam",
    impact: "pierce",
    accent: 0x00f0ff,
    outline: 0x101b2e,
  },
  smg: {
    id: "smg",
    name: "Metralleta",
    // Compact receiver, stubby barrel, forward grip, and long vertical mag.
    silhouette: [
      "...ommmmmmmmo...",
      "..ommmmmmmmmmo..",
      ".omddddddddmmmo.",
      ".ommmmmmmmmmmmm.",
      ".omllmmmmmmmmmm.",
      "..ommmmmmmmmmmmo",
      "...ommmddom.....",
      "....ommmom......",
      "....odddo.......",
      ".....om.........",
      ".....od.........",
    ],
    handPivot: [6, 6],
    muzzleCell: [15, 3],
    muzzleReach: 31,
    muzzleLateral: 0,
    pickupRotation: -0.2,
    hands: "two",
    muzzle: "burst",
    projectile: "smg",
    impact: "spark",
    accent: 0xff6b35,
    outline: 0x141822,
  },
  flamethrower: {
    id: "flamethrower",
    name: "Lanzallamas",
    // Two tanks, separated hose, receiver, and bell nozzle.
    silhouette: [
      "..oo.....oo..........",
      ".ommo...ommo.........",
      ".omll...omll.........",
      ".ommo...ommo.........",
      ".oddo...oddo.........",
      "...ommmmmmmmooo......",
      "....ommmmmmmmmmmmo...",
      "....omddddddmmmmmmmo.",
      ".....ommmmmmmmmmmmm..",
      "......ommmmmmmmo.....",
      "......odddddd........",
      ".......om............",
    ],
    handPivot: [10, 7],
    muzzleCell: [19, 7],
    muzzleReach: 34,
    muzzleLateral: 1,
    pickupRotation: -0.18,
    hands: "two",
    muzzle: "pilot",
    projectile: "flame",
    impact: "burn",
    accent: 0xff6b35,
    outline: 0x301928,
  },
  rocket: {
    id: "rocket",
    name: "Lanzacohetes",
    // Thick shoulder tube, pointed warhead, two rear fins, and top sight.
    silhouette: [
      "...oo...........oo....",
      "..ommo.........ommo...",
      ".ommmmmmmmmmmmmmmmmmo.",
      ".omddddddddddddddmmmo.",
      ".ommmmmmmmmmmmmmmmmmm.",
      ".omllmmmmmmmmmmmmmmmm.",
      ".ommmmmmmmmmmmmmmmmmm.",
      ".ommmmmmmmmmmmmmmmmmm.",
      "..ommmmmmmmmmmmmmmmm..",
      "...ommo.......ommo....",
      "....od.........od.....",
    ],
    handPivot: [8, 6],
    muzzleCell: [20, 3],
    muzzleReach: 42,
    muzzleLateral: 0,
    pickupRotation: -0.1,
    hands: "two",
    muzzle: "backblast",
    projectile: "rocket",
    impact: "explosion",
    accent: 0xff5b3d,
    outline: 0x271926,
  },
};

export const WEAPON_VISUALS: Readonly<Record<WeaponVisualId, WeaponVisualSpec>> = VISUALS;

/** Returns a legible pistol fallback for stale/deep-linked IDs. */
export function weaponVisualFor(id: string | undefined): WeaponVisualSpec {
  return (id && VISUALS[id as WeaponVisualId]) || VISUALS.pistol;
}

/** Stable list for Atlas controls and Phaser-free coverage tests. */
export const WEAPON_VISUAL_IDS: readonly WeaponVisualId[] = [
  "pistol",
  "shotgun",
  "rifle",
  "smg",
  "flamethrower",
  "rocket",
];
