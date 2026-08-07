// Renderizador procedural de sprites pixel-art con temática de mitología griega.
// Sin assets externos ni emojis: cada entidad es una tabla de bitmap fija de 8x8
// cuyas celdas se dibujan con Graphics.fillRect. Motivos: hoplita (player),
// minotauro (grunt), dardo de Hermes (rusher), égida (tank), medusa (elite),
// hidra (boss), autómata del oráculo (ally), cristal reliquia (loot), runa
// olímpica (power) y glifo de arma (weapon).
//
// Eficiencia (crítica con decenas de entidades):
// - Root + articulated joint Containers (head, torso/pelvis, arms/hands,
//   legs/feet) and persistent Graphics are created once in the constructor.
//   Nada se instancia por frame.
// - Bitmap slices only redraw when the frame key changes; acting is expressed
//   by quantized joint transforms, never by rotating/scaling the whole body.
// - fxGfx es el único Graphics dinámico: clear()+redibujo acotado a one-shots
//   (attack/hit/death) y pasos cuantizados, nunca por frame libre.
// - 8 direcciones: el cuerpo usa silueta lateral espejada en el hemisferio
//   izquierdo; el brazo/arma rota con el ángulo EXACTO del aim.

import Phaser from "phaser";
import {
  ALLY,
  CREEP_TYPES,
  PLAYER,
  RARITY_COLOR,
  getWeapon,
  weaponMuzzleOrigin,
} from "@neon/shared";
import {
  getSpriteAnimationProfile,
  spriteAnimationDuration,
  spriteAnimationFps,
  spriteAnimationPhase,
  spriteAnimationPhaseCount,
  spriteDeathStage,
  createSpriteRigPose,
  spriteRigPose,
  type SpriteRigPose,
} from "./spriteInventory";
import { weaponVisualFor } from "./weaponVisuals";

// Re-export the Phaser-free profile helpers from the renderer entrypoint so
// atlas/adapters can use one stable visual contract without importing tables
// from an implementation detail.
export {
  getSpriteAnimationProfile,
  spriteAnimationDuration,
  spriteAnimationFps,
  spriteAnimationPhase,
  spriteAnimationPhaseCount,
  spriteDeathStage,
  createSpriteRigPose,
  spriteRigPose,
} from "./spriteInventory";

export type PixelSpriteKind =
  | "player" | "grunt" | "rusher" | "tank" | "elite"
  | "boss" | "ally" | "loot" | "power" | "weapon";

export type SpriteAnimation = "idle" | "walk" | "attack" | "hit" | "death";

/** Rosa de 8 direcciones. Índice = octante desde el este en sentido horario. */
export const SPRITE_FACINGS = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"] as const;
export type SpriteFacing = (typeof SPRITE_FACINGS)[number];

export interface PixelSpriteOptions {
  kind: PixelSpriteKind;
  color?: number; // color principal; default derivado de @neon/shared
  radius?: number; // radio lógico en px; default por kind (shared donde aplica)
  weaponId?: string; // arma real de WEAPONS (player/loot/weapon)
  x?: number;
  y?: number;
  facing?: SpriteFacing;
  animation?: SpriteAnimation;
}

export interface PixelSpriteState {
  dead?: boolean; // fuerza/hold de la animación de muerte
  invulnerable?: boolean; // parpadeo de alpha (sin redibujo)
  charging?: boolean; // aura de carga en fxGfx
}

// --- tablas fijas -----------------------------------------------------------

type Pal = Record<string, number>;

// Leyenda de la paleta: '.' vacío, 'o' contorno, 'm' color principal,
// 'd' sombra del principal, 'l' luz del principal, 'w' blanco (ojos),
// 'g' oro/bronce, 'e' acento energético (rareza/acento).
const BITMAPS: Record<PixelSpriteKind, string[]> = {
  player: [ // hoplita: cresta de laurel, casco, escudo, grebas
    "..oooo..",
    ".ogggmo.",
    ".ommmwo.",
    ".ommmmo.",
    "odmmmmmo",
    "odmmmmmo",
    ".ommdmd.",
    "..d..d..",
  ],
  grunt: [ // máscara de minotauro: cuernos y mandíbula de bronce
    "g......g",
    "og....go",
    "ommmmmmo",
    "omwmmwmo",
    "ommmmmmo",
    ".ogddgo.",
    ".ommmmo.",
    "..d..d..",
  ],
  rusher: [ // dardo de Hermes: aletas aladas y un ojo
    "l......l",
    "lo....ol",
    "lloommll",
    ".omwwmo.",
    ".ommmmo.",
    "..ommo..",
    "...mm...",
    "...oo...",
  ],
  tank: [ // égida: placas de columna con remaches de bronce
    ".oooooo.",
    "ogmllmgo",
    "ommmmmmo",
    "omwmmwmo",
    "ommmmmmo",
    "omgmmgmo",
    "odmddmdo",
    ".d....d.",
  ],
  elite: [ // medusa: corona de serpientes y núcleo hostil
    "e.e..e.e",
    ".eemmee.",
    ".ommmmo.",
    "omwmmwmo",
    ".omemmo.",
    "..emme..",
    "..ommo..",
    ".d....d.",
  ],
  boss: [ // hidra: corona de tres cabezas
    "o..oo..o",
    "omoomomo",
    ".ommmmo.",
    "omwwwwmo",
    "ommmmmmo",
    "ogmmmmgo",
    ".ommmmo.",
    ".d.mm.d.",
  ],
  ally: [ // autómata del oráculo: halo de laurel
    ".gggggg.",
    "........",
    ".oooooo.",
    ".omllmo.",
    ".omwwmo.",
    ".ommmmo.",
    "..ommo..",
    ".d....d.",
  ],
  loot: [ // cristal reliquia facetado sobre pedestal
    "...oo...",
    "..olmo..",
    ".olmlmo.",
    "olmllmlo",
    ".olmlmo.",
    "..olmo..",
    "...oo...",
    "..oggo..",
  ],
  power: [ // runa olímpica: rayo de Zeus sobre fragmento
    "...oo...",
    "..ommo..",
    ".omeemo.",
    ".omemo..",
    "..omeo..",
    "...eo...",
    "..geg...",
    "...oo...",
  ],
  weapon: [ // pedestal/expositor; el glifo del arma va encima
    "........",
    "........",
    "..oooo..",
    ".oggggo.",
    ".ommmmo.",
    "..ommo..",
    "..ommo..",
    ".oooooo.",
  ],
};

// Offsets deterministas del "puff" de muerte (sin arrays por frame).
const PUFF: ReadonlyArray<readonly [number, number]> = [
  [-6, -2], [5, -5], [0, -8], [-4, 4], [6, 3], [-8, -7], [3, 7], [8, -1],
];

function defaultColor(kind: PixelSpriteKind, weaponId?: string): number {
  const creep = CREEP_TYPES[kind];
  if (creep) return creep.color;
  if (kind === "ally") return ALLY.color;
  if (kind === "player") return 0x39ff14;
  if (kind === "boss") return 0xffb020;
  if (kind === "loot" || kind === "weapon") return RARITY_COLOR[getWeapon(weaponId ?? "pistol").rarity];
  return 0xb066ff; // power
}

function defaultRadius(kind: PixelSpriteKind): number {
  const creep = CREEP_TYPES[kind];
  if (creep) return creep.radius;
  if (kind === "player") return PLAYER.radius;
  if (kind === "ally") return ALLY.radius;
  if (kind === "boss") return 34;
  return 12; // loot / power / weapon
}

function shade(color: number, mult: number): number {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * mult));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * mult));
  const b = Math.min(255, Math.round((color & 0xff) * mult));
  return (r << 16) | (g << 8) | b;
}

