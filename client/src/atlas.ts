import Phaser from "phaser";

document.querySelector("#atlas-boot-fallback")?.remove();
import { ARENA_CENTER, ARENA, ARENA_MAXR, RARITY_COLOR, WEAPONS, getWeapon, type WeaponId } from "@neon/shared";
import {
  PixelSpriteView,
  SPRITE_FACINGS,
  type PixelSpriteKind,
  type SpriteAnimation,
  type SpriteFacing,
} from "./render/pixelSpriteView";
import { ProjectileView, projectileTimelineForKind } from "./render/projectileView";
import { Props, type PropVisualKind } from "./render/props";
import { PickupView } from "./render/pickupView";
import { ZoneBackground } from "./render/zones";
import {
  SPRITE_ANIMATIONS,
  SPRITE_ANIMATION_PROFILES,
  getSpriteInventory,
  getSpriteAnimationProfile,
  spriteAnimationDuration,
  spriteColorFor,
} from "./render/spriteInventory";
import {
  ATLAS_CATEGORIES,
  ATLAS_ENTRIES,
  atlasCategoryLabel,
  atlasEntriesForCategory,
  getAtlasEntry,
  projectileKindForWeapon,
  type AtlasCategory,
  type AtlasEntry,
} from "./atlas/catalog";
import { parseAtlasQuery } from "./atlas/urlState";
import "./atlas.css";

type AtlasFilter = "all" | AtlasCategory;
type AtlasBackdrop = "void" | "zone" | "props";
type AtlasStateName = "ready" | "charging" | "hit" | "dead" | "invulnerable";

interface AtlasConfig {
  entryId: string;
  animation: SpriteAnimation;
  facing: SpriteFacing;
  state: AtlasStateName;
  scale: number;
  color: number;
  weaponId: string;
  effects: boolean;
  backdrop: AtlasBackdrop;
  compare: boolean;
  compareEntryId?: string;
  paused: boolean;
  speed: number;
  timeline: number;
}

const INITIAL_ENTRY = "player";
const INITIAL_CONFIG: AtlasConfig = {
  entryId: INITIAL_ENTRY,
  animation: "idle",
  facing: "E",
  state: "ready",
  scale: 1,
  color: 0x39ff14,
  weaponId: "pistol",
  effects: true,
  backdrop: "void",
  compare: false,
  paused: false,
  speed: 1,
  timeline: 0,
};

const FACING_VECTORS: Record<SpriteFacing, readonly [number, number]> = {
  E: [1, 0],
  SE: [1, 1],
  S: [0, 1],
  SW: [-1, 1],
  W: [-1, 0],
  NW: [-1, -1],
  N: [0, -1],
  NE: [1, -1],
};

const STATE_LABELS: Record<AtlasStateName, string> = {
  ready: "Ready",
  charging: "Charging",
  hit: "Hit flash",
  dead: "Death hold",
  invulnerable: "Invulnerable",
};

const FILTER_ALL = "all" as const;
const FILTER_ORDER: readonly AtlasFilter[] = [FILTER_ALL, ...ATLAS_CATEGORIES];

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Visual Atlas: missing #${id}`);
  return node as T;
}

function colorForEntry(entry: AtlasEntry): number {
  if (entry.spriteKind) return spriteColorFor(entry.spriteKind, entry.refId);
  if (entry.rarity) return RARITY_COLOR[entry.rarity];
  return 0x18e0ff;
}

function variantForEntry(entry: AtlasEntry): AtlasEntry | undefined {
  const siblings = atlasEntriesForCategory(entry.category).filter((candidate) => candidate.id !== entry.id);
  if (siblings.length === 0) return undefined;
  const index = atlasEntriesForCategory(entry.category).findIndex((candidate) => candidate.id === entry.id);
  return siblings[Math.max(0, index) % siblings.length];
}

function effectiveBackdrop(entry: AtlasEntry, backdrop: AtlasBackdrop): AtlasBackdrop {
  if (entry.category !== "environment") return backdrop;
  if (entry.id === "env-props" || entry.id === "env-map" || entry.id.startsWith("env-cover-")) return "props";
  return "zone";
}

function validWeaponId(id: string | undefined): WeaponId {
  return getWeapon(id ?? "pistol").id as WeaponId;
}

function propKindForEntry(entry: AtlasEntry): PropVisualKind | undefined {
  if (entry.id === "env-cover-columns") return "column";
  if (entry.id === "env-cover-ruins") return "ruin";
  if (entry.id === "env-cover-walls") return "wall";
  if (entry.id === "env-cover-statues") return "statue";
  if (entry.id === "env-cover-altars") return "altar";
  if (entry.id === "env-cover-barricades") return "barricade";
  return undefined;
}

/** Phaser scene used only by /atlas.html. Gameplay creates its own ArenaScene. */
class AtlasScene extends Phaser.Scene {
  private config: AtlasConfig = { ...INITIAL_CONFIG };
  private ready = false;
  private elapsed = 0;
  private primary?: PixelSpriteView;
  private compare?: PixelSpriteView;
  private projectile?: ProjectileView;
  private compareProjectile?: ProjectileView;
  private pickup?: PickupView;
  private comparePickup?: PickupView;
  private zoneBackground?: ZoneBackground;
  private props?: Props;
  private activeBackdrop: AtlasBackdrop = "void";
  private primaryEntry?: AtlasEntry;
  private compareEntry?: AtlasEntry;
  private lastLayoutWidth = -1;
  private lastLayoutHeight = -1;

