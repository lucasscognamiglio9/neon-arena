import Phaser from "phaser";
import { ARENA, ZONES, ARENA_CENTER } from "@neon/shared";

// Minimapa fijo a cámara (setScrollFactor(0)), abajo-derecha.
// No decide nada: refleja el estado autoritativo del server escalando coords
// de la arena al recuadro. Eficiente: el fondo de ZONAS se pre-renderiza UNA
// vez a un Graphics estático; por frame sólo se redibujan blips + anillo +
// viewport (un solo Graphics con un .clear()).

// Paleta neon coherente con el resto de la UI.
const COLOR = {
  self: 0x39ff14, // verde: jugador local
  other: 0x18e0ff, // cyan: otros jugadores humanos
  bot: 0xb066ff, // violeta: bots
  creep: 0xff2d6b, // rosa: creeps PvE
  ally: 0x44ffcc, // cyan-verdoso: aliados
  loot: 0xfff066, // amarillo: loot (rombo, pulsa)
  border: 0x18e0ff, // borde neon del recuadro
  panel: 0x05060a, // fondo de la arena
  ring: 0x39ff14, // anillo que se cierra (battle-royale)
  viewport: 0xffffff, // recuadro de lo que mira la cámara
};

// Geometría del recuadro. SIZE ya NO es constante: se calcula por viewport en
// layout() (mobile chico, desktop algo más grande) para no robar pantalla.
const PAD = 10; // margen al borde del viewport (chico, minimalista)
const RADIUS = 6; // redondeo de esquinas del marco

// Lado del minimapa según ancho de viewport. En mobile vertical ~96px;
// en desktop ancho hasta ~120px. Escala suave y acotada.
function minimapSize(viewportW: number): number {
  return Math.round(Phaser.Math.Clamp(viewportW * 0.13, 92, 120));
}

// Tamaños de blips (radio en px, salvo self que es un triángulo). Finos para
// dar info sin saturar el recuadro pequeño.
const BLIP = {
  self: 4, // "radio" del triángulo del jugador local
  player: 2,
  creep: 1.6,
  ally: 2,
  loot: 2.2, // semi-lado del rombo
};

export class Minimap {
  private scene: Phaser.Scene;

  // Capa raíz: todo cuelga acá y se fija a cámara una sola vez.
  private root: Phaser.GameObjects.Container;

  // Marco (fondo + borde + zonas concéntricas): estático, se redibuja sólo en
  // layout() (constructor y resize). Las zonas no cambian nunca.
  private bg: Phaser.GameObjects.Graphics;

  // Capa dinámica: blips + anillo que se cierra + recuadro de viewport.
  // Un único Graphics con .clear() por frame.
  private fg: Phaser.GameObjects.Graphics;

  // Esquina superior-izquierda del recuadro en coords de viewport.
  private originX = 0;
  private originY = 0;

  // Lado actual del recuadro (recalculado en layout según viewport).
  private size = 96;

  // Escala arena→minimapa. La arena es cuadrada, así que x e y comparten factor
  // y los radios (zonas, anillo) se escalan con el mismo número. Se recalculan
  // en layout() porque size depende del viewport.
  private scaleX = 96 / ARENA.width;
  private scaleY = 96 / ARENA.height;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.root = scene.add.container(0, 0);
    this.root.setScrollFactor(0);
    this.root.setDepth(1000); // por encima de la arena, junto al HUD

    this.bg = scene.add.graphics();
    this.bg.setScrollFactor(0);
    this.root.add(this.bg);

    this.fg = scene.add.graphics();
    this.fg.setScrollFactor(0);
    this.root.add(this.fg);

