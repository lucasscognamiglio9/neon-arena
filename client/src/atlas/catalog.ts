// Visual Atlas catalog: data model plano y Phaser-free (igual que
// spriteInventory.ts) para poder verificarlo en Node/Vitest. Describe QUÉ
// entradas visuales existen en el juego; no asume ningún asset de imagen
// generado — las fuentes actuales son procedural (pixel/canvas).
//
// Los IDs de gameplay (armas, upgrades, creeps) NO se duplican acá: se
// referencian contra @neon/shared. Los IDs del atlas son URL-safe y estables
// (kebab-case, sin espacios ni acentos) para usarse en rutas tipo /atlas/:id.

import {
  CREEP_TYPES,
  UPGRADES,
  WEAPONS,
  ZONES,
  type Rarity,
} from "@neon/shared";
import {
  PIXEL_SPRITE_INVENTORY,
  type SpriteInventoryKind,
} from "../render/spriteInventory";
import { weaponVisualFor, type WeaponProjectileVisual } from "../render/weaponVisuals";
import { PICKUP_VISUAL_KINDS, pickupVisualFor } from "../render/pickupVisuals";

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export const ATLAS_CATEGORIES = [
  "characters",
  "creeps",
  "pickups",
  "weapons",
  "upgrades",
  "projectiles",
  "environment",
] as const;

export type AtlasCategory = (typeof ATLAS_CATEGORIES)[number];

const CATEGORY_LABELS: Record<AtlasCategory, string> = {
  characters: "Personajes",
  creeps: "Creeps",
  pickups: "Pickups",
  weapons: "Armas",
  upgrades: "Upgrades",
  projectiles: "Proyectiles",
  environment: "Entorno",
};

/** Label legible para una categoría (fallback: el id crudo). */
export function atlasCategoryLabel(category: string): string {
  return CATEGORY_LABELS[category as AtlasCategory] ?? category;
}

/** Orden estable de una categoría (índice en ATLAS_CATEGORIES; -1 si no existe). */
export function atlasCategoryOrder(category: string): number {
  return ATLAS_CATEGORIES.indexOf(category as AtlasCategory);
}