  constructor() {
    super({ key: "atlas" });
  }

  create(): void {
    this.ready = true;
    this.cameras.main.setBounds(0, 0, ARENA.width, ARENA.height);
    this.cameras.main.setBackgroundColor("#05060a");
    this.applyConfig(this.config);
    window.dispatchEvent(new CustomEvent("atlas:ready"));
  }

  update(time: number, delta: number): void {
    const entry = this.primaryEntry ?? getAtlasEntry(this.config.entryId);
    if (entry && (this.scale.width !== this.lastLayoutWidth || this.scale.height !== this.lastLayoutHeight)) {
      this.lastLayoutWidth = this.scale.width;
      this.lastLayoutHeight = this.scale.height;
      this.layoutCamera(entry);
    }
    if (!this.config.paused) {
      this.config.timeline += delta * this.config.speed;
      const duration = this.currentTimelineDuration();
      if (duration > 0 && this.config.timeline > duration) this.config.timeline %= duration;
      window.dispatchEvent(new CustomEvent("atlas:timeline", { detail: { timeline: this.config.timeline, duration } }));
      this.tickViews(time);
    }
  }

  applyConfig(next: AtlasConfig): void {
    this.config = { ...next };
    if (!this.ready) return;

    const entry = getAtlasEntry(this.config.entryId) ?? getAtlasEntry(INITIAL_ENTRY);
    if (!entry) return;
    const backdrop = effectiveBackdrop(entry, this.config.backdrop);
    const entryChanged = entry.id !== this.primaryEntry?.id;
    const compareId = this.config.compareEntryId ?? variantForEntry(entry)?.id;
    const compareChanged = this.config.compare !== Boolean(this.compareEntry) || compareId !== this.compareEntry?.id;
    const backdropChanged = backdrop !== this.activeBackdrop;

    if (backdropChanged || (entryChanged && entry.category === "environment")) this.setBackdrop(backdrop, entry);
    if (entryChanged || compareChanged || backdropChanged) this.rebuildViews(entry);
    this.applyViewControls();
    // Apply the deterministic environment frame even while the Atlas is
    // paused; otherwise a deep-linked `env-hazard&paused=1` would hide its
    // warning layer until the first play tick.
    this.tickViews(this.elapsed);
    this.layoutCamera(entry);
  }

  step(): void {
    this.config.paused = true;
    this.config.timeline += this.frameStepMs();
    const duration = this.currentTimelineDuration();
    if (duration > 0 && this.config.timeline > duration) this.config.timeline = 0;
    this.tickViews(this.elapsed);
    window.dispatchEvent(new CustomEvent("atlas:timeline", { detail: { timeline: this.config.timeline, duration } }));
  }

  stepBack(): void {
    this.config.paused = true;
    this.config.timeline = Math.max(0, this.config.timeline - this.frameStepMs());
    this.tickViews(this.elapsed);
    window.dispatchEvent(new CustomEvent("atlas:timeline", { detail: { timeline: this.config.timeline, duration: this.currentTimelineDuration() } }));
  }

  private setBackdrop(backdrop: AtlasBackdrop, entry: AtlasEntry): void {
    this.activeBackdrop = backdrop;
    this.zoneBackground?.destroy();
    this.zoneBackground = undefined;
    this.props?.destroy();
    this.props = undefined;
    if (backdrop === "zone" || backdrop === "props") this.zoneBackground = new ZoneBackground(this);
    if (backdrop === "props") {
      const only = propKindForEntry(entry);
      this.props = new Props(this, { only, includeMapCover: !only });
    }
  }

  private destroyViews(): void {
    this.primary?.destroy();
    this.compare?.destroy();
    this.projectile?.destroy();
    this.compareProjectile?.destroy();
    this.pickup?.destroy();
    this.comparePickup?.destroy();
    this.primary = undefined;
    this.compare = undefined;
    this.projectile = undefined;
    this.compareProjectile = undefined;
    this.pickup = undefined;
    this.comparePickup = undefined;
  }

  private rebuildViews(entry: AtlasEntry): void {
    this.destroyViews();
    this.primaryEntry = entry;
    const requestedCompare = this.config.compareEntryId ? getAtlasEntry(this.config.compareEntryId) : undefined;
    this.compareEntry = this.config.compare ? requestedCompare ?? variantForEntry(entry) : undefined;
    if (entry.category === "environment") {
      this.layoutCamera(entry);
      return;
    }

    const positions = this.compareEntry ? [ARENA_CENTER.x - 78, ARENA_CENTER.x + 78] : [ARENA_CENTER.x];
    this.createView(entry, positions[0], false);
    if (this.compareEntry) this.createView(this.compareEntry, positions[1], true);
  }

