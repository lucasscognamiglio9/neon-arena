// Overlay DOM de fin de partida (ultimo en pie).
// Inyecta sus propios estilos una sola vez y es idempotente: no duplica overlays.

import { UI_COLORS, UI_FONT } from "./tokens";

const OVERLAY_ID = "neon-end-screen";
const STYLE_ID = "neon-end-screen-style";

// Paleta neon del proyecto.
const COLOR_WIN = UI_COLORS.green;
const COLOR_LOSE = UI_COLORS.red;
const COLOR_ACCENT = UI_COLORS.amber;
const COLOR_BG = UI_COLORS.bg;

// Inserta los estilos del overlay una sola vez en <head>.
function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    #${OVERLAY_ID} {
      position: fixed;
      inset: 0;
      z-index: 9999;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4vmin;
      padding: 6vmin;
      box-sizing: border-box;
      background: ${COLOR_BG};
      border-top: 3px solid ${COLOR_ACCENT};
      font-family: ${UI_FONT.body};
      color: ${UI_COLORS.ink};
      text-align: center;
      user-select: none;
      animation: neon-end-fade 0.25s ease-out;
    }
    @keyframes neon-end-fade {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    #${OVERLAY_ID} .neon-end-title {
      margin: 0;
      font-size: clamp(2.5rem, 12vmin, 7rem);
      font-weight: 800;
      letter-spacing: 0.02em;
      font-family: ${UI_FONT.display};
      text-transform: uppercase;
    }
    #${OVERLAY_ID} .neon-end-title--win {
      color: ${COLOR_WIN};
      text-shadow: 8px 8px 0 rgba(184,242,74,.12);
    }
    #${OVERLAY_ID} .neon-end-title--lose {
      color: ${COLOR_LOSE};
      text-shadow: 8px 8px 0 rgba(255,91,112,.12);
    }
    #${OVERLAY_ID} .neon-end-stats {
      min-width: min(360px, 88vw);
      padding: 16px 22px;
      border-block: 1px solid ${UI_COLORS.lineStrong};
      border-left: 2px solid ${UI_COLORS.cyan};
      background: ${UI_COLORS.surface};
      margin: 0;
      font-size: clamp(1rem, 4vmin, 1.6rem);
      line-height: 1.6;
      color: ${UI_COLORS.muted};
    }
    #${OVERLAY_ID} .neon-end-stats strong {
      color: ${UI_COLORS.ink};
      font-weight: 700;
    }
    #${OVERLAY_ID} .neon-end-btn {
      margin-top: 2vmin;
      padding: clamp(0.8rem, 3vmin, 1.4rem) clamp(2rem, 8vmin, 4rem);
      font-size: clamp(1.1rem, 4.5vmin, 1.8rem);
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: ${COLOR_BG};
      background: ${COLOR_ACCENT};
      border: 1px solid ${COLOR_ACCENT};
      border-radius: 0;
      cursor: pointer;
      transition: transform 0.1s ease, background 0.2s ease;
      -webkit-tap-highlight-color: transparent;
      touch-action: manipulation;
    }
    #${OVERLAY_ID} .neon-end-btn:hover {
      transform: scale(1.05);
      background: #ffe19a;
    }
    #${OVERLAY_ID} .neon-end-btn:active {
      transform: scale(0.97);
    }
  `;
  document.head.appendChild(style);
}

// Muestra el overlay de fin de partida. Idempotente: reemplaza si ya existe.
export function showEndScreen(opts: {
  winnerName: string;
  isWinner: boolean;
  kills: number;
  onRematch: () => void;
}): void {
  ensureStyles();
  hideEndScreen(); // evita duplicados

  const overlay = document.createElement("div");
  overlay.id = OVERLAY_ID;

  const title = document.createElement("h1");
  title.className = `neon-end-title neon-end-title--${opts.isWinner ? "win" : "lose"}`;
  title.textContent = opts.isWinner ? "VICTORIA" : "DERROTADA";

  const stats = document.createElement("p");
  stats.className = "neon-end-stats";
  // Si ganaste, el ganador sos vos; igual mostramos el nombre por claridad.
  stats.innerHTML =
    `Ganador: <strong>${escapeHtml(opts.winnerName)}</strong><br>` +
    `Bajas: <strong>${Math.max(0, Math.floor(opts.kills))}</strong>`;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "neon-end-btn";
  btn.textContent = "JUGAR DE NUEVO";
  btn.addEventListener("click", () => {
    hideEndScreen();
    opts.onRematch();
  });

  overlay.appendChild(title);
  overlay.appendChild(stats);
  overlay.appendChild(btn);
  document.body.appendChild(overlay);
}

// Quita el overlay si esta presente.
export function hideEndScreen(): void {
  const existing = document.getElementById(OVERLAY_ID);
  if (existing) existing.remove();
}

// Escapa texto para interpolar nombres en innerHTML de forma segura.
function escapeHtml(value: string): string {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}
