import Phaser from "phaser";

// Game feel ("juice") para Neon Arena: explosiones, daño flotante, screen shake,
// flashes y estelas. Todo dibujado por código con blend ADD para el glow neon
// característico (sin sprites ni assets externos).
//
// Estrategia de eficiencia:
// - La textura base de las partículas se genera una sola vez (genTexture).
// - Se reutilizan emitters persistentes (estela y muzzle) en vez de crear uno
//   por evento. Solo la explosión crea un emitter efímero que se autodestruye.
// - Los GameObjects.Text de daño se destruyen al terminar su tween.

const PARTICLE_TEX = "juice-dot"; // textura compartida: punto blanco radial

export class Juice {
  private scene: Phaser.Scene;
  // Emitters persistentes reutilizados entre llamadas (no se recrean por evento).
  private trailEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private muzzleEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.ensureTexture();

    // Estela: partículas chicas que se emiten on-demand (emitting:false → solo
    // disparamos con emitParticleAt). Un único emitter sirve para todas las balas.
    this.trailEmitter = scene.add.particles(0, 0, PARTICLE_TEX, {
      lifespan: 260,
      speed: 0,
      scale: { start: 0.5, end: 0 },
      alpha: { start: 0.7, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });

    // Muzzle flash: destello cónico breve en la boca del cañón.
    this.muzzleEmitter = scene.add.particles(0, 0, PARTICLE_TEX, {
      lifespan: 120,
      speed: { min: 120, max: 320 },
      scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
  }

  /** Genera una textura circular suave (radial) reutilizable por los emitters. */
  private ensureTexture(): void {
    if (this.scene.textures.exists(PARTICLE_TEX)) return;
    const size = 16;
    const g = this.scene.make.graphics({ x: 0, y: 0 }, false);
    // Varios círculos concéntricos con alpha decreciente → falso degradé radial.
    for (let r = size / 2; r > 0; r--) {
      const t = r / (size / 2); // 1 en el borde, 0 en el centro
      g.fillStyle(0xffffff, 1 - t);
      g.fillCircle(size / 2, size / 2, r);
    }
    g.generateTexture(PARTICLE_TEX, size, size);
    g.destroy();
  }

  /** Estallido neon de partículas al morir/explotar algo en (x,y). */
  explosion(x: number, y: number, color: number): void {
    // Emitter efímero: explota una ráfaga y se autodestruye al vaciarse.
    const burst = this.scene.add.particles(x, y, PARTICLE_TEX, {
      lifespan: { min: 300, max: 600 },
      speed: { min: 80, max: 260 },
      scale: { start: 1.1, end: 0 },
      alpha: { start: 1, end: 0 },
      tint: color,
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    burst.explode(18);

    // Pequeño anillo de choque que florece y se desvanece (refuerza el "pop").
    const ring = this.scene.add
      .circle(x, y, 6)
      .setStrokeStyle(2, color, 1)
      .setFillStyle()
      .setDepth(-380)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: ring,
      scale: { from: 0.6, to: 3.4 },
      alpha: { from: 0.9, to: 0 },
      duration: 360,
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });

    // Limpieza: cuando no quedan partículas vivas, destruimos el emitter.
    this.scene.time.delayedCall(650, () => burst.destroy());
  }

  /**
   * Animación de "romper el suelo" en (x,y): destello blanco inicial + doble
   * shockwave anular expansivo + grietas radiales neon que se DIBUJAN hacia
   * afuera y quedan un instante + escombros que saltan. Todo efímero (~750ms,
   * autodestrucción). Pensado para muertes pesadas (elite) e impactos grandes.
   *
   * Va a depth bajo (-400) para leerse COMO suelo: queda por encima del fondo
   * de zonas (-500) pero por debajo de las entidades (sin depth, ~0).
   */
  floorBreak(x: number, y: number, color = 0xff8a3d): void {
    const DEPTH = -400;

    // 0) Flash de impacto: disco blanco brillante que aparece y colapsa rápido.
    //    Da el "golpe" inicial que vende que algo REVENTÓ el suelo acá.
    const flash = this.scene.add
      .circle(x, y, 26, 0xffffff, 1)
      .setDepth(DEPTH + 2)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: flash,
      scale: { from: 1.1, to: 0.2 },
      alpha: { from: 0.95, to: 0 },
      duration: 220,
      ease: "Cubic.easeOut",
      onComplete: () => flash.destroy(),
    });

    // 1) Doble shockwave: dos anillos gruesos desfasados que se expanden y
    //    adelgazan en alpha. Dos ondas leen mucho más como "explosión de suelo".
    for (let i = 0; i < 2; i++) {
      const wave = this.scene.add
        .circle(x, y, 8)
        .setStrokeStyle(i === 0 ? 7 : 4, color, 1)
        .setFillStyle()
        .setDepth(DEPTH + 1)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: wave,
        scale: { from: 0.5, to: i === 0 ? 9 : 6.5 },
        alpha: { from: 1, to: 0 },
        duration: i === 0 ? 600 : 480,
        delay: i === 0 ? 0 : 90,
        ease: "Quint.easeOut",
        onComplete: () => wave.destroy(),
      });
    }

    // 2) Grietas radiales: un Graphics que se ESCALA desde el centro hacia
    //    afuera (las grietas parecen abrirse desde el impacto). Trazo doble
    //    (halo grueso + filo blanco) para que se lean nítidas en el piso.
    const cracks = this.scene.add
      .graphics()
      .setDepth(DEPTH)
      .setBlendMode(Phaser.BlendModes.ADD);
    cracks.setPosition(x, y);
    const arms = 7 + Math.floor(Math.random() * 3); // 7-9 grietas
    type Pt = { x: number; y: number };
    const paths: Pt[][] = [];
    for (let i = 0; i < arms; i++) {
      const baseAng = (i / arms) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const len = 50 + Math.random() * 55;
      const segs = 3;
      const pts: Pt[] = [{ x: 0, y: 0 }];
      const perp = baseAng + Math.PI / 2;
      for (let s = 1; s <= segs; s++) {
        const d = (len * s) / segs;
        const wobble = (Math.random() - 0.5) * 16;
        pts.push({
          x: Math.cos(baseAng) * d + Math.cos(perp) * wobble,
          y: Math.sin(baseAng) * d + Math.sin(perp) * wobble,
        });
      }
      paths.push(pts);
    }
    const drawCracks = (pts2: Pt[][], w: number, c: number, a: number) => {
      cracks.lineStyle(w, c, a);
      for (const pts of pts2) {
        cracks.beginPath();
        cracks.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) cracks.lineTo(pts[k].x, pts[k].y);
        cracks.strokePath();
      }
    };
    // Halo de color grueso debajo, filo blanco-cálido encima.
    drawCracks(paths, 5, color, 0.55);
    drawCracks(paths, 2, 0xffffff, 0.9);
    cracks.setScale(0.2);
    // Fase A: las grietas se abren rápido a tamaño completo.
    this.scene.tweens.add({
      targets: cracks,
      scale: { from: 0.2, to: 1.05 },
      duration: 240,
      ease: "Cubic.easeOut",
    });
    // Fase B: quedan visibles un instante y se desvanecen.
    this.scene.tweens.add({
      targets: cracks,
      alpha: { from: 1, to: 0 },
      duration: 520,
      delay: 230,
      ease: "Quad.easeIn",
      onComplete: () => cracks.destroy(),
    });

    // 3) Escombros: partículas que saltan hacia afuera y caen en alpha. Más
    //    cantidad y rango para que se sienta material expulsado.
    const dust = this.scene.add.particles(x, y, PARTICLE_TEX, {
      lifespan: { min: 360, max: 720 },
      speed: { min: 80, max: 280 },
      scale: { start: 1, end: 0 },
      alpha: { start: 0.95, end: 0 },
      tint: color,
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    dust.setDepth(DEPTH + 1);
    dust.explode(22);
    this.scene.time.delayedCall(780, () => dust.destroy());
  }

  /** Número de daño flotante que sube y se desvanece. */
  damageNumber(x: number, y: number, amount: number, color = 0xfff066): void {
    const hex = "#" + color.toString(16).padStart(6, "0");
    const label = this.scene.add
      .text(x, y, String(Math.round(amount)), {
        fontFamily: "monospace",
        fontSize: "18px",
        color: hex,
        fontStyle: "bold",
      })
      .setOrigin(0.5)
      .setBlendMode(Phaser.BlendModes.ADD);

    this.scene.tweens.add({
      targets: label,
      y: y - 36,
      alpha: { from: 1, to: 0 },
      scale: { from: 1.2, to: 0.9 },
      duration: 650,
      ease: "Quad.easeOut",
      onComplete: () => label.destroy(),
    });
  }

  /** Screen shake suave vía la cámara principal. */
  shake(intensity = 0.006): void {
    this.scene.cameras.main.shake(120, intensity);
  }

  /** Parpadeo breve de un objetivo (tinta blanca + escala) al recibir un golpe. */
  hitFlash(target: Phaser.GameObjects.Arc): void {
    if (!target.active) return;
    const baseFill = target.fillColor;
    target.setFillStyle(0xffffff, 1);
    this.scene.tweens.add({
      targets: target,
      scale: { from: 1.25, to: 1 },
      duration: 110,
      ease: "Quad.easeOut",
      onComplete: () => {
        if (target.active) target.setFillStyle(baseFill, 1);
      },
    });
  }

  /** Destello de disparo en (x,y) orientado según la dirección (dirX,dirY). */
  muzzle(x: number, y: number, dirX: number, dirY: number): void {
    const ang = Phaser.Math.RadToDeg(Math.atan2(dirY, dirX));
    // Cono estrecho alrededor de la dirección de disparo.
    this.muzzleEmitter.setParticleTint(0xfff066);
    this.muzzleEmitter.setEmitterAngle({ min: ang - 18, max: ang + 18 });
    this.muzzleEmitter.emitParticleAt(x, y, 6);
  }

  /** Partícula chica de estela detrás de un proyectil en (x,y). */
  trail(x: number, y: number, color: number): void {
    this.trailEmitter.setParticleTint(color);
    this.trailEmitter.emitParticleAt(x, y, 1);
  }
}