  private createView(entry: AtlasEntry, x: number, isCompare: boolean): void {
    const y = ARENA_CENTER.y;
    if (entry.category === "pickups" && (entry.refId === "health" || entry.refId === "shield")) {
      const view = new PickupView(this, entry.refId, x, y);
      view.setTime(this.config.timeline);
      if (isCompare) this.comparePickup = view;
      else this.pickup = view;
      return;
    }
    if (entry.category === "projectiles") {
      const weapon = getWeapon(entry.refId ?? "pistol");
      const view = new ProjectileView(this, projectileKindForWeapon(weapon.id), colorForEntry(entry), weapon.pierce ?? 0);
      view.setVelocity(FACING_VECTORS[this.config.facing][0] * 180, FACING_VECTORS[this.config.facing][1] * 180);
      view.setPosition(x, y);
      view.setAnimationTime(this.config.timeline);
      if (isCompare) this.compareProjectile = view;
      else this.projectile = view;
      return;
    }

    if (!entry.spriteKind) return;
    const options = {
      kind: entry.spriteKind as PixelSpriteKind,
      color: isCompare ? colorForEntry(entry) : this.config.color || colorForEntry(entry),
      weaponId: isCompare ? validWeaponId(entry.refId ?? this.config.weaponId) : validWeaponId(entry.refId ?? this.config.weaponId),
      x,
      y,
      facing: this.config.facing,
      animation: this.config.animation,
    };
    const view = new PixelSpriteView(this, options);
    view.setAnimation(this.config.animation);
    view.setFacing(...FACING_VECTORS[this.config.facing]);
    if (isCompare) this.compare = view;
    else this.primary = view;
  }

  private applyViewControls(): void {
    const views = [this.primary, this.compare].filter((view): view is PixelSpriteView => Boolean(view));
    const flags = {
      dead: this.config.state === "dead",
      charging: this.config.state === "charging",
      invulnerable: this.config.state === "invulnerable",
    };
    for (const view of views) {
      view.setFacing(...FACING_VECTORS[this.config.facing]);
      const animation = this.config.state === "dead" ? "death" : this.config.state === "hit" ? "hit" : this.config.animation;
      view.setAnimation(animation);
      view.setAnimationTime(this.config.timeline);
      view.setState(flags);
      view.setScale(this.config.scale);
      const viewEntry = view === this.compare ? this.compareEntry : this.primaryEntry;
      const weaponId = validWeaponId(viewEntry?.refId ?? this.config.weaponId);
      view.setWeapon(weaponId);
      // Apply the editor tint after weapon selection; loot/weapon kinds use
      // rarity as their default but the explicit color control should win.
      view.setColor(view === this.compare && viewEntry ? colorForEntry(viewEntry) : this.config.color);
      view.setEffectsEnabled(this.config.effects);
      if (this.config.state === "dead") view.setState({ dead: true });
    }
    const projectiles = [this.projectile, this.compareProjectile].filter((view): view is ProjectileView => Boolean(view));
    for (const view of projectiles) {
      view.setVelocity(FACING_VECTORS[this.config.facing][0] * 180, FACING_VECTORS[this.config.facing][1] * 180);
      view.setPosition(view === this.projectile ? ARENA_CENTER.x - (this.compareProjectile ? 78 : 0) : ARENA_CENTER.x + 78, ARENA_CENTER.y);
      view.setAnimationTime(this.config.timeline);
    }
    const pickups = [this.pickup, this.comparePickup].filter((view): view is PickupView => Boolean(view));
    for (const view of pickups) {
      view.setScale(this.config.scale);
      view.setTime(this.config.timeline);
    }
  }

  private tickViews(time: number): void {
    // setAnimationTime performs the deterministic scrub tick itself; avoid a
    // second immediate update on the same frame (important on mobile GPUs).
    this.primary?.setAnimationTime(this.config.timeline);
    this.compare?.setAnimationTime(this.config.timeline);
    if (this.projectile) {
      this.projectile.setPosition(ARENA_CENTER.x - (this.compareProjectile ? 78 : 0), ARENA_CENTER.y);
      this.projectile.setAnimationTime(this.config.timeline);
    }
    if (this.compareProjectile) {
      this.compareProjectile.setPosition(ARENA_CENTER.x + 78, ARENA_CENTER.y);
      this.compareProjectile.setAnimationTime(this.config.timeline);
    }
    this.pickup?.setTime(this.config.timeline);
    this.comparePickup?.setTime(this.config.timeline);
    const environmentEntry = this.primaryEntry;
    if (this.zoneBackground) {
      const hazardRadius = environmentEntry?.id === "env-hazard"
        ? ARENA_MAXR * 0.58
        : environmentEntry?.id === "env-map"
          ? ARENA_MAXR * 0.74
          : ARENA_MAXR;
      this.zoneBackground.setHazard(hazardRadius, this.config.timeline);
    }
  }

  private currentTimelineDuration(): number {
    const entry = this.primaryEntry ?? getAtlasEntry(this.config.entryId);
    if (entry?.category === "projectiles") {
      return projectileTimelineForKind(projectileKindForWeapon(entry.refId ?? "pistol")).totalMs;
    }
    if (!entry?.spriteKind) return 2200;
    const animation = this.config.state === "dead" ? "death" : this.config.state === "hit" ? "hit" : this.config.animation;
    return spriteAnimationDuration(entry.spriteKind, animation);
  }

