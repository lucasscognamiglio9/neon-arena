import type { InputMessage } from "@neon/shared";
import { normalizeAim } from "./aim";

// Detección de dispositivo táctil. Usamos coarse pointer (dedo) + presencia de
// touch events como heurística; cubre móviles y tablets sin falsear en desktop
// con pantalla táctil + mouse (ahí preferimos teclado/mouse igual).
export function isTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const hasTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
  return coarse && hasTouch;
}

// Estado interno de un joystick virtual: el dedo que lo controla y dónde está
// ahora (current). El vector (current - home) acotado al radio da el eje. El
// "home" (centro de reposo) es FIJO por rol, anclado a una esquina inferior; no
// nace donde tocás. Así el pulgar siempre sabe dónde están los controles.
interface Stick {
  pointerId: number; // identificador del toque que controla este stick
  curX: number;
  curY: number;
}

// Posición de reposo (home) de cada base, recalculada en resize/rotación.
interface Home {
  x: number;
  y: number;
}

// Radio máximo del joystick en píxeles de pantalla: más allá, el eje satura a 1.
// Cómodo para pulgar sin ser gigante; las bases viven chicas en las esquinas.
const STICK_RADIUS = 52;
// Radio del nudo (el disco que sigue al pulgar). Generoso para el pulgar.
const KNOB_RADIUS = 21;
// Zona muerta para evitar deriva por micro-movimientos del pulgar.
const DEAD_ZONE = 6;
// Margen desde el borde de pantalla hasta el centro de cada base.
const MARGIN = STICK_RADIUS + 24;

// Color RGB por canal para poder modular alpha sin que el shadowBlur "lave" el
// tono (el truco para que el amarillo no se vea mostaza: usar el color a alpha
// alto sobre un relleno oscuro propio, en vez de un trazo translúcido sobre el
// fondo). Cada stick trae su tripleta. mover=verde neon, apuntar=amarillo neon.
//
// `restBoost` corrige una asimetría PERCEPTUAL, no un bug: a igual alpha, el
// verde puro (#39ff14) se lee vibrante en reposo porque el verde es el canal más
// luminoso; el amarillo, en cambio, se dessatura hacia mostaza si baja de alpha
// sobre el disco oscuro + el tinte rojo de las zonas. Por eso el amarillo lleva
// un boost (>1) en los alphas de reposo para sostener su croma; el verde queda
// en 1 (ya es la referencia de vivacidad). Activo no necesita boost: a alpha
// alto ambos colores saturan parejo.
interface NeonRGB {
  r: number;
  g: number;
  b: number;
  hex: string; // el mismo color en hex, para shadowColor
  restBoost: number; // multiplicador de alpha SOLO en reposo (1 = sin cambio)
}
const MOVE_COLOR: NeonRGB = { r: 0x39, g: 0xff, b: 0x14, hex: "#39ff14", restBoost: 1 }; // verde neon
// #fff200: amarillo neon con canal AZUL en 0 → croma máxima, sin la pizca de
// azul (0x66) del #fff066 viejo que lo apagaba a mostaza. Más boost en reposo
// para que el nudo/aro lean tan brillantes como el verde sobre #05060a y rojo.
const AIM_COLOR: NeonRGB = { r: 0xff, g: 0xf2, b: 0x00, hex: "#fff200", restBoost: 1.5 }; // amarillo neon

// Twin-stick virtual para mobile. Mismo contrato que Controls: read(self).
// Mitad izquierda de la pantalla = stick de movimiento; mitad derecha = stick
// de apuntado (mientras se toca, firing=true). Las BASES son fijas y siempre
// visibles (ancladas en las esquinas inferiores), pero aceptan toque en toda su
// mitad: el nudo salta a donde pongas el pulgar. Multitouch: un dedo por mitad.
export class TouchControls {
  // Sticks activos por rol. null = esa mitad no está siendo tocada.
  private moveStick: Stick | null = null;
  private aimStick: Stick | null = null;

  // Centros de reposo fijos (recalculados en resize). Izquierda = mover,
  // derecha = apuntar. Se inicializan en el primer layout().
  private moveHome: Home = { x: 0, y: 0 };
  private aimHome: Home = { x: 0, y: 0 };

  // Overlay DOM con canvas para dibujar los joysticks encima del juego.
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  // Guardamos los handlers para poder removerlos en destroy().
  private onStart = (e: TouchEvent) => this.handleStart(e);
  private onMove = (e: TouchEvent) => this.handleMove(e);
  private onEnd = (e: TouchEvent) => this.handleEnd(e);
  private onResize = () => this.resize();

