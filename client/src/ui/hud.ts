import Phaser from "phaser";
import { ARENA, ARENA_CENTER, getWeapon } from "@neon/shared";
import { UI_COLORS, UI_FONT } from "./tokens";

// HUD overlay de la arena: dibujado por código, fijo a cámara (setScrollFactor(0)).
// No decide nada; sólo refleja el estado autoritativo que llega del server.
// Lee state.players (MapSchema) de forma defensiva: si selfId falta, no crashea.

// Paleta neon coherente con ArenaScene.
const COLOR = {
  self: parseColor(UI_COLORS.green), // HP del jugador local
  shield: parseColor(UI_COLORS.cyan), // escudo
  xp: parseColor(UI_COLORS.amber), // progreso de XP
  bot: parseColor(UI_COLORS.violet), // acentos secundarios
  creep: parseColor(UI_COLORS.red), // HP bajo / alertas
  loot: parseColor(UI_COLORS.amber), // amarillo: kills / loot
  text: parseColor(UI_COLORS.ink), // texto principal legible sobre fondo oscuro
  muted: parseColor(UI_COLORS.muted),
  panel: parseColor(UI_COLORS.bg), // fondo de barras (mismo que la arena)
};

// Geometría de las barras. Compactas y finas para no competir con los joysticks
// de abajo. Se escala un poco en pantallas chicas.
const BAR = {
  width: 150, // antes 260: barras cortas, mobile-friendly
  height: 7,
  pad: 10, // margen al borde del viewport (chico)
  gap: 4, // separación vertical entre barras
};

// Tamaño de fuente base del HUD (px) a escala 1. Antes 16; achicado para
// minimalismo y para no tapar la acción.
const FONT_BASE = 12;

// XP necesaria para subir de nivel. Si el server expone otra fórmula, esto
// es sólo presentación; la fuente de verdad sigue siendo el server.
function xpForLevel(level: number): number {
  return 5 + level * 5;
}

export class Hud {
  private scene: Phaser.Scene;

  // Capa raíz: todo cuelga acá y se fija a cámara de una sola vez.
  private root: Phaser.GameObjects.Container;

  // Gráficos de las barras (HP y XP), redibujados cada update.
  private bars: Phaser.GameObjects.Graphics;
  // Paneles glass persistentes: se redibujan sólo en resize, nunca por frame.
  private glassPanel: Phaser.GameObjects.Graphics;
  private statusPanel: Phaser.GameObjects.Graphics;

  // Textos del HUD.
  private hpText: Phaser.GameObjects.Text;
  private shieldText: Phaser.GameObjects.Text;
  private levelText: Phaser.GameObjects.Text;
  private weaponText: Phaser.GameObjects.Text; // arma equipada del jugador local
  private phaseText: Phaser.GameObjects.Text;
  private aliveText: Phaser.GameObjects.Text;
  private killsText: Phaser.GameObjects.Text;
  private zoneText: Phaser.GameObjects.Text;

  // Factor de escala según ancho de viewport (mobile vs desktop).
  private scaleFactor = 1;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.root = scene.add.container(0, 0);
    this.root.setScrollFactor(0);
    this.root.setDepth(1000); // siempre por encima de la arena

    this.glassPanel = scene.add.graphics();
    this.glassPanel.setScrollFactor(0);
    this.root.add(this.glassPanel);

    this.statusPanel = scene.add.graphics();
    this.statusPanel.setScrollFactor(0);
    this.root.add(this.statusPanel);

    this.bars = scene.add.graphics();
    this.bars.setScrollFactor(0);
    this.root.add(this.bars);