  private frameStepMs(): number {
    const entry = this.primaryEntry ?? getAtlasEntry(this.config.entryId);
    if (!entry?.spriteKind) return 125;
    const animation = this.config.state === "dead" ? "death" : this.config.state === "hit" ? "hit" : this.config.animation;
    const fps = getSpriteAnimationProfile(entry.spriteKind, animation).fps;
    return Math.max(20, Math.round(1000 / Math.max(1, fps)));
  }

  private layoutCamera(entry: AtlasEntry): void {
    const { width, height } = this.scale;
    const environment = entry.category === "environment";
    const fit = Math.min(width / ARENA.width, height / ARENA.height);
    const zoom = environment ? Math.max(0.08, fit * 0.92 * this.config.scale) : 3.15 * this.config.scale;
    this.cameras.main.setZoom(zoom);
    this.cameras.main.centerOn(ARENA_CENTER.x, ARENA_CENTER.y);
  }
}

const sceneRef: { current?: AtlasScene } = {};
const game = new Phaser.Game({
  type: Phaser.WEBGL,
  parent: "atlas-canvas",
  backgroundColor: "#05060a",
  scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.CENTER_BOTH },
  render: { antialias: false, roundPixels: true },
  scene: [AtlasScene],
});
game.events.once("ready", () => {
  sceneRef.current = game.scene.getScene("atlas") as AtlasScene;
});
window.addEventListener("atlas:ready", () => {
  sceneRef.current = game.scene.getScene("atlas") as AtlasScene;
});

const itemSelect = el<HTMLSelectElement>("atlas-item");
const searchInput = el<HTMLInputElement>("atlas-search");
const galleryNode = el<HTMLElement>("atlas-gallery");
const animationSelect = el<HTMLSelectElement>("atlas-animation");
const facingSelect = el<HTMLSelectElement>("atlas-facing");
const stateSelect = el<HTMLSelectElement>("atlas-state");
const scaleInput = el<HTMLInputElement>("atlas-scale");
const colorInput = el<HTMLInputElement>("atlas-color");
const weaponSelect = el<HTMLSelectElement>("atlas-weapon");
const effectsInput = el<HTMLInputElement>("atlas-fx");
const compareEntrySelect = el<HTMLSelectElement>("atlas-compare-entry");
const backdropSelect = el<HTMLSelectElement>("atlas-background");
const pauseButton = el<HTMLButtonElement>("atlas-pause");
const stepBackButton = el<HTMLButtonElement>("atlas-step-back");
const stepButton = el<HTMLButtonElement>("atlas-step");
const rewindButton = el<HTMLButtonElement>("atlas-rewind");
const speedSelect = el<HTMLSelectElement>("atlas-speed");
const timelineInput = el<HTMLInputElement>("atlas-timeline");
const timelineValue = el<HTMLOutputElement>("atlas-timeline-value");
const timelineEnd = el<HTMLElement>("atlas-timeline-end");
const compareButton = el<HTMLButtonElement>("atlas-compare");
const statusNode = el<HTMLElement>("atlas-status");
const sourceNode = el<HTMLElement>("atlas-source");
const readoutNode = el<HTMLElement>("atlas-readout");
const railNode = el<HTMLElement>("atlas-entry-rail");
const countNode = el<HTMLElement>("atlas-count");
const exportStatus = el<HTMLElement>("atlas-export-status");

function parseHexColor(value: string, fallback: number): number {
  const normalized = value.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(normalized)) return fallback;
  return Number.parseInt(normalized, 16);
}

function colorHex(color: number): string {
  return `#${Math.max(0, color).toString(16).padStart(6, "0").slice(-6)}`;
}

function parseUrlState(): { filter: AtlasFilter; config: Partial<AtlasConfig> } {
  const query = parseAtlasQuery(window.location.search);
  const rawFilter = query.filter;
  const filter: AtlasFilter = FILTER_ORDER.includes(rawFilter as AtlasFilter) ? rawFilter as AtlasFilter : "all";
  const config: Partial<AtlasConfig> = {};
  const entry = query.entry;
  if (entry && getAtlasEntry(entry)) config.entryId = entry;
  const animation = query.animation;
  if (animation && (SPRITE_ANIMATIONS as readonly string[]).includes(animation)) config.animation = animation as SpriteAnimation;
  const facing = query.facing;
  if (facing && (SPRITE_FACINGS as readonly string[]).includes(facing)) config.facing = facing as SpriteFacing;
  const state = query.state;
  if (state && Object.prototype.hasOwnProperty.call(STATE_LABELS, state)) config.state = state as AtlasStateName;
  const scaleRaw = query.scale;
  const scale = scaleRaw === undefined ? Number.NaN : Number(scaleRaw);
  if (scaleRaw !== undefined && Number.isFinite(scale)) config.scale = Math.min(1.75, Math.max(0.65, scale));
  const speedRaw = query.speed;
  const speed = speedRaw === undefined ? Number.NaN : Number(speedRaw);
  if (speedRaw !== undefined && Number.isFinite(speed)) config.speed = Math.min(4, Math.max(0.25, speed));
  const timelineRaw = query.timeline;
  const timeline = timelineRaw === undefined ? Number.NaN : Number(timelineRaw);
  if (timelineRaw !== undefined && Number.isFinite(timeline)) config.timeline = Math.max(0, timeline);
  const color = query.color;
  if (color) config.color = parseHexColor(color, INITIAL_CONFIG.color);
  const weapon = query.weapon;
  if (weapon && getWeapon(weapon).id === weapon) config.weaponId = weapon;
  const backdrop = query.backdrop;
  if (backdrop === "void" || backdrop === "zone" || backdrop === "props") config.backdrop = backdrop;
  const compareWith = query.compareWith;
  if (compareWith && getAtlasEntry(compareWith)) config.compareEntryId = compareWith;
  if (query.compare !== undefined) config.compare = query.compare === "1";
  if (query.paused !== undefined) config.paused = query.paused !== "0";
  if (query.effects !== undefined) config.effects = query.effects !== "0";
  return { filter, config };
}

