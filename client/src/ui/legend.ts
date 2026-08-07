import {
  SELF_LOOK,
  RIVAL_LOOK,
  BOT_LOOK,
  ALLY_LOOK,
  creepLook,
} from "../render/visuals";
import { UI_COLORS, UI_FONT } from "./tokens";

// Leyenda DOM no bloqueante: explica de un vistazo qué es cada cosa.
// Vive arriba-izquierda (debajo del badge de sala), semitransparente y
// colapsable con un toque/clic en el encabezado. Pulgar-friendly en mobile.
// No tapa la acción: angosta y con pointer-events sólo en sí misma.

// Cada fila de la leyenda: marcador geométrico + color + etiqueta. La lectura
// queda alineada con los sprites procedurales y no depende de una fuente emoji.
interface LegendItem {
  color: number;
  label: string;
}

// Color numérico (0xRRGGBB) a string CSS.
function css(color: number): string {
  return `#${color.toString(16).padStart(6, "0")}`;
}

const ITEMS: LegendItem[] = [
  { color: SELF_LOOK.color, label: SELF_LOOK.label },
  { color: RIVAL_LOOK.color, label: RIVAL_LOOK.label },
  { color: BOT_LOOK.color, label: BOT_LOOK.label },
  { color: ALLY_LOOK.color, label: ALLY_LOOK.label },
  { color: creepLook("grunt").color, label: creepLook("grunt").label },
  { color: creepLook("rusher").color, label: creepLook("rusher").label },
  { color: creepLook("tank").color, label: creepLook("tank").label },
  { color: creepLook("elite").color, label: creepLook("elite").label },
  { color: 0xfff066, label: "Loot (arma)" },
];

const NEON = UI_COLORS.green;

let current: HTMLDivElement | null = null;
let collapsed = false;

// Detección de layout mobile (puntero grueso, touch, o viewport angosto).
// Autocontenida para no acoplar este módulo a otros. Si da true arrancamos la
// leyenda colapsada: en celular vertical no debe tapar nada.
function isMobileLayout(): boolean {
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const hasTouch =
    "ontouchstart" in window || (navigator.maxTouchPoints ?? 0) > 0;
  const narrow = window.innerWidth <= 820;
  return coarse || hasTouch || narrow;
}

// Construye el cuerpo (lista de filas). Se rearma al expandir/colapsar.
// Padding y fuentes reducidos: discreto, no roba esquina.
function buildBody(): HTMLDivElement {
  const body = document.createElement("div");
  body.style.cssText = `
    display:${collapsed ? "none" : "grid"};
    grid-template-columns:auto 1fr; gap:2px 6px;
    padding:5px 8px 7px; align-items:center;`;

  for (const it of ITEMS) {
    const chip = document.createElement("span");
    chip.style.cssText = `
      width:8px; height:8px; border:1px solid ${css(it.color)};
      background:${css(it.color)}55;
      transform:rotate(45deg);`;

    const label = document.createElement("span");
    label.textContent = it.label;
    label.style.cssText = `
      color:${UI_COLORS.muted}; font:10px ${UI_FONT.body}; white-space:nowrap;`;

    body.appendChild(chip);
    body.appendChild(label);
  }
  return body;
}

export function showLegend(): void {
  hideLegend(); // idempotente: nunca duplica

  // En mobile arranca COLAPSADA: sólo el header, no tapa la acción.
  collapsed = isMobileLayout();

  const wrap = document.createElement("div");
  // Arriba-izquierda, debajo del badge de sala. Discreta: borde y sombra
  // sutiles, fondo translúcido, angosta.
  wrap.style.cssText = `
    position:fixed; top:44px; left:8px; z-index:40;
    background:${UI_COLORS.surface};
    border:1px solid ${UI_COLORS.lineStrong}; border-top:2px solid ${NEON}; border-radius:0;
    clip-path:polygon(0 7px,7px 0,100% 0,100% calc(100% - 7px),calc(100% - 7px) 100%,0 100%);
    font-family:${UI_FONT.mono}; pointer-events:none;
    user-select:none; max-width:40vw;`;

  // Encabezado: toggle pulgar-friendly (colapsa/expande). Compacto.
  const header = document.createElement("button");
  header.style.cssText = `
    pointer-events:auto; cursor:pointer; width:100%;
    display:flex; align-items:center; justify-content:space-between; gap:8px;
    background:transparent; border:none; padding:5px 8px;
    color:${NEON}; font-weight:700;
    font-size:10px; letter-spacing:1px;`;
  header.setAttribute("aria-expanded", String(!collapsed));
  header.setAttribute("aria-controls", "neon-arena-legend-body");

  const title = document.createElement("span");
  title.textContent = "LEYENDA";

  const caret = document.createElement("span");
  caret.style.cssText = `font-size:9px; opacity:.8;`;

  header.appendChild(title);
  header.appendChild(caret);
  wrap.appendChild(header);

  const body = buildBody();
  body.id = "neon-arena-legend-body";
  wrap.appendChild(body);

  const render = () => {
    caret.textContent = collapsed ? "▸" : "▾";
    body.style.display = collapsed ? "none" : "grid";
    header.setAttribute("aria-expanded", String(!collapsed));
  };
  render();

  header.onpointerdown = (e) => {
    e.preventDefault();
    collapsed = !collapsed;
    render();
  };

  document.body.appendChild(wrap);
  current = wrap;
}

export function hideLegend(): void {
  current?.remove();
  current = null;
}