    // Texto neon legible: glow simulado con stroke + sombra.
    const base: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: UI_FONT.mono,
      fontSize: `${FONT_BASE}px`,
      color: "#e8f8ff",
    };
    this.hpText = this.mkText(base);
    this.shieldText = this.mkText({ ...base, color: `#${COLOR.shield.toString(16).padStart(6, "0")}` });
    this.levelText = this.mkText(base);
    this.weaponText = this.mkText({ ...base, color: "#fff066" });
    this.phaseText = this.mkText({ ...base, color: "#b066ff" });
    this.aliveText = this.mkText(base);
    this.killsText = this.mkText({ ...base, color: "#fff066" });
    this.zoneText = this.mkText({ ...base, color: `#${COLOR.creep.toString(16).padStart(6, "0")}` });

    // Reposicionar al cambiar el tamaño del canvas (rotar mobile, resize desktop).
    scene.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
    });

    this.layout();
  }

  private mkText(
    style: Phaser.Types.GameObjects.Text.TextStyle
  ): Phaser.GameObjects.Text {
    const t = this.scene.add
      .text(0, 0, "", style)
      .setScrollFactor(0)
      // Glow más sutil (antes blur 6): legible sobre fondo oscuro sin chillar.
      .setShadow(0, 0, "#0a0d14", 3, false, true);
    this.root.add(t);
    return t;
  }

  // Calcula escala y posiciones de todo en función del viewport actual.
  private layout(): void {
    const w = this.scene.scale.width;
    const h = this.scene.scale.height;

    // En pantallas angostas (mobile) achicamos un poco para no tapar la acción.
    this.scaleFactor = Phaser.Math.Clamp(w / 900, 0.85, 1.1);

    const s = this.scaleFactor;
    const pad = BAR.pad * s;
    const fontPx = `${Math.round(FONT_BASE * s)}px`;

    for (const t of [
      this.hpText,
      this.shieldText,
      this.levelText,
      this.weaponText,
      this.phaseText,
      this.aliveText,
      this.killsText,
      this.zoneText,
    ]) {
      t.setFontSize(fontPx);
    }

    const barW = BAR.width * s;
    const barH = BAR.height * s;

    // Alto de línea aproximado del texto (para apilar compacto sin solaparse).
    const line = Math.round(FONT_BASE * s) + 4;

    // --- Esquina inferior izquierda: arma + HP + nivel/XP del jugador local ---
    const xpY = h - pad - barH;
    const shieldY = xpY - barH - BAR.gap * s;
    const hpY = shieldY - barH - BAR.gap * s;
    this.weaponText.setOrigin(0, 1).setPosition(pad, hpY - barH - 3 * s);
    this.hpText.setOrigin(0, 1).setPosition(pad, hpY - 2 * s);
    this.shieldText.setOrigin(0, 1).setPosition(pad, shieldY - 2 * s);
    this.levelText.setOrigin(0, 0).setPosition(pad, xpY + barH + 2 * s);

    // --- Esquina superior derecha: fase/timer, vivos, kills (compacto) ---
    this.phaseText.setOrigin(1, 0).setPosition(w - pad, pad);
    this.aliveText.setOrigin(1, 0).setPosition(w - pad, pad + line);
    this.killsText.setOrigin(1, 0).setPosition(w - pad, pad + line * 2);
    this.zoneText.setOrigin(1, 0).setPosition(w - pad, pad + line * 3);

    // Guardamos geometría para que update() redibuje las barras al mismo lugar.
    this.barGeom = { x: pad, hpY, shieldY, xpY, w: barW, h: barH };
    this.drawGlassPanels(w, h, pad, line, barW, barH, hpY, shieldY, xpY);
    this.drawBars(1, 0); // estado vacío inicial
  }

  private barGeom = { x: 0, hpY: 0, shieldY: 0, xpY: 0, w: 0, h: 0 };

  /**
   * Dibuja dos placas de vidrio líquido alrededor de la telemetría. Separarlas
   * del Graphics de barras evita limpiar/reconstruir el marco a cada tick.
   */
  private drawGlassPanels(
    w: number,
    h: number,
    pad: number,
    line: number,
    barW: number,
    barH: number,
    hpY: number,
    shieldY: number,
    xpY: number
  ): void {
    const s = this.scaleFactor;
    const leftX = pad - 7 * s;
    const leftY = hpY - barH - line - 10 * s;
    const leftW = barW + 14 * s;
    const leftH = xpY + barH + line + 8 * s - leftY;
    this.drawGlass(this.glassPanel, leftX, leftY, leftW, leftH, COLOR.self);

    const statusW = 148 * s;
    const statusH = line * 4 + 13 * s;
    const statusX = w - pad - statusW - 1 * s;
    const statusY = pad - 6 * s;
    this.drawGlass(this.statusPanel, statusX, statusY, statusW, statusH, COLOR.bot);
  }

  private drawGlass(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    width: number,
    height: number,
    accent: number
  ): void {
    g.clear();
    // Crisp telemetry plate: no glass, blur, or rounded card stack.
    g.fillStyle(COLOR.panel, 0.88);
    g.fillRect(x, y, width, height);
    g.lineStyle(1, COLOR.muted, 0.28);
    g.strokeRect(x, y, width, height);
    g.lineStyle(1.5, accent, 0.7);
    g.beginPath();
    g.moveTo(x + 8 * this.scaleFactor, y);
    g.lineTo(x + Math.min(width * 0.34, 54 * this.scaleFactor), y);
    g.moveTo(x, y + 8 * this.scaleFactor);
    g.lineTo(x, y + Math.min(height * 0.26, 18 * this.scaleFactor));
    g.strokePath();
  }

  // Dibuja las dos barras (HP arriba, XP abajo) con su glow.
  private drawBars(hpFrac: number, xpFrac: number): void {
    const g = this.bars;
    const { x, hpY, shieldY, xpY, w, h } = this.barGeom;
    g.clear();

    this.bar(g, x, hpY, w, h, hpFrac, hpColor(hpFrac));
    this.bar(g, x, shieldY, w, h, this.shieldFrac, COLOR.shield);
    this.bar(g, x, xpY, w, h, xpFrac, COLOR.xp);
  }

  private shieldFrac = 0;

  // Una barra: fondo oscuro + relleno neon additivo + borde.
  private bar(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    w: number,
    h: number,
    frac: number,
    color: number
  ): void {
    const f = Phaser.Math.Clamp(frac, 0, 1);
    // Fondo
    g.fillStyle(COLOR.panel, 0.85);
    g.fillRect(x, y, w, h);
    // Relleno
    if (f > 0) {
      g.fillStyle(color, 0.9);
      g.fillRect(x, y, Math.max(h, w * f), h);
    }
    // Borde fino (la barra es delgada: 1px y alpha medio para no chillar).
    g.lineStyle(1, color, 0.6);
    g.strokeRect(x, y, w, h);
  }

  // Refleja el estado actual. state.players es un MapSchema; selfId puede faltar.
  update(state: any, selfId: string): void {
    // Contar jugadores vivos (incluye bots que ocupan slot) de forma defensiva.
    let alive = 0;
    const players = state?.players;
    if (players?.forEach) {
      players.forEach((p: any) => {
        if (p?.alive) alive++;
      });
    }
    this.aliveText.setText(`VIVOS ${alive}`);

    // Fase + timer.
    const phase = String(state?.phase ?? "lobby").toUpperCase();
    const t = Math.max(0, Math.ceil(Number(state?.timeLeft ?? 0)));
    const wave = Number(state?.wave ?? 0);
    this.phaseText.setText(
      phase === "PLAYING"
        ? `OLA ${wave}  ${fmtTime(t)}`
        : `${phase}  ${fmtTime(t)}`
    );

    // Datos del jugador local. Si no existe (todavía no spawneó / desconexión),
    // mostramos placeholders y barras vacías sin romper.
    const self = players?.get ? players.get(selfId) : undefined;
    if (!self) {
      this.weaponText.setText("");
      this.hpText.setText("HP --/--");
      this.shieldText.setText("ESCUDO --/--");
      this.levelText.setText("LV -");
      this.killsText.setText("K 0");
      this.zoneText.setText("ZONA / —");
      this.shieldFrac = 0;
      this.drawBars(0, 0);
      return;
    }

    const hp = Number(self.hp ?? 0);
    const maxHp = Math.max(1, Number(self.maxHp ?? 1));
    const hpFrac = hp / maxHp;
    this.hpText.setText(`HP ${Math.max(0, Math.round(hp))}/${Math.round(maxHp)}`);

    const level = Number(self.level ?? 1);
    const need = xpForLevel(level);
    const xp = Number(self.xp ?? 0);
    const xpFrac = need > 0 ? xp / need : 0;
    this.levelText.setText(`LV ${level}  XP ${Math.round(xp)}/${need}`);

    // Arma equipada: nombre autoritativo, sin depender de una fuente de emoji.
    const weaponId = String(self.weaponId ?? "pistol");
    this.weaponText.setText(getWeapon(weaponId).name.toUpperCase());

    this.killsText.setText(`K ${Number(self.kills ?? 0)}`);

    const zoneRadius = Number(state?.zoneRadius ?? 0);
    const distanceFromCenter = Math.hypot(
      Number(self.x ?? 0) - ARENA_CENTER.x,
      Number(self.y ?? 0) - ARENA_CENTER.y
    );
    const outsideZone = zoneRadius > 0 && distanceFromCenter > zoneRadius;
    this.zoneText.setText(outsideZone ? "ZONA / DAÑO" : "ZONA / SEGURA");
    this.zoneText.setColor(outsideZone ? `#${COLOR.creep.toString(16).padStart(6, "0")}` : `#${COLOR.muted.toString(16).padStart(6, "0")}`);

    const shield = Math.max(0, Number(self.shield ?? 0));
    const maxShield = Math.max(1, Number(self.maxShield ?? 1));
    this.shieldFrac = shield / maxShield;
    this.shieldText.setText(`ESCUDO ${Math.round(shield)}/${Math.round(maxShield)}`);

    this.drawBars(hpFrac, xpFrac);
  }

  // Libera listeners y objetos (la Scene también limpia al hacer shutdown).
  destroy(): void {
    this.scene.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.root.destroy(true);
  }
}

function parseColor(hex: string): number {
  const value = Number.parseInt(hex.replace(/^#/, ""), 16);
  return Number.isFinite(value) ? value : 0;
}

// HP cambia de color según gravedad: verde -> amarillo -> rosa.
function hpColor(frac: number): number {
  if (frac <= 0.25) return COLOR.creep;
  if (frac <= 0.5) return COLOR.loot;
  return COLOR.self;
}

// Formatea segundos como mm:ss para el timer de fase.
function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}