const urlState = parseUrlState();
let activeFilter: AtlasFilter = urlState.filter;
function hydrateConfig(partial: Partial<AtlasConfig>): AtlasConfig {
  const next = { ...INITIAL_CONFIG, ...partial };
  const deepLinkedEntry = getAtlasEntry(next.entryId);
  if (deepLinkedEntry && partial.color === undefined) next.color = colorForEntry(deepLinkedEntry);
  if (deepLinkedEntry?.refId && getWeapon(deepLinkedEntry.refId).id === deepLinkedEntry.refId && partial.weaponId === undefined) next.weaponId = deepLinkedEntry.refId;
  return next;
}
let config: AtlasConfig = hydrateConfig(urlState.config);
let searchTerm = "";
let writingHistory = false;

function filteredEntries(): readonly AtlasEntry[] {
  const entries = activeFilter === "all" ? ATLAS_ENTRIES : atlasEntriesForCategory(activeFilter);
  const query = searchTerm.trim().toLocaleLowerCase();
  if (!query) return entries;
  return entries.filter((entry) => [entry.name, entry.id, entry.refId, entry.spriteKind].filter(Boolean).some((value) => value!.toLocaleLowerCase().includes(query)));
}

function allCategoryEntries(): readonly AtlasEntry[] {
  return activeFilter === "all" ? ATLAS_ENTRIES : atlasEntriesForCategory(activeFilter);
}

function currentEntry(): AtlasEntry {
  return getAtlasEntry(config.entryId) ?? getAtlasEntry(INITIAL_ENTRY)!;
}

function currentAnimation(): SpriteAnimation {
  const entry = currentEntry();
  const available = entry.spriteKind ? getSpriteInventory(entry.spriteKind)?.animations : SPRITE_ANIMATIONS;
  return available?.includes(config.animation as never) ? config.animation : (available?.[0] ?? "idle") as SpriteAnimation;
}

function timelineDuration(): number {
  const entry = currentEntry();
  if (!entry.spriteKind) return 2200;
  const animation = config.state === "dead" ? "death" : config.state === "hit" ? "hit" : currentAnimation();
  return spriteAnimationDuration(entry.spriteKind, animation);
}

function writeUrl(mode: "push" | "replace" = "push"): void {
  if (writingHistory) return;
  const params = new URLSearchParams();
  params.set("entry", config.entryId);
  params.set("filter", activeFilter);
  params.set("animation", currentAnimation());
  params.set("facing", config.facing);
  params.set("state", config.state);
  params.set("scale", config.scale.toFixed(2));
  params.set("color", colorHex(config.color));
  params.set("weapon", config.weaponId);
  params.set("backdrop", config.backdrop);
  params.set("fx", config.effects ? "1" : "0");
  params.set("compare", config.compare ? "1" : "0");
  if (config.compareEntryId) params.set("compareWith", config.compareEntryId);
  params.set("paused", config.paused ? "1" : "0");
  params.set("speed", String(config.speed));
  params.set("t", String(Math.round(config.timeline)));
  const next = `${window.location.pathname}?${params.toString()}`;
  if (next === `${window.location.pathname}${window.location.search}`) return;
  writingHistory = true;
  history[mode === "push" ? "pushState" : "replaceState"]({ atlas: true }, "", next);
  writingHistory = false;
}

function renderFilters(): void {
  const root = el<HTMLElement>("atlas-filters");
  root.replaceChildren();
  for (const filter of FILTER_ORDER) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "filter-button";
    button.dataset.filter = filter;
    button.setAttribute("aria-pressed", String(filter === activeFilter));
    button.textContent = filter === "all" ? "Todo" : atlasCategoryLabel(filter);
    button.addEventListener("click", () => {
      activeFilter = filter;
      const entries = filteredEntries();
      if (!entries.some((entry) => entry.id === config.entryId)) selectEntry(entries[0]?.id ?? INITIAL_ENTRY, false);
      renderFilters();
      renderGallery();
      writeUrl();
    });
    root.append(button);
  }
}