  // Media query del DPR actual, para re-evaluar nitidez cuando cambia.
  private dprQuery: MediaQueryList | null = null;
  private onDprChange = () => {
    this.resize();
    this.watchDpr(); // re-armar: el query es para un DPR puntual
  };
  private gameplayActive = true;

  constructor() {
    this.canvas = document.createElement("canvas");
    // El canvas cubre toda la ventana, no captura clics (pointer-events:none):
    // los toques los lee el listener global, no el canvas en sí.
    Object.assign(this.canvas.style, {
      position: "fixed",
      inset: "0",
      width: "100%",
      height: "100%",
      pointerEvents: "none",
      zIndex: "10",
      touchAction: "none",
      // Refuerzo por si el host hereda estilos: sin selección ni callout sobre el overlay.
      userSelect: "none",
      webkitUserSelect: "none",
      webkitTouchCallout: "none",
    } as Partial<CSSStyleDeclaration>);
    const host = document.getElementById("app") ?? document.body;
    host.appendChild(this.canvas);

    this.ctx = this.canvas.getContext("2d")!;
    this.resize();
    // El devicePixelRatio puede no estar listo en el primer frame (timing de
    // arranque de la escena): re-dimensionamos en el próximo frame para que el
    // neon salga nítido en pantallas retina desde el inicio.
    requestAnimationFrame(() => this.resize());
    window.addEventListener("resize", this.onResize);
    // Cambios de DPR (rotación, zoom del SO, mover entre pantallas) no siempre
    // disparan "resize": los escuchamos vía media query para mantener nitidez.
    this.watchDpr();

    // Escuchamos los toques sobre el host (el #app cubre la pantalla de juego).
    // passive:false para poder cancelar el scroll/zoom del navegador.
    host.addEventListener("touchstart", this.onStart, { passive: false });
    host.addEventListener("touchmove", this.onMove, { passive: false });
    host.addEventListener("touchend", this.onEnd, { passive: false });
    host.addEventListener("touchcancel", this.onEnd, { passive: false });
  }

  // Recalcula los centros de reposo fijos según el tamaño actual de pantalla.
  // Ambas bases pegadas al borde inferior; mover abajo-izquierda, apuntar
  // abajo-derecha. Se llama en cada resize/rotación.
  private layout(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.moveHome = { x: MARGIN, y: h - MARGIN };
    this.aimHome = { x: w - MARGIN, y: h - MARGIN };
  }

  // Ajusta el canvas al tamaño real de pantalla teniendo en cuenta el DPR
  // para que el neon se vea nítido en pantallas retina.
  private resize(): void {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = window.innerWidth * dpr;
    this.canvas.height = window.innerHeight * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.layout(); // recolocar los homes fijos tras el cambio de tamaño
    this.draw(); // re-pintar (siempre dibuja las bases en reposo)
  }

  // Arma un listener sobre el DPR actual: cuando deja de matchear (cambió el
  // DPR por rotación/zoom/cambio de pantalla) re-dimensionamos y re-armamos.
  private watchDpr(): void {
    if (this.dprQuery) {
      this.dprQuery.removeEventListener?.("change", this.onDprChange);
    }
    const dpr = window.devicePixelRatio || 1;
    this.dprQuery = window.matchMedia?.(`(resolution: ${dpr}dppx)`) ?? null;
    this.dprQuery?.addEventListener?.("change", this.onDprChange);
  }

  // Cada dedo nuevo toma la mitad donde tocó (si está libre). El nudo arranca
  // en el punto tocado; el eje se mide contra el home FIJO de esa base.
  private handleStart(e: TouchEvent): void {
    e.preventDefault();
    const mid = window.innerWidth / 2;
    for (const t of Array.from(e.changedTouches)) {
      const left = t.clientX < mid;
      if (left && !this.moveStick) {
        this.moveStick = this.makeStick(t);
      } else if (!left && !this.aimStick) {
        this.aimStick = this.makeStick(t);
      }
    }
    this.draw();
  }

  private makeStick(t: Touch): Stick {
    return {
      pointerId: t.identifier,
      curX: t.clientX,
      curY: t.clientY,
    };
  }