/** Categorías en su orden de presentación. */
export function orderedAtlasCategories(): readonly AtlasCategory[] {
  return ATLAS_CATEGORIES;
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

/** Origen visual de una entrada. Hoy todo es procedural; nada de assets. */
export type AtlasSource = "procedural-pixel" | "procedural-canvas";

export interface AtlasEntry {
  /** ID URL-safe y estable (kebab-case). */
  readonly id: string;
  readonly category: AtlasCategory;
  /** Nombre de display. */
  readonly name: string;
  /** Descripción corta del motivo visual. */
  readonly description: string;
  readonly source: AtlasSource;
  /** Kind del inventario de sprites pixel, si aplica. */
  readonly spriteKind?: SpriteInventoryKind;
  /** ID de gameplay en @neon/shared (arma, upgrade o creep), si aplica. */
  readonly refId?: string;
  readonly rarity?: Rarity;
  /** Orden dentro de la categoría. */
  readonly order: number;
}

const SPRITE_BY_KIND = new Map(PIXEL_SPRITE_INVENTORY.map((e) => [e.kind, e]));

function spriteEntry(
  kind: SpriteInventoryKind,
  category: AtlasCategory,
  id: string,
  name: string,
  order: number,
  refId?: string,
): AtlasEntry {
  const inv = SPRITE_BY_KIND.get(kind);
  return {
    id,
    category,
    name,
    description: inv?.motif ?? kind,
    source: "procedural-pixel",
    spriteKind: kind,
    refId,
    order,
  };
}

// --- characters / creeps: una entrada por kind de sprite -------------------

const CHARACTER_ENTRIES: readonly AtlasEntry[] = [
  spriteEntry("player", "characters", "player", "Jugador", 0),
  spriteEntry("ally", "characters", "ally", "Aliado", 1),
];

const CREEP_ENTRIES: readonly AtlasEntry[] = Object.keys(CREEP_TYPES).map((kind, i) =>
  spriteEntry(kind as SpriteInventoryKind, "creeps", `creep-${kind}`, CREEP_TYPES[kind].kind, i, kind),
);

const BOSS_ENTRY: AtlasEntry = spriteEntry("boss", "creeps", "creep-boss", "Boss", CREEP_ENTRIES.length);

// --- pickups ----------------------------------------------------------------

const PICKUP_ENTRIES: readonly AtlasEntry[] = [
  ...PICKUP_VISUAL_KINDS.map((kind, i): AtlasEntry => ({
    id: `pickup-${kind}`,
    category: "pickups",
    name: pickupVisualFor(kind).name,
    description: kind === "health"
      ? "Votivo de Asclepio: cruz y halo verde de recuperación"
      : "Aspis hoplita: hexágono azul y barrido de brillo",
    source: "procedural-canvas",
    refId: kind,
    order: i,
  })),
  ...Object.values(WEAPONS).map((weapon, i) =>
    spriteEntry("loot", "pickups", `loot-${weapon.id}`, `Loot · ${weapon.name}`, PICKUP_VISUAL_KINDS.length + i, weapon.id),
  ),
  ...UPGRADES.map((upgrade, i) =>
    spriteEntry("power", "pickups", `power-${upgrade.id}`, `Shard · ${upgrade.label}`, PICKUP_VISUAL_KINDS.length + Object.keys(WEAPONS).length + i, upgrade.id),
  ),
];

// --- weapons / upgrades: derivados de shared --------------------------------

const WEAPON_ENTRIES: readonly AtlasEntry[] = Object.values(WEAPONS).map((weapon, i) => ({
  id: `weapon-${weapon.id}`,
  category: "weapons",
  name: weapon.name,
  description: `${weapon.attack} — silueta pixel ${weaponVisualFor(weapon.id).hands === "one" ? "una mano" : "dos manos"}`,
  source: "procedural-pixel",
  spriteKind: "weapon",
  refId: weapon.id,
  rarity: weapon.rarity,
  order: i,
}));

const UPGRADE_ENTRIES: readonly AtlasEntry[] = UPGRADES.map((upgrade, i) => ({
  id: `upgrade-${upgrade.id}`,
  category: "upgrades",
  name: upgrade.label,
  description: upgrade.desc,
  source: "procedural-pixel",
  spriteKind: "power",
  refId: upgrade.id,
  order: i,
}));

// --- projectiles: uno por familia de arma -----------------------------------

/** Kind de núcleo de proyectil (espejo de ProjectileView, sin Phaser). */
export type AtlasProjectileKind = WeaponProjectileVisual;

/**
 * Familia de proyectil para cada uno de los seis IDs compartidos. Unknown IDs
 * intentionally fall back to the compact pistol dash used by ProjectileView.
 */
export function projectileKindForWeapon(weaponId: string): AtlasProjectileKind {
  return weaponVisualFor(weaponId).projectile;
}

const PROJECTILE_ENTRIES: readonly AtlasEntry[] = Object.values(WEAPONS).map((weapon, i) => ({
  id: `projectile-${weapon.id}`,
  category: "projectiles",
  name: `Proyectil ${weapon.name}`,
  description:
    `Núcleo ${projectileKindForWeapon(weapon.id)} · impacto ${weaponVisualFor(weapon.id).impact} con estela neon`,
  source: "procedural-canvas",
  refId: weapon.id,
  rarity: weapon.rarity,
  order: i,
}));

// --- environment ------------------------------------------------------------

const ENVIRONMENT_ENTRIES: readonly AtlasEntry[] = [
  {
    id: "env-background",
    category: "environment",
    name: "Fondo de arena",
    description: "Gradiente radial por zonas con grilla neon",
    source: "procedural-canvas",
    order: 0,
  },
  ...ZONES.map((zone, i): AtlasEntry => ({
    id: `env-zone-${zone.index}`,
    category: "environment",
    name: `Zona ${zone.name}`,
    description: `Anillo ${zone.index} — riesgo ${zone.risk}`,
    source: "procedural-canvas",
    order: 1 + i,
  })),
  {
    id: "env-props",
    category: "environment",
    name: "Props decorativos",
    description: "Ruinas y reliquias neon con layout por seed fija",
    source: "procedural-canvas",
    order: 1 + ZONES.length,
  },
  {
    id: "env-cover-columns",
    category: "environment",
    name: "Cobertura · Columnas",
    description: "Pilares circulares con huella rectangular compartida por el mapa",
    source: "procedural-canvas",
    order: 2 + ZONES.length,
  },
  {
    id: "env-cover-ruins",
    category: "environment",
    name: "Cobertura · Ruinas",
    description: "Bunkers de bloques de mármol con vanos y huella sólida",
    source: "procedural-canvas",
    order: 3 + ZONES.length,
  },
  {
    id: "env-cover-walls",
    category: "environment",
    name: "Cobertura · Muros",
    description: "Muros bajos segmentados: lectura clara de borde y cover",
    source: "procedural-canvas",
    order: 4 + ZONES.length,
  },
  {
    id: "env-cover-statues",
    category: "environment",
    name: "Props · Estatuas",
    description: "Silueta de busto/estatua para orientación en las ruinas",
    source: "procedural-canvas",
    order: 5 + ZONES.length,
  },
  {
    id: "env-cover-altars",
    category: "environment",
    name: "Props · Altares",
    description: "Pedestal escalonado con runa central y base de cover",
    source: "procedural-canvas",
    order: 6 + ZONES.length,
  },
  {
    id: "env-cover-barricades",
    category: "environment",
    name: "Cobertura · Barricadas",
    description: "Travesaños diagonales de madera/bronze con huella legible",
    source: "procedural-canvas",
    order: 7 + ZONES.length,
  },
  {
    id: "env-hazard",
    category: "environment",
    name: "Zona de peligro",
    description: "Borde magenta pulsante, chevrons y exterior rayado oscuro",
    source: "procedural-canvas",
    order: 8 + ZONES.length,
  },
  {
    id: "env-map",
    category: "environment",
    name: "Mapa / minimapa",
    description: "Arena completa, anillo que se cierra y zonas de riesgo",
    source: "procedural-canvas",
    order: 9 + ZONES.length,
  },
];

// ---------------------------------------------------------------------------
// Aggregate + helpers
// ---------------------------------------------------------------------------

export const ATLAS_ENTRIES: readonly AtlasEntry[] = [
  ...CHARACTER_ENTRIES,
  ...CREEP_ENTRIES,
  BOSS_ENTRY,
  ...PICKUP_ENTRIES,
  ...WEAPON_ENTRIES,
  ...UPGRADE_ENTRIES,
  ...PROJECTILE_ENTRIES,
  ...ENVIRONMENT_ENTRIES,
];

export function getAtlasEntry(id: string): AtlasEntry | undefined {
  return ATLAS_ENTRIES.find((entry) => entry.id === id);
}

export function atlasEntriesForCategory(category: AtlasCategory): readonly AtlasEntry[] {
  return ATLAS_ENTRIES.filter((entry) => entry.category === category);
}

const CUSTOM_ID_PREFIX = "custom-";
const URL_SAFE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Próximo ID libre para una entrada creada por el usuario: `custom-N` con el
 * menor N entero ≥ 1 que no colisione. URL-safe y estable por construcción.
 */
export function nextAtlasEntryId(entries: readonly AtlasEntry[] = ATLAS_ENTRIES): string {
  let max = 0;
  for (const entry of entries) {
    if (!entry.id.startsWith(CUSTOM_ID_PREFIX)) continue;
    const n = Number(entry.id.slice(CUSTOM_ID_PREFIX.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${CUSTOM_ID_PREFIX}${max + 1}`;
}

/** Valida que un ID sea URL-safe (kebab-case ASCII). */
export function isUrlSafeAtlasId(id: string): boolean {
  return URL_SAFE_ID.test(id);
}