function renderGallery(): void {
  const entries = filteredEntries();
  countNode.textContent = String(entries.length).padStart(2, "0");
  galleryNode.replaceChildren();
  itemSelect.replaceChildren();
  for (const entry of entries) {
    const option = document.createElement("option");
    option.value = entry.id;
    option.textContent = `${entry.name} · ${entry.id}`;
    itemSelect.append(option);

    const card = document.createElement("button");
    card.type = "button";
    card.className = "gallery-card";
    card.setAttribute("role", "option");
    card.setAttribute("aria-selected", String(entry.id === config.entryId));
    card.title = `${entry.name} · ${entry.id}`;
    card.innerHTML = `<span class="gallery-thumb" aria-hidden="true"></span><span class="gallery-copy"><strong></strong><small></small></span>`;
    const swatch = card.querySelector<HTMLElement>(".gallery-thumb");
    if (swatch) swatch.style.setProperty("--swatch", colorHex(colorForEntry(entry)));
    card.querySelector("strong")!.textContent = entry.name;
    card.querySelector("small")!.textContent = entry.spriteKind ?? entry.category;
    card.addEventListener("click", () => selectEntry(entry.id));
    galleryNode.append(card);
  }
  const selected = entries.some((entry) => entry.id === config.entryId) ? config.entryId : entries[0]?.id;
  if (selected) itemSelect.value = selected;
  renderRail();
}

function renderRail(): void {
  railNode.replaceChildren();
  for (const entry of allCategoryEntries().slice(0, 8)) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "rail-chip";
    chip.textContent = entry.name;
    chip.setAttribute("aria-current", String(entry.id === config.entryId));
    chip.addEventListener("click", () => selectEntry(entry.id));
    railNode.append(chip);
  }
}

function renderStateMatrix(): void {
  const root = el<HTMLElement>("atlas-state-matrix");
  root.replaceChildren();
  const blank = document.createElement("span");
  blank.className = "matrix-corner";
  root.append(blank);
  for (const facing of SPRITE_FACINGS) {
    const heading = document.createElement("span");
    heading.className = "matrix-facing";
    heading.textContent = facing;
    root.append(heading);
  }
  for (const state of Object.keys(STATE_LABELS) as AtlasStateName[]) {
    const heading = document.createElement("span");
    heading.className = "matrix-state";
    heading.textContent = state.slice(0, 3).toUpperCase();
    heading.title = STATE_LABELS[state];
    root.append(heading);
    for (const facing of SPRITE_FACINGS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "matrix-cell";
      button.textContent = "·";
      button.setAttribute("role", "gridcell");
      button.setAttribute("aria-label", `${STATE_LABELS[state]} · ${facing}`);
      button.setAttribute("aria-pressed", String(config.state === state && config.facing === facing));
      button.addEventListener("click", () => {
        config.state = state;
        config.facing = facing;
        animationSelect.value = currentAnimation();
        syncConfig();
      });
      root.append(button);
    }
  }
}

function populateControls(): void {
  facingSelect.replaceChildren();
  for (const facing of SPRITE_FACINGS) {
    const option = document.createElement("option");
    option.value = facing;
    option.textContent = facing;
    facingSelect.append(option);
  }
  stateSelect.replaceChildren();
  for (const state of Object.keys(STATE_LABELS) as AtlasStateName[]) {
    const option = document.createElement("option");
    option.value = state;
    option.textContent = STATE_LABELS[state];
    stateSelect.append(option);
  }
  weaponSelect.replaceChildren();
  for (const weapon of Object.values(WEAPONS)) {
    const option = document.createElement("option");
    option.value = weapon.id;
    option.textContent = weapon.name;
    weaponSelect.append(option);
  }
  animationSelect.replaceChildren();
  const entry = currentEntry();
  const available = entry.spriteKind ? getSpriteInventory(entry.spriteKind)?.animations ?? SPRITE_ANIMATIONS : SPRITE_ANIMATIONS;
  for (const animation of available) {
    const option = document.createElement("option");
    option.value = animation;
    option.textContent = animation;
    animationSelect.append(option);
  }
  config.animation = currentAnimation();
  animationSelect.value = config.animation;
  facingSelect.value = config.facing;
  stateSelect.value = config.state;
  scaleInput.value = String(config.scale);
  colorInput.value = colorHex(config.color);
  weaponSelect.value = config.weaponId;
  effectsInput.checked = config.effects;
  backdropSelect.value = config.backdrop;
  speedSelect.value = String(config.speed);
}

function populateCompareOptions(): void {
  const entry = currentEntry();
  compareEntrySelect.replaceChildren();
  const siblings = atlasEntriesForCategory(entry.category).filter((candidate) => candidate.id !== entry.id);
  for (const candidate of siblings) {
    const option = document.createElement("option");
    option.value = candidate.id;
    option.textContent = candidate.name;
    compareEntrySelect.append(option);
  }
  const fallback = variantForEntry(entry)?.id ?? siblings[0]?.id;
  if (config.compareEntryId && siblings.some((candidate) => candidate.id === config.compareEntryId)) compareEntrySelect.value = config.compareEntryId;
  else if (fallback) { compareEntrySelect.value = fallback; config.compareEntryId = fallback; }
}