  // Actualiza la posición actual del dedo que controla cada stick.
  private handleMove(e: TouchEvent): void {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (this.moveStick?.pointerId === t.identifier) {
        this.moveStick.curX = t.clientX;
        this.moveStick.curY = t.clientY;
      } else if (this.aimStick?.pointerId === t.identifier) {
        this.aimStick.curX = t.clientX;
        this.aimStick.curY = t.clientY;
      }
    }
    this.draw();
  }

  // Al levantar el dedo, su stick vuelve a reposo (la base sigue visible).
  private handleEnd(e: TouchEvent): void {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (this.moveStick?.pointerId === t.identifier) this.moveStick = null;
      if (this.aimStick?.pointerId === t.identifier) this.aimStick = null;
    }
    this.draw();
  }

  // Vector acotado del stick respecto a su home fijo: -1..1 en cada eje.
  // Devuelve magnitud por si el llamador quiere distinguir "tocado pero quieto"
  // de "empujado a fondo".
  private axis(s: Stick, home: Home): { x: number; y: number; mag: number } {
    const dx = s.curX - home.x;
    const dy = s.curY - home.y;
    const dist = Math.hypot(dx, dy);
    if (dist < DEAD_ZONE) return { x: 0, y: 0, mag: 0 };
    const clamped = Math.min(dist, STICK_RADIUS);
    const nx = dx / dist;
    const ny = dy / dist;
    const mag = clamped / STICK_RADIUS;
    return { x: nx * mag, y: ny * mag, mag };
  }

  // self no se usa (el apuntado táctil es relativo al stick, no al mundo) pero
  // se mantiene el parámetro para compartir contrato exacto con Controls.
  setGameplayActive(active: boolean): void {
    this.gameplayActive = active;
    if (!active) {
      this.moveStick = null;
      this.aimStick = null;
      this.draw();
    }
  }

  // Upgrade cards are DOM-only on touch as well; the right stick remains the
  // sole source of aim, so there is no pointer target to freeze here.
  setAimFrozen(_frozen: boolean): void {
    // Intentionally a no-op: touching an upgrade card cannot divert the stick.
  }

  read(_self: { x: number; y: number }): InputMessage {
    if (
      !this.gameplayActive ||
      document.visibilityState === "hidden" ||
      !document.hasFocus()
    ) {
      return { moveX: 0, moveY: 0, aimX: 1, aimY: 0, firing: false };
    }

    let moveX = 0;
    let moveY = 0;
    if (this.moveStick) {
      const m = this.axis(this.moveStick, this.moveHome);
      moveX = m.x;
      moveY = m.y;
    }

    // Apuntado: dirección normalizada del stick derecho. Si no hay toque o está
    // en zona muerta, conservamos un eje neutro hacia la derecha y no disparamos.
    let aimX = 1;
    let aimY = 0;
    let firing = false;
    if (this.aimStick) {
      firing = true; // tocar el stick derecho = disparar
      const a = this.axis(this.aimStick, this.aimHome);
      if (a.mag > 0) {
        const aim = normalizeAim(a.x, a.y);
        aimX = aim.x;
        aimY = aim.y;
      }
    }

    return { moveX, moveY, aimX, aimY, firing };
  }

  // Dibuja ambas bases SIEMPRE (legibles en reposo, encendidas al tocar). Verde
  // para mover, amarillo para apuntar; estética neon coherente con el juego.
  private draw(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    this.drawStick(this.moveHome, this.moveStick, MOVE_COLOR); // self / mover
    this.drawStick(this.aimHome, this.aimStick, AIM_COLOR); // proyectil / apuntar
  }

  // Compone un rgba a partir de la tripleta del color y un alpha. Sin objetos
  // intermedios por frame: arma la string directo. Mantener el color a alpha
  // alto (en vez de un hex translúcido) es lo que evita el look "mostaza".
  // Acota el alpha a 0..1 porque el restBoost puede empujarlo por encima de 1.
  private rgba(c: NeonRGB, a: number): string {
    const cl = a > 1 ? 1 : a < 0 ? 0 : a;
    return `rgba(${c.r},${c.g},${c.b},${cl})`;
  }

  // Dibuja una base anclada en `home`. Si `s` es null, está en reposo: aro
  // legible + nudo discreto centrado, sobre un disco oscuro que garantiza
  // contraste incluso sobre zonas tintadas (el rojo del núcleo). Si hay toque,
  // todo se enciende y el nudo salta a la posición del dedo (acotado al radio).
  private drawStick(home: Home, s: Stick | null, c: NeonRGB): void {
    const ctx = this.ctx;
    const active = s !== null;

    // Posición del nudo: en reposo, centrado en el home; activo, hacia el dedo
    // acotado al radio para que nunca salga del aro base.
    let knobX = home.x;
    let knobY = home.y;
    if (s) {
      const dx = s.curX - home.x;
      const dy = s.curY - home.y;
      const dist = Math.hypot(dx, dy) || 1;
      const clamped = Math.min(dist, STICK_RADIUS);
      knobX = home.x + (dx / dist) * clamped;
      knobY = home.y + (dy / dist) * clamped;
    }

    ctx.save();

    // 1) Disco de fondo oscuro: ancla de contraste. Le da al neon una base
    // negra propia, así el color no se mezcla con el fondo ni con el tinte rojo
    // de las zonas y el amarillo nunca se vuelve mostaza. Subimos la opacidad de
    // reposo (antes 0.26, muy translúcido → el rojo se filtraba y amostazaba el
    // amarillo): ahora el disco casi tapa lo de atrás incluso quieto.
    ctx.globalAlpha = active ? 0.6 : 0.5;
    ctx.fillStyle = "#05060a";
    ctx.beginPath();
    ctx.arc(home.x, home.y, STICK_RADIUS + 3, 0, Math.PI * 2);
    ctx.fill();
    // Vuelta a opacidad plena: los trazos/relleno neon de abajo modulan su
    // propio alpha vía rgba(), no vía globalAlpha (que es solo para el disco).
    ctx.globalAlpha = 1;

    // restBoost: solo levanta los alphas de REPOSO (activo ya satura parejo).
    const boost = active ? 1 : c.restBoost;

    // 2) Aro base. Color a alpha alto (no trazo translúcido) + glow ADD-like.
    // En reposo ya se lee claro; al tocar, brilla fuerte y engrosa. El amarillo
    // sube por restBoost para no quedar más apagado que el verde en reposo.
    ctx.shadowColor = c.hex;
    ctx.shadowBlur = active ? 18 : 9;
    ctx.lineWidth = active ? 3 : 2;
    ctx.strokeStyle = this.rgba(c, (active ? 1 : 0.55) * boost);
    ctx.beginPath();
    ctx.arc(home.x, home.y, STICK_RADIUS, 0, Math.PI * 2);
    ctx.stroke();

    // 3) Halo interior tenue (anillo a medio radio): da volumen y refuerza la
    // lectura de "esto es un joystick" sin sumar peso visual. Sin glow extra.
    ctx.shadowBlur = active ? 8 : 0;
    ctx.lineWidth = 1;
    ctx.strokeStyle = this.rgba(c, (active ? 0.35 : 0.18) * boost);
    ctx.beginPath();
    ctx.arc(home.x, home.y, STICK_RADIUS * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    // 4) Nudo (pulgar): núcleo brillante con borde para que se despegue del aro.
    // En reposo, discreto pero visible (sabés dónde poner el pulgar); al tocar,
    // sólido y con glow claro. El nudo en reposo era lo que más se veía mostaza
    // en el amarillo: el restBoost lo sube a ~0.6 para que lea neon, no marrón.
    ctx.shadowColor = c.hex;
    ctx.shadowBlur = active ? 20 : 8;
    ctx.fillStyle = this.rgba(c, (active ? 0.95 : 0.4) * boost);
    ctx.beginPath();
    ctx.arc(knobX, knobY, KNOB_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    // Aro fino alrededor del nudo: contorno neon limpio sobre el relleno.
    ctx.shadowBlur = 0;
    ctx.lineWidth = active ? 2 : 1.5;
    ctx.strokeStyle = this.rgba(c, (active ? 1 : 0.6) * boost);
    ctx.beginPath();
    ctx.arc(knobX, knobY, KNOB_RADIUS, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  // Limpia listeners y DOM. Llamar al cerrar la escena.
  destroy(): void {
    const host = document.getElementById("app") ?? document.body;
    host.removeEventListener("touchstart", this.onStart);
    host.removeEventListener("touchmove", this.onMove);
    host.removeEventListener("touchend", this.onEnd);
    host.removeEventListener("touchcancel", this.onEnd);
    window.removeEventListener("resize", this.onResize);
    this.dprQuery?.removeEventListener?.("change", this.onDprChange);
    this.canvas.remove();
  }
}
