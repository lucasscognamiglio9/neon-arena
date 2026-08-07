import Phaser from "phaser";

/** Projectile families stay aligned with the six weapon IDs in weaponVisuals. */
export type ProjectileKind = "pistol" | "pellet" | "beam" | "smg" | "flame" | "rocket";

export interface ProjectileTimeline {
  readonly travelMs: number;
  readonly impactMs: number;
  readonly totalMs: number;
}

const TIMELINES: Record<ProjectileKind, ProjectileTimeline> = {
  pistol: { travelMs: 220, impactMs: 140, totalMs: 420 },
  pellet: { travelMs: 300, impactMs: 180, totalMs: 520 },
  beam: { travelMs: 300, impactMs: 220, totalMs: 560 },
  smg: { travelMs: 190, impactMs: 140, totalMs: 390 },
  flame: { travelMs: 360, impactMs: 260, totalMs: 700 },
  rocket: { travelMs: 520, impactMs: 850, totalMs: 1_450 },
};

export function projectileTimelineForKind(kind: string): ProjectileTimeline {
  switch (kind) {
    case "pistol":
    case "pellet":
    case "beam":
    case "smg":
    case "flame":
    case "rocket":
      return TIMELINES[kind];
    default:
      return TIMELINES.pistol;
  }
}

function normalizeKind(kind: string): ProjectileKind {
  return kind in TIMELINES ? kind as ProjectileKind : "pistol";
}

function shade(color: number, factor: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((color >> 16) & 0xff) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((color >> 8) & 0xff) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((color & 0xff) * factor)));
  return (r << 16) | (g << 8) | b;
}

/**
 * Procedural projectile renderer. It deliberately uses physical masses rather
 * than one-cell glyphs: a cartridge has a casing/nose, a rocket has tube/fins,
 * and flame has a hot core plus an orange plume and smoke. The same object can
 * be driven by live scene time or pinned to an Atlas timeline for inspection.
 */
export class ProjectileView {
  private readonly scene: Phaser.Scene;
  private readonly kind: ProjectileKind;
  private readonly color: number;
  private readonly pierce: number;
  private readonly container: Phaser.GameObjects.Container;
  private readonly trailGfx: Phaser.GameObjects.Graphics;
  private readonly glowGfx: Phaser.GameObjects.Graphics;
  private readonly tipGfx: Phaser.GameObjects.Graphics;
  private readonly coreGfx: Phaser.GameObjects.Graphics;
  private readonly impactGfx: Phaser.GameObjects.Graphics;
  private readonly scorchGfx: Phaser.GameObjects.Graphics;

  private vx = 0;
  private vy = 0;
  private speed = 0;
  private phase: number;
  private manualTime: number | undefined;
  private x = 0;
  private y = 0;

  constructor(scene: Phaser.Scene, kind: string, color: number, pierce: number) {
    this.scene = scene;
    this.kind = normalizeKind(kind);
    this.color = color;
    this.pierce = Math.max(0, pierce);
    this.phase = Math.random() * Math.PI * 2;

    this.container = scene.add.container(0, 0);
    this.trailGfx = scene.add.graphics();
    this.glowGfx = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    this.tipGfx = scene.add.graphics();
    this.coreGfx = scene.add.graphics();
    this.impactGfx = scene.add.graphics();
    this.scorchGfx = scene.add.graphics();
    this.container.add([
      this.scorchGfx,
      this.trailGfx,
      this.glowGfx,
      this.tipGfx,
      this.coreGfx,
      this.impactGfx,
    ]);
    this.drawGlow();
    this.drawTip();
    this.drawCore();
    this.impactGfx.setVisible(false);
    this.scorchGfx.setVisible(false);
  }

  /** Set a deterministic Atlas timeline; live gameplay leaves this unset. */
  setAnimationTime(milliseconds: number): this {
    this.manualTime = Math.max(0, Number.isFinite(milliseconds) ? milliseconds : 0);
    this.animate();
    return this;
  }

  clearAnimationTime(): this {
    this.manualTime = undefined;
    this.animate();
    return this;
  }

  getAnimationTime(): number | undefined {
    return this.manualTime;
  }

  setPosition(x: number, y: number): this {
    this.x = x;
    this.y = y;
    this.container.setPosition(x, y);
    this.animate();
    return this;
  }