function renderInspector(): void {
  const entry = currentEntry();
  const variant = config.compare ? getAtlasEntry(config.compareEntryId ?? "") ?? variantForEntry(entry) : undefined;
  el<HTMLElement>("atlas-title").textContent = entry.name;
  el<HTMLElement>("atlas-category").textContent = entry.category;
  el<HTMLElement>("atlas-description").textContent = entry.description;
  el<HTMLElement>("atlas-inspector-source").textContent = entry.source;
  el<HTMLElement>("atlas-inspector-id").textContent = entry.id;
  el<HTMLElement>("atlas-inspector-ref").textContent = entry.refId ?? "—";
  el<HTMLElement>("atlas-inspector-variant").textContent = variant ? `A / primary · B / ${variant.name}` : "A / primary";
  const notes = entry.category === "environment"
    ? "Esta entrada monta el escenario procedural a escala de mapa para revisar zonas, grilla y props."
    : entry.category === "projectiles"
      ? "ProjectileView recorre vuelo, núcleo físico y timeline de impacto; el facing define la trayectoria."
      : "PixelSpriteView pinta sombra, bitmap de arma authored, pivote de mano y FX en el mismo canvas del juego.";
  el<HTMLElement>("atlas-notes").textContent = `${notes} Perfil ${entry.spriteKind ? getSpriteAnimationProfile(entry.spriteKind, currentAnimation()).emphasis : "canvas"}.`;
  const tags = el<HTMLElement>("atlas-tags");
  tags.replaceChildren();
  const labels = [entry.category, entry.source, entry.refId ?? "no-ref"];
  if (entry.spriteKind) labels.push(entry.spriteKind);
  for (const label of labels) {
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = label;
    tags.append(tag);
  }
  sourceNode.textContent = entry.source;
  const compareBadge = el<HTMLElement>("atlas-compare-badge");
  compareBadge.textContent = variant ? `A/B · ${variant.name}` : "";
}

function syncTimelineControls(): void {
  const duration = timelineDuration();
  timelineInput.max = String(duration);
  timelineInput.value = String(Math.min(duration, config.timeline));
  timelineValue.value = `${Math.round(config.timeline)} ms`;
  timelineEnd.textContent = `${(duration / 1000).toFixed(1)} s`;
}

function renderReadout(): void {
  const profile = currentEntry().spriteKind ? getSpriteAnimationProfile(currentEntry().spriteKind!, currentAnimation()) : undefined;
  const profileLabel = profile ? ` · ${profile.fps}fps` : "";
  readoutNode.textContent = `${config.facing} · ${currentAnimation()} · ${config.scale.toFixed(2)}× · ${Math.round(config.timeline)} ms${profileLabel}${config.paused ? " · paused" : ""}`;
  statusNode.textContent = config.paused ? "PAUSED / STEP READY" : "RENDER READY";
  pauseButton.textContent = config.paused ? "Reanudar" : "Pausar";
  pauseButton.append(document.createTextNode(" "));
  const kbd = document.createElement("kbd");
  kbd.textContent = "Space";
  pauseButton.append(kbd);
  stepButton.disabled = !config.paused;
  stepBackButton.disabled = !config.paused || config.timeline <= 0;
  compareButton.setAttribute("aria-pressed", String(config.compare));
  compareButton.textContent = config.compare ? "Ocultar variante" : "Comparar variante";
}

function syncConfig(historyMode: "push" | "replace" = "push"): void {
  config.animation = currentAnimation();
  syncTimelineControls();
  populateControls();
  populateCompareOptions();
  renderGallery();
  renderStateMatrix();
  renderInspector();
  renderReadout();
  sceneRef.current?.applyConfig(config);
  writeUrl(historyMode);
}

function selectEntry(id: string, writeHistory = true): void {
  const entry = getAtlasEntry(id);
  if (!entry) return;
  config.entryId = id;
  config.color = colorForEntry(entry);
  if (entry.refId && getWeapon(entry.refId).id === entry.refId) config.weaponId = entry.refId;
  config.timeline = 0;
  if (activeFilter !== "all" && entry.category !== activeFilter) activeFilter = entry.category;
  syncConfig(writeHistory ? "push" : "replace");
}

function exportPayload(): Record<string, unknown> {
  const entry = currentEntry();
  const profile = entry.spriteKind ? SPRITE_ANIMATION_PROFILES[entry.spriteKind] : undefined;
  return {
    schema: "neon-arena-atlas/v2",
    exportedAt: new Date().toISOString(),
    entry: { id: entry.id, name: entry.name, category: entry.category, spriteKind: entry.spriteKind, refId: entry.refId },
    profile: profile ? { kind: entry.spriteKind, animation: currentAnimation(), timing: profile[currentAnimation()] } : { kind: "canvas" },
    state: { animation: currentAnimation(), facing: config.facing, state: config.state, timelineMs: Math.round(config.timeline), speed: config.speed, paused: config.paused },
    material: { color: colorHex(config.color), scale: config.scale, weaponId: config.weaponId, effects: config.effects, backdrop: config.backdrop },
    compare: config.compare ? config.compareEntryId ?? variantForEntry(entry)?.id ?? null : null,
    url: window.location.href,
  };
}