function pixelQuantize(value: number): number {
  return Math.round(value * 256) / 256;
}

function cellForRadius(radius: number): number {
  return Math.max(2.4, radius / 7.2);
}

// --- vista ------------------------------------------------------------------

export class PixelSpriteView {
  private scene: Phaser.Scene;
  private kind: PixelSpriteKind;
  private color: number;
  private radius: number;
  private weaponId: string;

  private container: Phaser.GameObjects.Container;
  private shadowGfx: Phaser.GameObjects.Graphics; // estático: 1 vez
  private bodyGfx: Phaser.GameObjects.Graphics; // redibujo solo al cambiar frame
  private headGfx: Phaser.GameObjects.Graphics;
  private pelvisGfx: Phaser.GameObjects.Graphics;
  private leftUpperArmGfx: Phaser.GameObjects.Graphics;
  private leftLowerArmGfx: Phaser.GameObjects.Graphics;
  private rightUpperArmGfx: Phaser.GameObjects.Graphics;
  private rightLowerArmGfx: Phaser.GameObjects.Graphics;
  private leftUpperLegGfx: Phaser.GameObjects.Graphics;
  private leftLowerLegGfx: Phaser.GameObjects.Graphics;
  private rightUpperLegGfx: Phaser.GameObjects.Graphics;
  private rightLowerLegGfx: Phaser.GameObjects.Graphics;
  private leftFootGfx: Phaser.GameObjects.Graphics;
  private rightFootGfx: Phaser.GameObjects.Graphics;
  private fxGfx: Phaser.GameObjects.Graphics; // dinámico: clear/redraw acotado
  private rigRoot: Phaser.GameObjects.Container;
  private pelvisNode: Phaser.GameObjects.Container;
  private torsoNode: Phaser.GameObjects.Container;
  private headNode: Phaser.GameObjects.Container;
  private leftUpperArmNode: Phaser.GameObjects.Container;
  private leftLowerArmNode: Phaser.GameObjects.Container;
  private leftHandNode: Phaser.GameObjects.Container;
  private rightUpperArmNode: Phaser.GameObjects.Container;
  private rightLowerArmNode: Phaser.GameObjects.Container;
  private rightHandNode: Phaser.GameObjects.Container;
  private leftUpperLegNode: Phaser.GameObjects.Container;
  private leftLowerLegNode: Phaser.GameObjects.Container;
  private leftFootNode: Phaser.GameObjects.Container;
  private rightUpperLegNode: Phaser.GameObjects.Container;
  private rightLowerLegNode: Phaser.GameObjects.Container;
  private rightFootNode: Phaser.GameObjects.Container;
  private arm: Phaser.GameObjects.Container; // right upper arm pivot
  private weaponGfx: Phaser.GameObjects.Graphics; // redibujo al cambiar arma/color
  private weaponFxGfx: Phaser.GameObjects.Graphics; // muzzle flash at authored muzzle cell

  private facing: SpriteFacing = "E";
  private aimAngle = 0; // radianes exactos
  private anim: SpriteAnimation = "idle";
  private oneShotUntil = 0; // fin del one-shot activo (attack/hit/death)
  private baseAnim: SpriteAnimation = "idle"; // loop al que volver
  private state: Required<PixelSpriteState> = { dead: false, invulnerable: false, charging: false };

  // Numeric cache key keeps the hot `update`/`setPosition` path allocation-free.
  private frameKey = -1; // evita redibujar body si nada cambió
  private fxStep = -1; // cache del paso cuantizado de FX
  private lastTick = 0;
  private walkClock = 0; // ms acumulados en walk
  private destroyed = false;
  private userScale = 1; // zoom del usuario (atlas); el ambient lo multiplica
  private ambient: boolean; // kind con movimiento ambiental (ver visual-plan)
  private articulated: boolean;
  private manualClock: number | undefined; // atlas timeline; gameplay stays on scene time
  private effectsEnabled = true;
  private actingProgress = 0;
  private actingPhase = 0;
  private actingPhaseCount = 4;
  private rigPose: SpriteRigPose = createSpriteRigPose();

  constructor(scene: Phaser.Scene, options: PixelSpriteOptions) {
    this.scene = scene;
    this.kind = options.kind;
    this.color = options.color ?? defaultColor(options.kind, options.weaponId);
    this.radius = options.radius ?? defaultRadius(options.kind);
    this.weaponId = getWeapon(options.weaponId ?? "pistol").id;
    this.articulated = this.kind === "player" || this.kind === "ally" || this.kind === "grunt"
      || this.kind === "rusher" || this.kind === "tank" || this.kind === "elite" || this.kind === "boss";
    if (options.facing) this.facing = options.facing;
    if (options.animation) this.anim = options.animation;

    this.shadowGfx = scene.add.graphics();
    this.bodyGfx = scene.add.graphics();
    this.headGfx = scene.add.graphics();
    this.pelvisGfx = scene.add.graphics();
    this.leftUpperArmGfx = scene.add.graphics();
    this.leftLowerArmGfx = scene.add.graphics();
    this.rightUpperArmGfx = scene.add.graphics();
    this.rightLowerArmGfx = scene.add.graphics();
    this.leftUpperLegGfx = scene.add.graphics();
    this.leftLowerLegGfx = scene.add.graphics();
    this.rightUpperLegGfx = scene.add.graphics();
    this.rightLowerLegGfx = scene.add.graphics();
    this.leftFootGfx = scene.add.graphics();
    this.rightFootGfx = scene.add.graphics();
    this.fxGfx = scene.add.graphics();
    this.weaponGfx = scene.add.graphics();
    this.weaponFxGfx = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);

    // Articulated rig. Every child owns a pivot; the weapon is a child of the
    // dominant hand, never a sibling that can drift during an attack.
    this.pelvisNode = scene.add.container(0, 0, [this.pelvisGfx]);
    this.torsoNode = scene.add.container(0, 0, [this.bodyGfx]);
    this.headNode = scene.add.container(0, 0, [this.headGfx]);
    this.leftUpperArmNode = scene.add.container(0, 0, [this.leftUpperArmGfx]);
    this.leftLowerArmNode = scene.add.container(0, 0, [this.leftLowerArmGfx]);
    this.leftHandNode = scene.add.container(0, 0);
    this.rightUpperArmNode = scene.add.container(0, 0, [this.rightUpperArmGfx]);
    this.rightLowerArmNode = scene.add.container(0, 0, [this.rightLowerArmGfx]);
    this.rightHandNode = scene.add.container(0, 0, [this.weaponGfx]);
    this.leftUpperLegNode = scene.add.container(0, 0, [this.leftUpperLegGfx]);
    this.leftLowerLegNode = scene.add.container(0, 0, [this.leftLowerLegGfx]);
    this.leftFootNode = scene.add.container(0, 0, [this.leftFootGfx]);
    this.rightUpperLegNode = scene.add.container(0, 0, [this.rightUpperLegGfx]);
    this.rightLowerLegNode = scene.add.container(0, 0, [this.rightLowerLegGfx]);
    this.rightFootNode = scene.add.container(0, 0, [this.rightFootGfx]);