  setVelocity(vx: number, vy: number): this {
    this.vx = vx;
    this.vy = vy;
    this.speed = Math.hypot(vx, vy);
    if (this.speed > 1) this.container.rotation = Math.atan2(vy, vx);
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

  destroy(): void {
    this.container.destroy(true);
  }

  // -------------------------------------------------------------------------
  // Authored projectile masses
  // -------------------------------------------------------------------------

  private drawGlow(): void {
    const g = this.glowGfx;
    const r = this.coreRadius();
    const alpha = this.kind === "rocket" ? 0.16 : this.kind === "flame" ? 0.13 : 0.08;
    g.fillStyle(this.color, alpha);
    g.fillCircle(0, 0, r * (this.kind === "rocket" ? 2.1 : 1.65));
  }

  private drawTip(): void {
    const g = this.tipGfx;
    const r = this.coreRadius();
    if (this.kind === "pistol" || this.kind === "smg") {
      g.fillStyle(0xf4f6ff, 0.95);
      g.fillRect(r * 0.55, -r * 0.28, r * 0.42, r * 0.56);
    } else if (this.kind === "beam") {
      g.fillStyle(0xffffff, 0.9);
      g.fillRect(r * 0.7, -r * 0.22, r * 0.72, r * 0.44);
    } else if (this.kind === "rocket") {
      g.fillStyle(0xfff1cf, 0.95);
      g.fillTriangle(r * 1.45, 0, r * 0.45, -r * 0.68, r * 0.45, r * 0.68);
    }
  }

  private drawCore(): void {
    const g = this.coreGfx;
    g.clear();
    const body = this.color;
    const mid = shade(body, 0.72);
    const dark = shade(body, 0.34);
    const light = shade(body, 1.42);
    const r = this.coreRadius();

    if (this.kind === "pistol") {
      // Casing + nose: a readable 3×9 cartridge instead of a single dash.
      g.fillStyle(dark, 1);
      g.fillRect(-r * 0.95, -r * 0.42, r * 1.75, r * 0.84);
      g.fillStyle(mid, 1);
      g.fillRect(-r * 0.72, -r * 0.28, r * 1.2, r * 0.56);
      g.fillStyle(light, 1);
      g.fillRect(r * 0.5, -r * 0.3, r * 0.34, r * 0.6);
    } else if (this.kind === "pellet") {
      g.fillStyle(dark, 1);
      g.fillCircle(0, 0, r * 0.78);
      g.fillStyle(0xfff2c2, 1);
      g.fillCircle(0, 0, r * 0.43);
      g.fillStyle(body, 0.95);
      g.fillRect(-r * 0.2, -r * 0.72, r * 0.4, r * 0.5);
    } else if (this.kind === "beam") {
      g.fillStyle(dark, 1);
      g.fillRect(-r * 1.2, -r * 0.5, r * 2.9, r);
      g.fillStyle(body, 1);
      g.fillRect(-r * 0.95, -r * 0.27, r * 2.35, r * 0.54);
      g.fillStyle(0xf0feff, 1);
      g.fillRect(-r * 0.35, -r * 0.17, r * 1.55, r * 0.34);
    } else if (this.kind === "smg") {
      g.fillStyle(dark, 1);
      g.fillRect(-r * 0.85, -r * 0.62, r * 1.75, r * 1.24);
      g.fillStyle(mid, 1);
      g.fillRect(-r * 0.62, -r * 0.38, r * 1.35, r * 0.76);
      g.fillStyle(light, 1);
      g.fillRect(r * 0.42, -r * 0.28, r * 0.45, r * 0.56);
    } else if (this.kind === "flame") {
      this.drawFlameParticle(g, 0, 0, r, 0.95);
    } else {
      // Tube, dark rear cap, pointed nose and two lower fins.
      g.fillStyle(dark, 1);
      g.fillRect(-r * 1.25, -r * 0.52, r * 2.35, r * 1.04);
      g.fillStyle(mid, 1);
      g.fillRect(-r * 1.05, -r * 0.3, r * 1.85, r * 0.6);
      g.fillStyle(0xffe8bb, 1);
      g.fillTriangle(r * 1.55, 0, r * 0.72, -r * 0.52, r * 0.72, r * 0.52);
      g.fillStyle(body, 1);
      g.fillTriangle(-r * 0.65, r * 0.45, -r * 0.05, r * 0.45, -r * 0.45, r * 1.02);
      g.fillTriangle(-r * 0.65, -r * 0.45, -r * 0.05, -r * 0.45, -r * 0.45, -r * 1.02);
    }
  }

  private drawFlameParticle(g: Phaser.GameObjects.Graphics, x: number, y: number, size: number, alpha: number): void {
    g.fillStyle(0xff3d16, alpha * 0.92);
    g.fillTriangle(x + size * 1.8, y, x - size * 0.35, y - size * 1.1, x - size * 0.35, y + size * 1.1);
    g.fillStyle(0xff8c22, alpha);
    g.fillTriangle(x + size * 1.15, y, x - size * 0.25, y - size * 0.75, x - size * 0.25, y + size * 0.75);
    g.fillStyle(0xfff4ae, alpha);
    g.fillTriangle(x + size * 0.55, y, x - size * 0.18, y - size * 0.36, x - size * 0.18, y + size * 0.36);
  }

  private coreRadius(): number {
    switch (this.kind) {
      case "rocket": return 8;
      case "beam": return 5;
      case "flame": return 6;
      case "pellet": return 4;
      case "smg": return 4.5;
      default: return 4.5;
    }
  }

  // -------------------------------------------------------------------------
  // Flight and impact phases
  // -------------------------------------------------------------------------

  private animate(): void {
    const now = this.manualTime ?? this.scene.time.now;
    const timeline = TIMELINES[this.kind];
    const impactElapsed = this.manualTime === undefined ? -1 : now - timeline.travelMs;
    if (impactElapsed >= 0) {
      this.drawImpact(Math.min(timeline.impactMs, impactElapsed));
      return;
    }

    this.impactGfx.setVisible(false);
    this.scorchGfx.setVisible(false);
    this.coreGfx.setVisible(true);
    this.tipGfx.setVisible(true);
    this.glowGfx.setVisible(true);
    const pulse = Math.sin(now / 1000 * 8 + this.phase);
    this.coreGfx.setScale(1 + pulse * (this.kind === "rocket" ? 0.06 : 0.1));
    this.glowGfx.setAlpha(this.kind === "rocket" ? 0.78 + pulse * 0.12 : 0.84 + pulse * 0.08);
    this.drawTrail(now);
  }

  private drawTrail(now: number): void {
    const g = this.trailGfx;
    g.clear();
    if (this.kind === "flame") {
      for (let i = 0; i < 6; i += 1) {
        const f = i / 6;
        const wobble = Math.sin(now * 0.012 + i * 1.9) * (3 + f * 6);
        this.drawFlameParticle(g, -this.coreRadius() * (0.7 + f * 2.7), wobble, this.coreRadius() * (0.7 - f * 0.08), 0.68 * (1 - f));
        if (i > 2) {
          g.fillStyle(0x6b5664, 0.28 * (1 - f));
          g.fillCircle(-this.coreRadius() * (1.8 + f * 2.8), wobble - 3, 2.5 - f);
        }
      }
      return;
    }
    if (this.kind === "rocket") {
      for (let i = 0; i < 5; i += 1) {
        const f = i / 5;
        const wobble = Math.sin(now * 0.004 + i * 1.7) * (1.5 + f * 3);
        g.fillStyle(0xabb1bc, 0.42 * (1 - f));
        g.fillCircle(-this.coreRadius() * (1 + f * 2.8), wobble, 3.4 - f * 0.42);
        if (i < 3) {
          g.fillStyle(0xff8c22, 0.6 * (1 - f));
          g.fillRect(-this.coreRadius() * (0.8 + f * 1.5), wobble - 1.5, 3, 3);
        }
      }
      return;
    }
    const r = this.coreRadius();
    const base = this.kind === "beam" ? 4.8 : this.kind === "pellet" ? 1.5 : this.kind === "smg" ? 2.2 : 3;
    const len = Math.min(Math.max(12, this.speed * 0.035), r * base) + this.pierce * 1.5;
    const segments = this.kind === "pellet" ? 2 : 4;
    for (let i = 0; i < segments; i += 1) {
      const f0 = i / segments;
      const f1 = (i + 0.72) / segments;
      const width = this.kind === "beam" ? 2.2 - f0 : this.kind === "pistol" ? 1.6 - f0 * 0.25 : 1.2;
      g.lineStyle(width + 1.5, shade(this.color, 0.3), 0.26 * (1 - f0));
      g.lineBetween(-r * 0.35 - len * f0, 0, -r * 0.35 - len * f1, 0);
      g.lineStyle(width, this.color, 0.62 * (1 - f0));
      g.lineBetween(-r * 0.35 - len * f0, 0, -r * 0.35 - len * f1, 0);
    }
  }

  private drawImpact(elapsed: number): void {
    this.coreGfx.setVisible(false);
    this.tipGfx.setVisible(false);
    this.glowGfx.setVisible(false);
    this.trailGfx.clear();
    this.impactGfx.setVisible(true);
    this.scorchGfx.setVisible(true);
    // Impact debris should stay screen-oriented even though the projectile
    // container rotates with its flight direction.
    this.impactGfx.setRotation(-this.container.rotation);
    this.scorchGfx.setRotation(-this.container.rotation);
    const timeline = TIMELINES[this.kind];
    const p = Math.min(1, elapsed / timeline.impactMs);
    const g = this.impactGfx;
    const r = this.coreRadius();
    g.clear();
    this.scorchGfx.clear();

    if (this.kind === "rocket") {
      const flash = Math.max(0, 1 - elapsed / 80);
      if (flash > 0) {
        g.fillStyle(0xffffff, flash);
        g.fillCircle(0, 0, 22 + flash * 20);
        g.fillStyle(0xffc34a, flash * 0.86);
        g.fillCircle(0, 0, 15 + flash * 16);
      }
      const ringP = Math.min(1, Math.max(0, (elapsed - 30) / 280));
      if (ringP > 0) {
        g.lineStyle(5 * (1 - ringP) + 1.5, 0xff8c22, 0.86 * (1 - ringP));
        g.strokeCircle(0, 0, 12 + ringP * 58);
        g.lineStyle(2, 0xffdf88, 0.6 * (1 - ringP));
        g.strokeCircle(0, 0, 8 + ringP * 44);
      }
      const debrisP = Math.min(1, Math.max(0, (elapsed - 70) / 430));
      if (debrisP > 0) {
        for (let i = 0; i < 10; i += 1) {
          const a = i * 0.63 + 0.2;
          const distance = 8 + debrisP * (24 + (i % 3) * 12);
          const size = Math.max(1, 3.4 - debrisP * 2.4);
          g.fillStyle(i % 3 === 0 ? 0xffe08a : 0xff7a32, (1 - debrisP) * 0.88);
          g.fillRect(Math.cos(a) * distance - size / 2, Math.sin(a) * distance - size / 2, size, size);
        }
      }
      const smokeP = Math.min(1, Math.max(0, (elapsed - 120) / 730));
      if (smokeP > 0) {
        for (let i = 0; i < 5; i += 1) {
          const a = i * 1.25;
          const x = Math.cos(a) * (4 + smokeP * 13);
          const y = -smokeP * (8 + i * 3) + Math.sin(a) * 5;
          g.fillStyle(0x4f5664, 0.34 * (1 - smokeP));
          g.fillCircle(x, y, 6 + smokeP * 6);
        }
      }
      const scorchAlpha = Math.max(0, 0.5 - p * 0.25);
      this.scorchGfx.fillStyle(0x1a1720, scorchAlpha);
      this.scorchGfx.fillEllipse(0, 8, 42 + p * 18, 16 + p * 8);
      return;
    }

    const flash = Math.max(0, 1 - elapsed / 70);
    if (flash > 0) {
      g.fillStyle(0xffffff, flash * 0.82);
      g.fillCircle(0, 0, r * (1.8 + flash));
    }
    if (this.kind === "flame") {
      const burn = Math.min(1, elapsed / 260);
      g.fillStyle(0x4c1c20, 0.48 * (1 - burn * 0.55));
      g.fillEllipse(0, 6, 16 + burn * 20, 8 + burn * 8);
      this.drawFlameParticle(g, -burn * 5, -burn * 2, 6 + burn * 4, 0.82 * (1 - burn * 0.4));
      g.fillStyle(0x5b5661, 0.32 * (1 - burn));
      g.fillCircle(7, -8 - burn * 9, 4 + burn * 2);
      return;
    }
    if (this.kind === "pellet") {
      for (let i = 0; i < 3; i += 1) {
        const a = -0.5 + i * 0.5;
        const d = 4 + elapsed * 0.06;
        g.fillStyle(0xfff2c2, 0.82 * (1 - p));
        g.fillRect(Math.cos(a) * d - 1, Math.sin(a) * d - 1, 3, 3);
      }
      g.fillStyle(0xa98b76, 0.55 * (1 - p));
      g.fillEllipse(0, 4, 10 + p * 10, 5 + p * 4);
      return;
    }
    const ringP = Math.min(1, elapsed / timeline.impactMs);
    g.lineStyle(2.5 * (1 - ringP) + 1, this.color, 0.74 * (1 - ringP));
    g.strokeCircle(0, 0, 4 + ringP * (this.kind === "beam" ? 13 : 8));
    g.fillStyle(this.kind === "beam" ? 0x9cfbff : this.color, 0.9 * (1 - ringP));
    for (let i = 0; i < (this.kind === "beam" ? 8 : 5); i += 1) {
      const a = i * (Math.PI * 2 / (this.kind === "beam" ? 8 : 5));
      const d = 5 + ringP * 10;
      g.fillRect(Math.cos(a) * d - 1.5, Math.sin(a) * d - 1.5, 3, 3);
    }
  }
}
