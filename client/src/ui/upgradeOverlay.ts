import { getUpgrade } from "@neon/shared";
import { UI_COLORS, UI_FONT, uiCssVars } from "./tokens";

// Overlay NO bloqueante: el juego sigue corriendo detrás. Muestra hasta 3
// opciones de upgrade como botones; al elegir, llama onPick y se cierra.
//
// UX mobile: en pantallas táctiles/chicas los joysticks virtuales viven en las
// dos mitades inferiores (ver input/touch.ts), así que ahí el overlay se ancla
// ARRIBA-centrado para no tapar los pulgares. En desktop queda centro-arriba.

const RARITY_GLOW = UI_COLORS.green;

let current: HTMLDivElement | null = null;

// Detección de mobile/táctil robusta y autocontenida (no importa de otros
// módulos para mantener el alcance del archivo). Cualquiera de:
//  - puntero grueso (dedo) -> coarse pointer
//  - eventos touch disponibles
//  - viewport angosto (típico de teléfonos en vertical)
// Si algo de esto da true, asumimos pulgares en la mitad inferior.
function isMobileLayout(): boolean {
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const hasTouch =
    "ontouchstart" in window || (navigator.maxTouchPoints ?? 0) > 0;
  const narrow = window.innerWidth <= 820;
  return coarse || hasTouch || narrow;
}

export function showUpgrades(
  choices: string[],
  onPick: (id: string) => void
): void {
  hideUpgrades(); // si había una pendiente, la reemplaza

  const mobile = isMobileLayout();

  const wrap = document.createElement("div");
  wrap.setAttribute("role", "dialog");
  wrap.setAttribute("aria-label", "Elegí una mejora");
  if (mobile) {
    // Anclado arriba-centro. Dejamos margen para el HUD (arriba-derecha) y la
    // leyenda (arriba-izquierda): el bloque va centrado y no a todo el ancho.
    // overflow-x:auto permite scroll horizontal si las 3 opciones no entran.
    wrap.style.cssText = `
      ${uiCssVars()}; position:fixed; top:12%; left:4vw; right:4vw; transform:none;
      z-index:50; max-width:92vw; box-sizing:border-box;
      display:flex; gap:8px; justify-content:flex-start; align-items:stretch;
      flex-wrap:nowrap; overflow-x:auto; -webkit-overflow-scrolling:touch;
      padding:8px 10px; font-family:${UI_FONT.body}; pointer-events:none;`;
  } else {
    wrap.style.cssText = `
      ${uiCssVars()}; position:fixed; left:0; right:0; top:12%; z-index:50;
      display:flex; gap:12px; justify-content:center; flex-wrap:wrap;
      padding:0 12px; font-family:${UI_FONT.body}; pointer-events:none;`;
  }

  const title = document.createElement("div");
  title.textContent = "¡SUBISTE DE NIVEL! Elegí una mejora";
  title.style.cssText = mobile
      ? `position:fixed; top:calc(12% - 30px); left:4vw; right:4vw; z-index:60; transform:none;
       text-align:center; color:${UI_COLORS.ink};
       font:800 clamp(12px,3.2vw,16px)/1.2 ${UI_FONT.display}; letter-spacing:.06em;
       margin-bottom:6px; pointer-events:none;`
    : `width:100%; text-align:center; color:${RARITY_GLOW};
       font:800 clamp(14px,3.5vw,20px)/1.2 ${UI_FONT.display}; letter-spacing:.06em;
       margin-bottom:8px;`;
  wrap.appendChild(title);

  for (const id of choices) {
    const u = getUpgrade(id);
    if (!u) continue;
    const btn = document.createElement("button");
    btn.setAttribute("aria-label", `${u.label}: ${u.desc}`);
    btn.style.cssText = mobile
      ? `pointer-events:auto; cursor:pointer; flex:0 0 auto;
         min-width:144px; max-width:180px; white-space:normal;
         background:${UI_COLORS.surface}; color:${UI_COLORS.ink};
         border:1px solid ${UI_COLORS.lineStrong}; border-top:2px solid ${RARITY_GLOW}; border-radius:0;
         padding:11px 12px; text-align:left; transition:transform .08s ease, background .12s ease, border-color .12s ease;`
      : `pointer-events:auto; cursor:pointer; min-width:164px; max-width:240px;
         background:${UI_COLORS.surface}; color:${UI_COLORS.ink};
         border:1px solid ${UI_COLORS.lineStrong}; border-top:2px solid ${RARITY_GLOW}; border-radius:0;
         padding:15px 16px; text-align:left; transition:transform .08s ease, background .12s ease, border-color .12s ease;`;
    btn.innerHTML = mobile
      ? `<div style="font:800 clamp(12px,3vw,14px)/1.15 ${UI_FONT.display};color:${RARITY_GLOW}">${u.label}</div>
         <div style="color:${UI_COLORS.muted};font-size:clamp(10px,2.4vw,12px);line-height:1.35;margin-top:5px">${u.desc}</div>`
      : `<div style="font:800 clamp(14px,3.2vw,17px)/1.15 ${UI_FONT.display};color:${RARITY_GLOW}">${u.label}</div>
         <div style="color:${UI_COLORS.muted};font-size:clamp(11px,2.6vw,13px);line-height:1.35;margin-top:6px">${u.desc}</div>`;
    btn.addEventListener("pointerenter", () => {
      btn.style.background = UI_COLORS.surfaceRaised;
      btn.style.borderColor = RARITY_GLOW;
    });
    btn.addEventListener("pointerleave", () => {
      btn.style.background = UI_COLORS.surface;
      btn.style.borderColor = UI_COLORS.lineStrong;
    });
    btn.onpointerdown = (e) => {
      e.preventDefault();
      onPick(id);
      hideUpgrades();
    };
    wrap.appendChild(btn);
  }

  document.body.appendChild(wrap);
  current = wrap;
}

export function hideUpgrades(): void {
  current?.remove();
  current = null;
}