    this.leftLowerArmNode.add(this.leftHandNode);
    this.leftUpperArmNode.add(this.leftLowerArmNode);
    this.rightLowerArmNode.add(this.rightHandNode);
    this.rightUpperArmNode.add(this.rightLowerArmNode);
    this.leftLowerLegNode.add(this.leftFootNode);
    this.leftUpperLegNode.add(this.leftLowerLegNode);
    this.rightLowerLegNode.add(this.rightFootNode);
    this.rightUpperLegNode.add(this.rightLowerLegNode);
    this.pelvisNode.add([this.leftUpperLegNode, this.rightUpperLegNode]);
    this.torsoNode.add([this.headNode, this.leftUpperArmNode, this.rightUpperArmNode]);
    this.rigRoot = scene.add.container(0, 0, [this.pelvisNode, this.torsoNode]);
    this.arm = this.rightUpperArmNode;
    this.container = scene.add.container(options.x ?? 0, options.y ?? 0, [
      this.shadowGfx, this.rigRoot, this.fxGfx, this.weaponFxGfx,
    ]);
    for (const node of [
      this.leftUpperArmNode, this.rightUpperArmNode, this.leftUpperLegNode, this.rightUpperLegNode,
    ]) node.setVisible(this.articulated);
    // Loot uses the same physical weapon drawing but not the articulated
    // mannequin limbs; keep the hand subtree alive while hiding both arm
    // bitmaps so the dropped weapon cannot disappear with the rig.
    if (this.kind === "loot") {
      this.rightUpperArmNode.setVisible(true);
      this.rightUpperArmGfx.setVisible(false);
      this.rightLowerArmGfx.setVisible(false);
    }

    // Capa estática: sombra elíptica, una sola vez.
    const r = this.radius;
    this.shadowGfx.fillStyle(0x000000, 0.35);
    this.shadowGfx.fillEllipse(0, r * 0.85, r * 1.5, r * 0.5);