    // Reposicionar al cambiar el tamaño del canvas (rotar mobile, resize desktop).
    scene.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
    });

    this.layout();
  }

  // Calcula la posición del recuadro y pre-renderiza el fondo estático (marco +
  // zonas concéntricas). Independiente del estado de juego.
  private layout(): void {
    const w = this.scene.scale.width;
    const h = this.scene.scale.height;

    // Recalcular lado y escalas según viewport (mobile más chico).
    this.size = minimapSize(w);
    this.scaleX = this.size / ARENA.width;
    this.scaleY = this.size / ARENA.height;

    this.originX = w - PAD - this.size;
    this.originY = h - PAD - this.size;

    const g = this.bg;
    g.clear();

    // Fondo del recuadro: más translúcido para no robar la acción.
    g.fillStyle(COLOR.panel, 0.4);
    g.fillRoundedRect(this.originX, this.originY, this.size, this.size, RADIUS);

    // Zonas: anillos concéntricos de fuera hacia dentro, para que el más interno
    // (núcleo, caliente) quede encima. Colores tenues = sólo dan contexto.
    // Alpha bajo: el marco chico no debe verse como un bloque sólido.
    const cx = this.originX + ARENA_CENTER.x * this.scaleX;
    const cy = this.originY + ARENA_CENTER.y * this.scaleY;
    for (let i = ZONES.length - 1; i >= 0; i--) {
      const z = ZONES[i];
      const r = z.outerR * this.scaleX;
      g.fillStyle(z.color, 0.5);
      g.fillCircle(cx, cy, r);
      // Acento de grilla muy tenue en el borde de cada anillo.
      g.lineStyle(1, z.gridColor, 0.18);
      g.strokeCircle(cx, cy, r);
    }

    // Borde neon del recuadro, sutil (línea fina y semitransparente), encima de
    // las zonas. No usamos clipping real: barato y la arena cuadrada hace que
    // los radios excedan poco las esquinas.
    g.lineStyle(1, COLOR.border, 0.5);
    g.strokeRoundedRect(this.originX, this.originY, this.size, this.size, RADIUS);
  }

  // Refleja el estado actual. Los MapSchema pueden faltar; se lee defensivo.
  update(state: any, selfId: string): void {
    const g = this.fg;
    g.clear();

    // Pulso del loot: misma fase para todos, barato (no crea objetos).
    const pulse = 0.55 + 0.45 * Math.sin(this.scene.time.now / 220);

    // Aliados (cyan-verdoso).
    state?.allies?.forEach?.((a: any) => {
      this.circle(g, a, COLOR.ally, BLIP.ally, 0.85);
    });

    // Creeps (rosa PvE).
    state?.creeps?.forEach?.((c: any) => {
      if (c?.alive === false) return;
      this.circle(g, c, COLOR.creep, BLIP.creep, 0.85);
    });

    // Loot (rombo amarillo pulsante = recompensa, destaca de los puntos).
    state?.loot?.forEach?.((l: any) => {
      this.diamond(g, l, COLOR.loot, BLIP.loot, pulse);
    });

    // Jugadores: self al final para que quede encima; bots violeta, otros cyan.
    let self: any;
    state?.players?.forEach?.((p: any, id: string) => {
      if (p?.alive === false) return;
      if (id === selfId) {
        self = p;
        return;
      }
      const color = p?.isBot ? COLOR.bot : COLOR.other;
      this.circle(g, p, color, BLIP.player, 0.9);
    });

    // Anillo que se cierra (battle-royale): círculo neon. Debajo de los blips
    // de jugadores para no taparlos, encima de loot/creeps.
    this.closingRing(g, state);

    // Recuadro de viewport: qué porción de la arena mira la cámara.
    this.viewportRect(g);

    // Self encima de todo: triángulo verde apuntando "arriba".
    if (self) this.selfTriangle(g, self);
  }

  // Mapea un punto de arena (x,y) a coords de viewport del minimapa, recortado
  // al recuadro. Devuelve null si las coords no son finitas.
  private project(e: any): { px: number; py: number } | null {
    const ex = Number(e?.x);
    const ey = Number(e?.y);
    if (!Number.isFinite(ex) || !Number.isFinite(ey)) return null;
    const px = this.originX + Phaser.Math.Clamp(ex / ARENA.width, 0, 1) * this.size;
    const py = this.originY + Phaser.Math.Clamp(ey / ARENA.height, 0, 1) * this.size;
    return { px, py };
  }

  // Blip circular (jugadores, bots, creeps, aliados).
  private circle(
    g: Phaser.GameObjects.Graphics,
    e: any,
    color: number,
    radius: number,
    alpha: number
  ): void {
    const p = this.project(e);
    if (!p) return;
    g.fillStyle(color, alpha);
    g.fillCircle(p.px, p.py, radius);
  }

  // Blip rómbico (loot): cuadrado rotado 45°, leíble como "recompensa".
  private diamond(
    g: Phaser.GameObjects.Graphics,
    e: any,
    color: number,
    half: number,
    alpha: number
  ): void {
    const p = this.project(e);
    if (!p) return;
    g.fillStyle(color, alpha);
    g.fillPoints(
      [
        new Phaser.Geom.Point(p.px, p.py - half),
        new Phaser.Geom.Point(p.px + half, p.py),
        new Phaser.Geom.Point(p.px, p.py + half),
        new Phaser.Geom.Point(p.px - half, p.py),
      ],
      true
    );
  }

  // Jugador local: triángulo verde apuntando hacia arriba, más grande que un
  // punto para encontrarse de un vistazo.
  private selfTriangle(g: Phaser.GameObjects.Graphics, e: any): void {
    const p = this.project(e);
    if (!p) return;
    const r = BLIP.self;
    g.fillStyle(COLOR.self, 1);
    g.fillTriangle(
      p.px,
      p.py - r, // vértice superior
      p.px - r * 0.85,
      p.py + r * 0.7, // base izq
      p.px + r * 0.85,
      p.py + r * 0.7 // base der
    );
  }

  // Anillo que se cierra: state.zoneRadius (radio en px de arena) centrado en la
  // arena, escalado al minimapa. Sólo si es un valor positivo razonable.
  private closingRing(g: Phaser.GameObjects.Graphics, state: any): void {
    const zr = Number(state?.zoneRadius);
    if (!Number.isFinite(zr) || zr <= 0) return;
    const cx = this.originX + ARENA_CENTER.x * this.scaleX;
    const cy = this.originY + ARENA_CENTER.y * this.scaleY;
    const r = zr * this.scaleX;
    g.lineStyle(1, COLOR.ring, 0.75);
    g.strokeCircle(cx, cy, r);
  }

  // Recuadro de la cámara principal mapeado al minimapa: muestra qué porción de
  // la arena estás viendo. Recortado al recuadro.
  private viewportRect(g: Phaser.GameObjects.Graphics): void {
    const view = this.scene.cameras.main?.worldView;
    if (!view) return;

    const s = this.size;
    const x0 = this.originX + Phaser.Math.Clamp(view.x / ARENA.width, 0, 1) * s;
    const y0 = this.originY + Phaser.Math.Clamp(view.y / ARENA.height, 0, 1) * s;
    const x1 =
      this.originX + Phaser.Math.Clamp(view.right / ARENA.width, 0, 1) * s;
    const y1 =
      this.originY + Phaser.Math.Clamp(view.bottom / ARENA.height, 0, 1) * s;

    const w = x1 - x0;
    const h = y1 - y0;
    if (w <= 0 || h <= 0) return;

    g.lineStyle(1, COLOR.viewport, 0.45);
    g.strokeRect(x0, y0, w, h);
  }

  // Libera listeners y objetos (la Scene también limpia al hacer shutdown).
  destroy(): void {
    this.scene.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.root.destroy(true);
  }
}