async function copyExport(): Promise<void> {
  const text = JSON.stringify(exportPayload(), null, 2);
  try {
    await navigator.clipboard.writeText(text);
    exportStatus.textContent = "copiado";
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    exportStatus.textContent = "copiado";
  }
  window.setTimeout(() => { exportStatus.textContent = ""; }, 1800);
}

function downloadExport(): void {
  const blob = new Blob([JSON.stringify(exportPayload(), null, 2)], { type: "application/json" });
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = `neon-atlas-${config.entryId}.json`;
  anchor.click();
  URL.revokeObjectURL(href);
  exportStatus.textContent = "descargado";
  window.setTimeout(() => { exportStatus.textContent = ""; }, 1800);
}

itemSelect.addEventListener("change", () => selectEntry(itemSelect.value));
searchInput.addEventListener("input", () => { searchTerm = searchInput.value; renderGallery(); });
animationSelect.addEventListener("change", () => { config.animation = animationSelect.value as SpriteAnimation; config.timeline = 0; syncConfig(); });
facingSelect.addEventListener("change", () => { config.facing = facingSelect.value as SpriteFacing; syncConfig(); });
stateSelect.addEventListener("change", () => { config.state = stateSelect.value as AtlasStateName; config.timeline = 0; syncConfig(); });
scaleInput.addEventListener("input", () => { config.scale = Number(scaleInput.value); syncConfig("replace"); });
colorInput.addEventListener("input", () => { config.color = parseHexColor(colorInput.value, config.color); syncConfig("replace"); });
weaponSelect.addEventListener("change", () => { config.weaponId = weaponSelect.value; syncConfig(); });
effectsInput.addEventListener("change", () => { config.effects = effectsInput.checked; syncConfig(); });
compareEntrySelect.addEventListener("change", () => { config.compareEntryId = compareEntrySelect.value; config.compare = true; syncConfig(); });
backdropSelect.addEventListener("change", () => { config.backdrop = backdropSelect.value as AtlasBackdrop; syncConfig(); });
pauseButton.addEventListener("click", () => { config.paused = !config.paused; syncConfig(); });
rewindButton.addEventListener("click", () => { config.timeline = 0; config.paused = true; syncConfig(); });
stepButton.addEventListener("click", () => { config.paused = true; sceneRef.current?.step(); syncConfig("replace"); });
stepBackButton.addEventListener("click", () => { config.paused = true; sceneRef.current?.stepBack(); syncConfig("replace"); });
speedSelect.addEventListener("change", () => { config.speed = Number(speedSelect.value); syncConfig("replace"); });
timelineInput.addEventListener("input", () => { config.timeline = Number(timelineInput.value); config.paused = true; syncConfig("replace"); });
compareButton.addEventListener("click", () => { config.compare = !config.compare; if (config.compare && !config.compareEntryId) config.compareEntryId = variantForEntry(currentEntry())?.id; syncConfig(); });
el<HTMLButtonElement>("atlas-copy-json").addEventListener("click", () => { void copyExport(); });
el<HTMLButtonElement>("atlas-download-json").addEventListener("click", downloadExport);

window.addEventListener("atlas:timeline", (event) => {
  const detail = (event as CustomEvent<{ timeline: number }>).detail;
  if (!detail || config.paused) return;
  config.timeline = detail.timeline;
  syncTimelineControls();
  renderReadout();
});
window.addEventListener("atlas:ready", () => sceneRef.current?.applyConfig(config));
window.addEventListener("popstate", () => {
  const next = parseUrlState();
  activeFilter = next.filter;
  config = hydrateConfig(next.config);
  writingHistory = true;
  syncConfig("replace");
  writingHistory = false;
});

document.addEventListener("keydown", (event) => {
  const target = event.target as HTMLElement | null;
  if (target?.tagName === "SELECT" || target?.tagName === "INPUT" || target?.isContentEditable) return;
  if (event.key === "/") { event.preventDefault(); searchInput.focus(); return; }
  if (event.key.toLowerCase() === "f") { event.preventDefault(); effectsInput.checked = !effectsInput.checked; config.effects = effectsInput.checked; syncConfig(); return; }
  if (event.key === " ") { event.preventDefault(); config.paused = !config.paused; syncConfig(); return; }
  if (event.key === ".") { event.preventDefault(); config.paused = true; sceneRef.current?.step(); syncConfig("replace"); return; }
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    const entries = filteredEntries();
    const index = Math.max(0, entries.findIndex((entry) => entry.id === config.entryId));
    const next = entries[(index + (event.key === "ArrowRight" ? 1 : -1) + entries.length) % entries.length];
    if (next) selectEntry(next.id);
    return;
  }
  const digit = Number(event.key);
  if (digit >= 1 && digit <= ATLAS_CATEGORIES.length) {
    activeFilter = ATLAS_CATEGORIES[digit - 1];
    renderFilters();
    renderGallery();
    writeUrl();
  }
});

populateControls();
renderFilters();
renderGallery();
syncConfig("replace");