    this.redrawWeapon();
    // Kinds con ambient según docs/visual-plan (player/grunt/weapon quedan quietos).
    this.ambient = this.kind === "rusher" || this.kind === "tank" || this.kind === "elite"
      || this.kind === "ally" || this.kind === "loot" || this.kind === "boss"
      || this.kind === "power";
    this.frameKey = -1;
    this.tick(scene.time.now);
  }

  // --- API pública ----------------------------------------------------------

  setPosition(x: number, y: number): this {
    this.container.setPosition(x, y);
    this.tick(this.scene.time.now); // el hub llama esto por frame: reloj gratis
    return this;
  }

  /** Ángulo exacto (rad) o vector (dx, dy). Rota el arma y fija la cara 8-way. */
  setFacing(angleOrDx: number, dy?: number): this {
    const angle = dy === undefined ? angleOrDx : Math.atan2(dy, angleOrDx);
    this.aimAngle = angle;
    const oct = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
    this.facing = SPRITE_FACINGS[oct];
    this.arm.setRotation(angle);
    // Espejo vertical del glifo para que el arma no quede patas arriba a la izq.
    const verticalFlip = Math.cos(angle) < 0 ? -1 : 1;
    this.weaponGfx.setScale(this.weaponScaleX(), verticalFlip);
    this.tick(this.scene.time.now);
    return this;
  }

  setAnimation(name: SpriteAnimation): this {
    const now = this.clock(this.scene.time.now);
    if (name === "attack" || name === "hit" || name === "death") {
      this.anim = name;
      const duration = spriteAnimationDuration(this.kind, name);
      // A manual Atlas timeline is addressed from zero; a live gameplay
      // one-shot is addressed from the scene clock.
      this.oneShotUntil = this.manualClock === undefined ? now + duration : duration;
      if (name === "death") this.state.dead = true;
    } else {
      this.baseAnim = name;
      if (this.anim !== "death") this.anim = name;
    }
    this.fxStep = -1;
    this.tick(now);
    return this;
  }

  /**
   * Pin the renderer to a deterministic animation timeline position. The
   * Visual Atlas calls this once per scrub/playback tick; gameplay never sets
   * it and therefore keeps the regular Phaser clock. One-shot clips hold their
   * final frame after their profile duration, which makes frame inspection
   * possible without racing a 150 ms flash.
   */
  setAnimationTime(milliseconds: number): this {
    this.manualClock = Math.max(0, Number.isFinite(milliseconds) ? milliseconds : 0);
    this.lastTick = 0;
    const duration = spriteAnimationDuration(this.kind, this.anim);
    if (this.anim === "attack" || this.anim === "hit" || this.anim === "death") {
      // `logicalNow` is the scrub value itself, so anchoring at duration lets
      // death/attack progress through the clip instead of resetting every
      // scrubbed frame.
      this.oneShotUntil = duration;
    }
    this.tick(this.scene.time.now);
    return this;
  }

  /** Alias used by timeline integrations that call the value a position. */
  setTimelinePosition(milliseconds: number): this {
    return this.setAnimationTime(milliseconds);
  }

  /** Return the pinned timeline position, or undefined when scene time drives. */
  getAnimationTime(): number | undefined {
    return this.manualClock;
  }

  /** Release the atlas pin and resume the live scene clock. */
  clearAnimationTime(): this {
    this.manualClock = undefined;
    this.lastTick = 0;
    this.tick(this.scene.time.now);
    return this;
  }

  /** Toggle attack/hit/death/ambient FX without rebuilding the sprite. */
  setEffectsEnabled(enabled: boolean): this {
    this.effectsEnabled = enabled;
    this.fxStep = -1;
    this.tick(this.clock(this.scene.time.now));
    return this;
  }

  setState(patch: PixelSpriteState): this {
    const prev = this.state;
    this.state = { ...prev, ...patch };
    if (patch.dead && !prev.dead) this.setAnimation("death");
    if (patch.dead === false && prev.dead) { this.anim = this.baseAnim = "idle"; this.oneShotUntil = 0; }
    if (patch.charging !== undefined && patch.charging !== prev.charging) this.fxStep = -1;
    this.tick(this.scene.time.now);
    return this;
  }

  setWeapon(weaponId: string): this {
    this.weaponId = getWeapon(weaponId).id;
    if (this.kind === "loot" || this.kind === "weapon") {
      this.color = RARITY_COLOR[getWeapon(weaponId).rarity];
      this.frameKey = -1; // el cuerpo (pedestal/cristal) tiñe con la rareza
    }
    this.redrawWeapon();
    this.tick(this.scene.time.now);
    return this;
  }

  setColor(color: number): this {
    this.color = color;
    this.frameKey = -1;
    this.redrawWeapon();
    this.tick(this.scene.time.now);
    return this;
  }

  setVisible(visible: boolean): this {
    this.container.setVisible(visible);
    return this;
  }

  setAlpha(alpha: number): this {
    this.container.setAlpha(alpha);
    return this;
  }

  /**
   * Zoom del usuario (p. ej. atlas). El movimiento ambiental multiplica este
   * factor cada tick sin pisarlo.
   */
  setScale(scale: number): this {
    this.userScale = scale;
    if (!this.ambient) this.container.setScale(scale);
    return this;
  }

  getContainer(): Phaser.GameObjects.Container {
    return this.container;
  }

  update(time?: number): this {
    this.tick(time ?? this.scene.time.now);
    return this;
  }

  destroy(): void {
    this.destroyed = true;
    this.container.destroy(true); // destruye todos los Graphics hijos
  }

  // --- interno ---------------------------------------------------------------

  private palette(flash: boolean): Pal {
    if (flash) { // hit: todo el cuerpo a blanco/brillo
      return { o: 0xffffff, m: 0xffffff, d: 0xdfe6ff, l: 0xffffff, w: this.color, g: 0xffffff, e: 0xffffff };
    }
    return {
      o: 0x0c0c16,
      m: this.color,
      d: shade(this.color, 0.45),
      l: shade(this.color, 1.5),
      w: 0xf4f6ff,
      g: 0xffb020,
      e: this.kind === "loot" || this.kind === "weapon"
        ? RARITY_COLOR[getWeapon(this.weaponId).rarity]
        : shade(this.color, 1.8),
    };
  }

  private tick(now: number): void {
    if (this.destroyed) return;
    const logicalNow = this.clock(now);
    const dt = this.lastTick ? Math.max(0, logicalNow - this.lastTick) : 16;
    this.lastTick = logicalNow;

    // Resolver one-shots.
    if (this.anim === "attack" || this.anim === "hit" || this.anim === "death") {
      // A scrubbed one-shot holds its final state; live gameplay returns to
      // the base loop after the clip duration as before.
      if (this.manualClock === undefined && logicalNow >= this.oneShotUntil && this.anim !== "death") this.anim = this.baseAnim;
    } else {
      this.anim = this.state.dead ? "death" : this.baseAnim;
    }
    if (this.anim === "walk") this.walkClock = this.manualClock === undefined ? this.walkClock + dt : logicalNow;

    const profile = getSpriteAnimationProfile(this.kind, this.anim);
    const duration = Math.max(1, profile.durationMs);
    const elapsed = this.animationElapsed(logicalNow, duration, profile.loop);
    const normalized = profile.loop
      ? ((elapsed % duration) + duration) % duration / duration
      : Math.min(1, Math.max(0, elapsed / duration));
    this.actingProgress = normalized;
    this.actingPhaseCount = spriteAnimationPhaseCount(this.anim);
    this.actingPhase = spriteAnimationPhase(this.kind, this.anim, elapsed);

    // Parpadeo de invulnerable: alpha del container, sin redibujos.
    if (this.state.invulnerable) {
      this.container.setAlpha(Math.floor(logicalNow / 90) % 2 === 0 ? 0.45 : 1);
    } else this.container.setAlpha(1);

    // Clave de frame: solo si cambia se redibuja el cuerpo.
    const flip = this.facing === "W" || this.facing === "NW" || this.facing === "SW";
    let frame = 0;
    if (this.anim === "walk") frame = Math.floor((this.walkClock / 1000) * spriteAnimationFps(this.kind, "walk")) % 2;
    else if (this.anim === "idle") frame = Math.floor((logicalNow / 1000) * spriteAnimationFps(this.kind, "idle")) % 2;
    let deathStage = -1;
    if (this.anim === "death") {
      // Manual timeline is addressed from zero; live gameplay still uses the
      // one-shot's scene-clock anchor.
      const elapsed = this.manualClock === undefined ? logicalNow - (this.oneShotUntil - spriteAnimationDuration(this.kind, "death")) : logicalNow;
      deathStage = spriteDeathStage(this.kind, elapsed);
    }
    // All values that affect the bitmap are encoded without allocating a
    // template string. Color/weapon changes explicitly invalidate frameKey in
    // setColor/setWeapon, so neither needs to be read on every update.
    const animCode = this.anim === "idle" ? 0
      : this.anim === "walk" ? 1
        : this.anim === "attack" ? 2
          : this.anim === "hit" ? 3 : 4;
    const key = ((((((animCode * 2 + frame) * 2 + (flip ? 1 : 0)) * 5) + deathStage + 1) * 8) + this.actingPhase);
    if (key !== this.frameKey) {
      this.frameKey = key;
      this.redrawBody(frame, flip, deathStage);
    }

    // FX dinámico, cuantizado a ~12 pasos/seg: one-shots, carga y ambient.
    const active = this.anim === "attack" || this.anim === "hit" || this.anim === "death" || this.state.charging;
    const step = active || this.ambient ? Math.floor(logicalNow / 80) : -1;
    if (step !== this.fxStep) {
      this.fxStep = step;
      this.redrawFx(logicalNow, deathStage);
    }

    this.applyAmbient(logicalNow, deathStage);
  }

  /** Atenuación del ambient durante/después de la muerte (one-shot tenue). */
  private ambientFade(deathStage: number): number {
    if (this.anim === "death" && deathStage >= 0) return Math.max(0, 1 - deathStage * 0.34);
    return this.state.dead ? 0 : 1;
  }

  private clock(sceneNow: number): number {
    return this.manualClock ?? sceneNow;
  }

  private animationElapsed(logicalNow: number, duration: number, loop: boolean): number {
    if (loop) return this.anim === "walk" ? this.walkClock : logicalNow;
    if (this.manualClock !== undefined) return logicalNow;
    return logicalNow - (this.oneShotUntil - duration);
  }

  // Apply the articulated pose without rotating/shearing/scaling the torso
  // bitmap. Each node owns a pivot; quantization keeps pixel edges crisp.
  private applyAmbient(now: number, deathStage: number): void {
    const duration = Math.max(1, spriteAnimationDuration(this.kind, this.anim));
    const profile = getSpriteAnimationProfile(this.kind, this.anim);
    const elapsed = this.animationElapsed(now, duration, profile.loop);
    spriteRigPose(this.kind, this.anim, elapsed, this.rigPose);
    const pose = this.rigPose;
    const r = this.radius;
    const fade = this.ambientFade(deathStage);
    const p = this.actingProgress;

    this.pelvisNode.setPosition(pixelQuantize(pose.pelvis.x), pixelQuantize(pose.pelvis.y));
    this.pelvisNode.setRotation(pixelQuantize(pose.pelvis.rotation));
    this.torsoNode.setPosition(pixelQuantize(pose.torso.x), pixelQuantize(-r * 0.08 + pose.torso.y));
    this.torsoNode.setRotation(pixelQuantize(pose.torso.rotation));
    this.headNode.setPosition(0, pixelQuantize(-r * 0.72 + pose.head.y));
    this.headNode.setRotation(pixelQuantize(pose.head.rotation));

    const shoulderY = -r * 0.12;
    this.leftUpperArmNode.setPosition(pixelQuantize(-r * 0.38), pixelQuantize(shoulderY));
    this.leftUpperArmNode.setRotation(pixelQuantize(pose.leftUpperArm.rotation));
    this.leftLowerArmNode.setPosition(0, pixelQuantize(r * 0.17));
    this.leftLowerArmNode.setRotation(pixelQuantize(pose.leftLowerArm.rotation));
    this.leftHandNode.setPosition(pixelQuantize(pose.leftHand.x), pixelQuantize(r * 0.2 + pose.leftHand.y));
    this.leftHandNode.setRotation(pixelQuantize(pose.leftHand.rotation));

    this.rightUpperArmNode.setPosition(pixelQuantize(r * 0.38), pixelQuantize(shoulderY));
    this.rightUpperArmNode.setRotation(pixelQuantize(this.aimAngle + pose.rightUpperArm.rotation));
    this.rightLowerArmNode.setPosition(0, pixelQuantize(r * 0.17));
    this.rightLowerArmNode.setRotation(pixelQuantize(pose.rightLowerArm.rotation));
    this.rightHandNode.setPosition(pixelQuantize(pose.rightHand.x), pixelQuantize(r * 0.2 + pose.rightHand.y));
    this.rightHandNode.setRotation(pixelQuantize(pose.rightHand.rotation));
    // Weapon is physically attached to the right hand pivot.
    const weaponSpec = weaponVisualFor(this.weaponId);
    const weaponRotation = this.kind === "loot"
      ? weaponSpec.pickupRotation
      : pose.weapon.rotation - pose.rightHand.rotation;
    this.weaponGfx.setRotation(pixelQuantize(weaponRotation));
    this.weaponFxGfx.setRotation(pixelQuantize(this.aimAngle));
    if (this.kind === "player" || this.kind === "ally" || this.kind === "loot") {
      this.weaponGfx.setScale(this.weaponScaleX(), this.weaponGfx.scaleY || 1);
    }

    const hipY = r * 0.34;
    this.leftUpperLegNode.setPosition(pixelQuantize(-r * 0.22), pixelQuantize(hipY));
    this.leftUpperLegNode.setRotation(pixelQuantize(pose.leftUpperLeg.rotation));
    this.leftLowerLegNode.setPosition(0, pixelQuantize(r * 0.2));
    this.leftLowerLegNode.setRotation(pixelQuantize(pose.leftLowerLeg.rotation));
    this.leftFootNode.setPosition(0, pixelQuantize(r * 0.19));
    this.leftFootNode.setRotation(pixelQuantize(pose.leftFoot.rotation));
    this.rightUpperLegNode.setPosition(pixelQuantize(r * 0.22), pixelQuantize(hipY));
    this.rightUpperLegNode.setRotation(pixelQuantize(pose.rightUpperLeg.rotation));
    this.rightLowerLegNode.setPosition(0, pixelQuantize(r * 0.2));
    this.rightLowerLegNode.setRotation(pixelQuantize(pose.rightLowerLeg.rotation));
    this.rightFootNode.setPosition(0, pixelQuantize(r * 0.19));
    this.rightFootNode.setRotation(pixelQuantize(pose.rightFoot.rotation));

    this.rigRoot.setPosition(0, 0);
    this.rigRoot.setRotation(0);
    this.rigRoot.setScale(1, 1);
    this.rigRoot.setAlpha(this.anim === "death" ? Math.max(0.25, 1 - p * 0.72) : 1);
    if (this.ambient && fade > 0) {
      if (this.kind === "rusher") this.rigRoot.setPosition(pixelQuantize(Math.sin(now * 0.9) * 0.9 * fade), pixelQuantize(Math.cos(now * 1.1) * 0.9 * fade));
      else if (this.kind === "ally") this.rigRoot.setPosition(0, pixelQuantize(Math.sin(now / 1000 * 2.2) * r * 0.12 * fade));
    }
    // User scale is an editor/world zoom; acting never distorts the root.
    this.container.setScale(this.userScale);
  }

  private redrawBody(frame: number, flip: boolean, deathStage: number): void {
    const graphics = [
      this.bodyGfx, this.headGfx, this.pelvisGfx,
      this.leftUpperArmGfx, this.leftLowerArmGfx, this.rightUpperArmGfx, this.rightLowerArmGfx,
      this.leftUpperLegGfx, this.leftLowerLegGfx, this.rightUpperLegGfx, this.rightLowerLegGfx,
      this.leftFootGfx, this.rightFootGfx,
    ];
    for (const gfx of graphics) gfx.clear();
    const cell = (this.radius * 2) / 8;
    const ox = -this.radius;
    const flash = this.anim === "hit";
    const pal = this.palette(flash);

    // Torso/head/pelvis are separate bitmap slices. Their containers carry
    // joints; no walk/attack path rotates or shears this torso Graphics.
    const grid = BITMAPS[this.kind];
    const firstRow = deathStage >= 0 ? deathStage * 2 : 0;
    this.drawBitmapSlice(this.bodyGfx, grid, 2, Math.min(6, 8 - firstRow), firstRow, cell, ox, pal, flip);
    this.drawBitmapSlice(this.headGfx, grid, 0, Math.min(3, 8 - firstRow), firstRow, cell, ox, pal, flip);
    this.drawBitmapSlice(this.pelvisGfx, grid, 5, 8, firstRow, cell, ox, pal, flip);

    // Limb pieces retain a crisp pixel silhouette while their parent pivots
    // supply gait/strike articulation. Kinds still use their own palette.
    this.drawLimb(this.leftUpperArmGfx, pal, cell * 1.25, cell * 1.55);
    this.drawLimb(this.leftLowerArmGfx, pal, cell * 1.05, cell * 1.35);
    this.drawLimb(this.rightUpperArmGfx, pal, cell * 1.25, cell * 1.55);
    this.drawLimb(this.rightLowerArmGfx, pal, cell * 1.05, cell * 1.35);
    this.drawLimb(this.leftUpperLegGfx, pal, cell * 1.4, cell * 1.8);
    this.drawLimb(this.leftLowerLegGfx, pal, cell * 1.2, cell * 1.65);
    this.drawLimb(this.rightUpperLegGfx, pal, cell * 1.4, cell * 1.8);
    this.drawLimb(this.rightLowerLegGfx, pal, cell * 1.2, cell * 1.65);
    this.drawLimb(this.leftFootGfx, pal, cell * 1.55, cell * 0.55);
    this.drawLimb(this.rightFootGfx, pal, cell * 1.55, cell * 0.55);

    // kind "weapon": glifo grande centrado sobre el pedestal.
    if (this.kind === "weapon") {
      const gfx = this.bodyGfx;
      const spec = weaponVisualFor(this.weaponId);
      const gpal = this.glyphPalette();
      const gcell = Math.max(2.5, cell * 0.9);
      const gw = spec.silhouette[0].length * gcell;
      // Sit the receiver directly on the small pedestal; the previous glyph
      // floated a full sprite-height above it and read like a UI icon.
      const pedestalTop = -this.radius * 0.45;
      this.drawWeaponBitmap(gfx, spec, gpal, gcell, -gw / 2, pedestalTop - spec.silhouette.length * gcell);
    }
  }

  private drawBitmapSlice(
    gfx: Phaser.GameObjects.Graphics,
    grid: string[],
    startRow: number,
    endRow: number,
    deathOffset: number,
    cell: number,
    ox: number,
    pal: Pal,
    flip: boolean,
  ): void {
    const safeStart = Math.max(startRow, deathOffset);
    const safeEnd = Math.min(endRow, 8);
    const localOrigin = (startRow + endRow) * 0.5;
    for (let row = safeStart; row < safeEnd; row++) {
      const line = grid[row];
      for (let col = 0; col < 8; col++) {
        const ch = line[flip ? 7 - col : col];
        if (ch === "." || ch === undefined) continue;
        const color = pal[ch];
        if (color === undefined) continue;
        gfx.fillStyle(color, 1);
        gfx.fillRect(ox + col * cell, (row - localOrigin) * cell, cell, cell);
      }
    }
  }

  private drawLimb(gfx: Phaser.GameObjects.Graphics, pal: Pal, width: number, height: number): void {
    gfx.fillStyle(pal.o, 1);
    gfx.fillRect(-width * 0.5 - 1, -1, width + 2, height + 2);
    gfx.fillStyle(pal.m, 1);
    gfx.fillRect(-width * 0.5, 0, width, height);
    gfx.fillStyle(pal.d, 1);
    gfx.fillRect(-width * 0.5, height * 0.62, width, height * 0.38);
    gfx.fillStyle(pal.l, 1);
    gfx.fillRect(-width * 0.5, 0, Math.max(1, width * 0.25), height * 0.42);
  }

  private glyphPalette(): Pal {
    const spec = weaponVisualFor(this.weaponId);
    const body = {
      pistol: 0x8294ad,
      shotgun: 0x7d8b9b,
      rifle: 0x687b91,
      smg: 0x55677d,
      flamethrower: 0x477f79,
      rocket: 0x697b68,
    }[spec.id];
    return {
      o: spec.outline,
      // Weapon bodies stay neutral so they separate from the player's green
      // body; only the authored accent marks energy, muzzle, or rare metal.
      m: body,
      d: shade(body, 0.45),
      l: shade(body, 1.42),
      w: 0xf4f6ff,
      g: 0xffb020,
      e: spec.accent,
    };
  }

  private redrawWeapon(): void {
    const gfx = this.weaponGfx;
    gfx.clear();
    this.weaponFxGfx.clear();
    // Brazo+arma: solo player/ally llevan arma en la mano; loot la exhibe arriba.
    const held = this.kind === "player" || this.kind === "ally";
    const shown = held || this.kind === "loot";
    if (!shown) return;
    const spec = weaponVisualFor(this.weaponId);
    const pal = this.glyphPalette();
    // Native matrices are intentionally larger than the old 8-cell glyphs;
    // at the 18px player radius this yields a 36–60px physical read.
    const cell = Math.max(2.4, this.radius / 7.2);
    if (held) {
      // Hand covers the authored grip pivot; the arm container rotates to the
      // exact aim vector and the matrix never rotates around its own centre.
      gfx.fillStyle(shade(this.color, 1.5), 1);
      gfx.fillRect(0, -cell * 0.5, cell, cell);
    }
    const width = spec.silhouette[0].length;
    const ox = held ? -spec.handPivot[0] * cell : -(width * cell) / 2;
    const oy = held ? -spec.handPivot[1] * cell : -this.radius * 0.72;
    this.drawWeaponBitmap(gfx, spec, pal, cell, ox, oy);
    // Loot is the exact held art at a canonical ground angle, with only the
    // existing contact shadow. A tiny metal pin anchors the physical pickup.
    if (this.kind === "loot") {
      gfx.fillStyle(spec.outline, 0.85);
      gfx.fillRect(ox + spec.handPivot[0] * cell - cell * 0.55, oy + spec.handPivot[1] * cell, cell * 1.1, cell * 0.6);
    }
    if (held || this.kind === "loot") this.weaponGfx.setScale(this.weaponScaleX(), this.weaponGfx.scaleY || 1);
  }

  /** Stretch the authored art just enough for its muzzleCell to meet the
   * shared world endpoint; the hand pivot remains fixed on the rig. */
  private weaponScaleX(): number {
    const spec = weaponVisualFor(this.weaponId);
    if (this.kind !== "player" && this.kind !== "ally" && this.kind !== "loot") return 1;
    const cell = Math.max(2.4, this.radius / 7.2);
    const fromHand = Math.max(1, (spec.muzzleCell[0] - spec.handPivot[0] + 0.5) * cell);
    const handFromCentre = this.radius * 0.38;
    const targetFromCentre = this.radius + spec.muzzleReach;
    return Math.min(2.2, Math.max(1, (targetFromCentre - handFromCentre) / fromHand));
  }

  private drawWeaponBitmap(
    gfx: Phaser.GameObjects.Graphics,
    spec: ReturnType<typeof weaponVisualFor>,
    pal: Pal,
    cell: number,
    ox: number,
    oy: number,
  ): void {
    for (let row = 0; row < spec.silhouette.length; row += 1) {
      const line = spec.silhouette[row];
      for (let col = 0; col < line.length; col += 1) {
        const ch = line[col];
        if (ch === ".") continue;
        const color = pal[ch];
        if (color === undefined) continue;
        gfx.fillStyle(color, 1);
        gfx.fillRect(ox + col * cell, oy + row * cell, cell, cell);
      }
    }
    this.drawWeaponDetails(gfx, spec, cell, ox, oy);
  }

  /** Small high-contrast parts that make otherwise compact matrices nameable. */
  private drawWeaponDetails(
    gfx: Phaser.GameObjects.Graphics,
    spec: ReturnType<typeof weaponVisualFor>,
    cell: number,
    ox: number,
    oy: number,
  ): void {
    const dark = spec.outline;
    const metal = 0xb7c3d4;
    const highlight = 0xeaf1fb;
    const accent = spec.accent;
    const at = (col: number, row: number) => ({ x: ox + col * cell, y: oy + row * cell });
    const fill = (col: number, row: number, width: number, height: number, color: number, alpha = 1) => {
      const p = at(col, row);
      gfx.fillStyle(color, alpha);
      gfx.fillRect(p.x, p.y, width * cell, height * cell);
    };
    if (spec.id === "pistol") {
      // Warm polymer grip + distinct trigger guard below a cool steel slide.
      gfx.fillStyle(0x6d5045, 1);
      gfx.fillPoints([at(4.2, 4.2), at(7.3, 4.2), at(6.3, 9.6), at(4.6, 9.6)], true);
      const p = at(5.3, 4.4);
      gfx.lineStyle(Math.max(1, cell * 0.38), dark, 1);
      gfx.strokeCircle(p.x, p.y, cell * 0.72);
      gfx.fillStyle(accent, 0.9);
      gfx.fillRect(at(10.7, 1.5).x, at(10.7, 1.5).y, cell * 0.8, cell * 0.45);
    } else if (spec.id === "shotgun") {
      // Warm stock and pump separate the receiver from the defining barrels.
      gfx.fillStyle(0x765040, 1);
      gfx.fillPoints([at(0.3, 2.4), at(5.8, 2.4), at(8.1, 7.8), at(3.1, 9.8), at(0.3, 8)], true);
      fill(6.4, 3.2, 4.6, 3.5, 0x69788b);
      fill(8.1, 6.1, 3.1, 1.1, 0x9b684a);
      // Two parallel dark barrel bores with separate metal rims.
      const top = at(10.5, 2.25);
      const lower = at(10.5, 4.35);
      gfx.lineStyle(Math.max(1, cell * 0.48), dark, 1);
      gfx.lineBetween(top.x, top.y, at(19.2, 2.25).x, at(19.2, 2.25).y);
      gfx.lineBetween(lower.x, lower.y, at(19.2, 4.35).x, at(19.2, 4.35).y);
      gfx.lineStyle(Math.max(1, cell * 0.2), metal, 0.95);
      gfx.lineBetween(top.x, top.y - cell * 0.14, at(19.2, 2.25).x, at(19.2, 2.25).y - cell * 0.14);
      gfx.lineBetween(lower.x, lower.y + cell * 0.14, at(19.2, 4.35).x, at(19.2, 4.35).y + cell * 0.14);
    } else if (spec.id === "rifle") {
      // Wood stock + cool receiver make this longer than the SMG/shotgun.
      gfx.fillStyle(0x6d4f43, 1);
      gfx.fillPoints([at(0.2, 2.8), at(7.4, 3.2), at(8.3, 7.6), at(2.8, 8.8), at(0.2, 7.5)], true);
      fill(7, 3.1, 6.5, 3.5, 0x5b6f88);
      gfx.lineStyle(Math.max(1, cell * 0.3), dark, 1);
      gfx.lineBetween(at(13, 3.9).x, at(13, 3.9).y, at(21.7, 3.9).x, at(21.7, 3.9).y);
      gfx.lineStyle(Math.max(1, cell * 0.2), highlight, 0.85);
      gfx.lineBetween(at(14, 3.9).x, at(14, 3.9).y, at(21.4, 3.9).x, at(21.4, 3.9).y);
      // Box magazine below the receiver and a raised scope on its rear third.
      const mag = at(9.4, 6.4);
      gfx.fillStyle(dark, 1);
      gfx.fillRect(mag.x, mag.y, cell * 2.1, cell * 3.1);
      gfx.fillStyle(metal, 1);
      gfx.fillRect(mag.x + cell * 0.35, mag.y + cell * 0.25, cell * 1.3, cell * 1.9);
      gfx.fillStyle(0xffb35a, 0.85);
      gfx.fillRect(mag.x + cell * 0.38, mag.y + cell * 2.15, cell * 1.25, cell * 0.45);
      const scope = at(11.4, 1.3);
      gfx.fillStyle(dark, 1);
      gfx.fillRect(scope.x, scope.y, cell * 3.2, cell * 0.9);
      gfx.fillStyle(highlight, 0.9);
      gfx.fillRect(scope.x + cell * 0.5, scope.y, cell * 1.8, cell * 0.28);
    } else if (spec.id === "smg") {
      // Compact dark receiver and short barrel; the curved mag hangs below.
      fill(2.1, 2.5, 10, 4.2, 0x44566d);
      fill(11.7, 3.2, 4.2, 1.9, 0x2a3446);
      const mag = at(6.1, 6.8);
      gfx.fillStyle(dark, 1);
      gfx.fillPoints([mag, at(8.6, 6.8), at(8.7, 10.4), at(7.2, 11), at(6.1, 9.6)], true);
      gfx.fillStyle(accent, 0.9);
      gfx.fillRect(mag.x + cell * 0.45, mag.y + cell * 0.5, cell * 1.05, cell * 2.3);
      fill(3.7, 6.1, 2.2, 3.6, 0x2d3443);
    } else if (spec.id === "flamethrower") {
      // Colored tanks, copper hose, and a bell nozzle are the full read.
      fill(0.2, 0.8, 4, 3.9, 0x275c64);
      fill(6.2, 0.8, 4, 3.9, 0x8b4d3c);
      for (const row of [1.1, 3.25]) {
        gfx.lineStyle(Math.max(1, cell * 0.35), row < 2 ? 0xb4f2e4 : 0xf1b17c, 0.9);
        gfx.lineBetween(at(1.1, row).x, at(1.1, row).y, at(3.2, row).x, at(3.2, row).y);
        gfx.lineBetween(at(6.8, row).x, at(6.8, row).y, at(8.9, row).x, at(8.9, row).y);
      }
      fill(9.1, 5.5, 6.1, 3.3, 0x3e6863);
      gfx.lineStyle(Math.max(1, cell * 0.45), 0xa36c4b, 1);
      gfx.beginPath();
      gfx.moveTo(at(5.2, 4.8).x, at(5.2, 4.8).y);
      gfx.lineTo(at(7.3, 6.3).x, at(7.3, 6.3).y);
      gfx.strokePath();
      gfx.fillStyle(accent, 0.95);
      gfx.fillPoints([at(15.3, 5.2), at(19.5, 6.1), at(18.9, 8), at(15.3, 8.6)], true);
      gfx.fillStyle(0xffd36a, 0.95);
      gfx.fillRect(at(17.3, 6.45).x, at(17.3, 6.45).y, cell * 1.25, cell * 0.9);
    } else {
      // Olive tube, warm warhead, rear fins, and sight distinguish the launcher.
      fill(2.4, 2.8, 15.2, 5.4, 0x556a5f);
      gfx.fillStyle(0x9e4d3d, 1);
      gfx.fillPoints([at(17.2, 2.8), at(21.1, 5.5), at(17.2, 8.2)], true);
      gfx.fillStyle(0xd36b46, 1);
      gfx.fillTriangle(at(20.6, 5.5).x, at(20.6, 5.5).y, at(17.4, 4.5).x, at(17.4, 4.5).y, at(17.4, 6.5).x, at(17.4, 6.5).y);
      gfx.fillStyle(0x9b6448, 1);
      gfx.fillPoints([at(2.8, 7.1), at(6.1, 7.1), at(4.8, 10)], true);
      gfx.fillPoints([at(2.8, 2.8), at(6.1, 2.8), at(4.8, 0.2)], true);
      // Tube bands, sight, and rear fins; warhead remains the bright tip.
      gfx.lineStyle(Math.max(1, cell * 0.28), highlight, 0.8);
      gfx.lineBetween(at(6.5, 3.15).x, at(6.5, 3.15).y, at(6.5, 7.5).x, at(6.5, 7.5).y);
      gfx.lineBetween(at(14.5, 3.15).x, at(14.5, 3.15).y, at(14.5, 7.5).x, at(14.5, 7.5).y);
      gfx.fillStyle(accent, 0.92);
      gfx.fillRect(at(11.1, 1.1).x, at(11.1, 1.1).y, cell * 2.6, cell * 0.55);
    }
  }

  private redrawFx(now: number, deathStage: number): void {
    const gfx = this.fxGfx;
    this.weaponFxGfx.clear();
    this.weaponFxGfx.setVisible(false);
    gfx.clear();
    if (!this.effectsEnabled) return;
    const r = this.radius;
    const acting = this.actingProgress;
    if (this.anim === "attack") {
      // Anticipation telegraph, contact flash and a follow-through arc are
      // visibly distinct even when the bitmap itself is only 8×8.
      const p = acting;
      if (p < 0.36) {
        const telegraph = p / 0.36;
        gfx.lineStyle(1.5, this.palette(false).e, 0.28 + telegraph * 0.35);
        gfx.beginPath();
        gfx.arc(0, 0, r + 3 + telegraph * 3, this.aimAngle - 0.42, this.aimAngle + 0.42);
        gfx.strokePath();
      } else if (p < 0.62) {
        const impact = (p - 0.36) / 0.26;
        gfx.lineStyle(2.5, this.palette(false).e, 0.95 - impact * 0.55);
        gfx.beginPath();
        gfx.arc(0, 0, r + 7 + impact * 7, this.aimAngle - 0.92, this.aimAngle + 0.92);
        gfx.strokePath();
        gfx.fillStyle(0xffffff, 0.7 - impact * 0.5);
        gfx.fillRect(Math.cos(this.aimAngle) * (r + 7) - 2, Math.sin(this.aimAngle) * (r + 7) - 2, 4, 4);
        const endpoint = weaponMuzzleOrigin(
          this.container.x,
          this.container.y,
          Math.cos(this.aimAngle),
          Math.sin(this.aimAngle),
          this.weaponId,
          this.radius,
        );
        this.weaponFxGfx.setPosition(endpoint.x - this.container.x, endpoint.y - this.container.y);
        this.weaponFxGfx.setRotation(pixelQuantize(this.aimAngle));
        this.weaponFxGfx.setVisible(true);
        this.drawWeaponMuzzle(this.weaponFxGfx, impact);
        // Keep a one-pixel-hot endpoint marker on the actor FX layer too. It
        // makes the canonical world origin survive camera/rig transforms and
        // reads as the bullet leaving the barrel, not a torso-centred arc.
        gfx.fillStyle(0xffffff, Math.max(0.35, 0.9 - impact * 0.4));
        gfx.fillCircle(endpoint.x - this.container.x, endpoint.y - this.container.y, Math.max(1.5, cellForRadius(this.radius) * 0.45));
      } else {
        const follow = Math.min(1, (p - 0.62) / 0.38);
        gfx.lineStyle(1.5, this.palette(false).e, 0.55 - follow * 0.4);
        gfx.beginPath();
        gfx.arc(0, 0, r + 10 - follow * 4, this.aimAngle - 1.12 + follow * 0.2, this.aimAngle + 0.94 - follow * 0.2);
        gfx.strokePath();
      }
    } else if (this.anim === "hit") {
      const p = acting;
      const recoil = p < 0.3 ? p / 0.3 : p < 0.72 ? 1 : 1 - (p - 0.72) / 0.28;
      gfx.lineStyle(2 + recoil, 0xffffff, 0.36 + recoil * 0.58);
      gfx.strokeCircle(0, 0, r + 2 + recoil * 5);
      gfx.fillStyle(0xffffff, recoil * 0.48);
      gfx.fillRect(Math.cos(this.aimAngle) * (r + 2 + recoil * 3) - 2, Math.sin(this.aimAngle) * (r + 2 + recoil * 3) - 2, 4, 4);
    } else if (this.anim === "death") {
      // Puff determinista of the collapse/impact/settle phases.
      const spread = 1 + acting * 1.2;
      const alpha = 0.26 + (acting < 0.6 ? acting * 1.2 : (1 - acting) * 0.35);
      gfx.fillStyle(this.palette(false).e, alpha);
      const n = acting < 0.2 ? 2 : acting < 0.45 ? 4 : acting < 0.7 ? 7 : 5;
      for (let i = 0; i < n && i < PUFF.length; i++) {
        gfx.fillRect(PUFF[i][0] * spread - 2, PUFF[i][1] * spread - 2, 4, 4);
      }
    }
    if (this.state.charging) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 120);
      gfx.lineStyle(1.5, this.palette(false).e, 0.4 + pulse * 0.5);
      gfx.strokeCircle(0, 0, r + 2 + pulse * 3);
    }

    // Ambient por kind (docs/visual-plan): anillos, coronas, órbitas, estelas.
    // Cuantizado a 12 pasos/seg, mismo Graphics reutilizado, atenuado al morir.
    if (this.ambient) {
      const fade = this.ambientFade(deathStage);
      if (fade > 0) this.redrawAmbientFx(now, fade);
    }
  }

  /** Per-family muzzle language anchored to the authored muzzle cell. */
  private drawWeaponMuzzle(gfx: Phaser.GameObjects.Graphics, impact: number): void {
    const spec = weaponVisualFor(this.weaponId);
    const cell = Math.max(2.4, this.radius / 7.2);
    // The Graphics is positioned at the canonical shared muzzle endpoint by
    // redrawFx; the authored matrix's muzzleCell is used to size the flash,
    // while weaponMuzzleOrigin remains the one source of world coordinates.
    const x = 0;
    const y = 0;
    const muzzleSpan = Math.max(1, spec.muzzleCell[0] - spec.handPivot[0]);
    const alpha = Math.max(0.25, 0.95 - impact * 0.45);
    const accent = spec.accent;
    const warm = spec.id === "rifle" ? 0xe8fbff : spec.id === "rocket" ? 0xfff1cf : 0xffd66b;
    // A compact multi-tone flash stays local to the barrel; the actor-centre
    // arc remains the anticipation/follow-through cue, never the muzzle.
    if (spec.id === "pistol") {
      gfx.fillStyle(warm, alpha);
      gfx.fillTriangle(x + cell * (1.35 + muzzleSpan * 0.03), y, x, y - cell * 1.1, x, y + cell * 1.1);
      gfx.fillStyle(0xffffff, Math.min(1, alpha + 0.1));
      gfx.fillRect(x + cell * 0.35, y - cell * 0.35, cell * 0.9, cell * 0.7);
    } else if (spec.id === "shotgun") {
      gfx.fillStyle(warm, alpha);
      gfx.fillTriangle(x + cell * (1.9 + muzzleSpan * 0.04), y, x, y - cell * 1.7, x, y + cell * 1.7);
      gfx.fillStyle(accent, alpha * 0.72);
      gfx.fillTriangle(x + cell * 1.8, y, x, y - cell * 0.8, x, y + cell * 0.8);
    } else if (spec.id === "rifle") {
      gfx.fillStyle(0xffffff, alpha);
      gfx.fillRect(x, y - cell * 0.45, cell * 3.8, cell * 0.9);
      gfx.fillStyle(accent, alpha * 0.7);
      gfx.fillRect(x + cell * 1.2, y - cell * 1.1, cell * 2.7, cell * 0.35);
    } else if (spec.id === "smg") {
      gfx.fillStyle(accent, alpha);
      gfx.fillRect(x, y - cell * 1.4, cell * 2.2, cell * 0.8);
      gfx.fillRect(x, y + cell * 0.6, cell * 2.2, cell * 0.8);
      gfx.fillStyle(warm, alpha * 0.9);
      gfx.fillRect(x + cell * 0.6, y - cell * 0.35, cell * 2.4, cell * 0.7);
    } else if (spec.id === "flamethrower") {
      gfx.fillStyle(0xfff4b0, alpha);
      gfx.fillCircle(x + cell * 0.7, y, cell * (0.75 + (1 - impact) * 0.35));
      gfx.fillStyle(0xff8c22, alpha * 0.78);
      gfx.fillTriangle(x + cell * 3.1, y, x + cell * 0.2, y - cell * 1.25, x + cell * 0.2, y + cell * 1.25);
    } else {
      // Rocket launch reads from both the forward flash and the rear backblast.
      gfx.fillStyle(warm, alpha);
      gfx.fillTriangle(x + cell * 2.4, y, x, y - cell * 1.1, x, y + cell * 1.1);
      gfx.fillStyle(0xff5b3d, alpha * 0.82);
      gfx.fillTriangle(-cell * 1.6, y, -cell * 0.1, y - cell * 1.3, -cell * 0.1, y + cell * 1.3);
    }
  }

  private redrawAmbientFx(now: number, fade: number): void {
    const gfx = this.fxGfx;
    const r = this.radius;
    const pal = this.palette(false);
    const t = now / 1000;
    switch (this.kind) {
      case "rusher": {
        // estela trasera: 3 trazos cortos opuestos al aim, decrecientes
        const bx = -Math.cos(this.aimAngle);
        const by = -Math.sin(this.aimAngle);
        for (let i = 1; i <= 3; i++) {
          gfx.fillStyle(pal.e, (0.5 - i * 0.13) * fade);
          gfx.fillRect(bx * (r + i * 4) - 1.5, by * (r + i * 4) - 1.5, 3, 3);
        }
        break;
      }
      case "tank": {
        const pulse = 0.5 + 0.5 * Math.sin(t * 1.8);
        gfx.lineStyle(1.5, pal.e, (0.25 + pulse * 0.35) * fade);
        gfx.strokeCircle(0, 0, r + 2 + pulse * 2.5);
        break;
      }
      case "elite": {
        // corona giratoria de 4 púas + aura intensa
        const pulse = 0.5 + 0.5 * Math.sin(t * 3);
        gfx.lineStyle(1, pal.e, (0.3 + pulse * 0.4) * fade);
        gfx.strokeCircle(0, 0, r + 2);
        for (let i = 0; i < 4; i++) {
          const a = t * 1.6 + i * (Math.PI / 2);
          gfx.fillStyle(pal.e, 0.85 * fade);
          gfx.fillRect(Math.cos(a) * (r + 5) - 1.5, Math.sin(a) * (r + 5) - 1.5, 3, 3);
        }
        break;
      }
      case "ally": {
        // satélites en órbita elíptica
        for (let i = 0; i < 2; i++) {
          const a = t * 2 + i * Math.PI;
          gfx.fillStyle(pal.g, 0.9 * fade);
          gfx.fillRect(Math.cos(a) * (r + 4) - 1, Math.sin(a) * (r + 4) * 0.6 - 1, 2, 2);
        }
        break;
      }
      case "loot": {
        // ring de rareza + pulse
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.6);
        gfx.lineStyle(1.5, pal.e, (0.35 + pulse * 0.45) * fade);
        gfx.strokeCircle(0, 0, r + 3 + pulse * 2);
        break;
      }
      case "boss": {
        // órbita de 3 fragmentos + corona
        for (let i = 0; i < 3; i++) {
          const a = t * 0.9 + i * ((Math.PI * 2) / 3);
          gfx.fillStyle(pal.g, 0.8 * fade);
          gfx.fillRect(Math.cos(a) * (r + 6) - 1.5, Math.sin(a) * (r + 6) - 1.5, 3, 3);
        }
        gfx.lineStyle(1.5, pal.e, 0.4 * fade);
        gfx.beginPath();
        gfx.arc(0, 0, r + 2, t * 0.5, t * 0.5 + Math.PI * 1.2);
        gfx.strokePath();
        break;
      }
      case "power": {
        // anillo rúnico giratorio
        for (let i = 0; i < 4; i++) {
          const a = t * 1.4 + i * (Math.PI / 2);
          gfx.fillStyle(pal.e, 0.8 * fade);
          gfx.fillRect(Math.cos(a) * (r + 4) - 1, Math.sin(a) * (r + 4) - 1, 2, 2);
        }
        break;
      }
    }
  }
}
