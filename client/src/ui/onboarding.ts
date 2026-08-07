/**
 * Onboarding de primera partida: dos pantallas, una decisión por pantalla.
 *
 * Es DOM intencionalmente (no Phaser): aparece antes de abrir la sala, no toca
 * el estado autoritativo y sigue siendo usable aunque el WebGL tarde en iniciar.
 * La primera pantalla enseña controles por plataforma; la segunda comprime la
 * fantasía PvPvE en cuatro bloques y termina en una única acción: jugar.
 */

import { UI_COLORS, UI_FONT, uiCssVars } from "./tokens";

const STYLE_ID = "neon-arena-onboarding-style";
const OVERLAY_ID = "neon-arena-onboarding";

const COLORS = {
  ink: UI_COLORS.ink,
  muted: UI_COLORS.muted,
  bg: UI_COLORS.bg,
  panel: UI_COLORS.surface,
  green: UI_COLORS.green,
  cyan: UI_COLORS.cyan,
  yellow: UI_COLORS.amber,
  pink: UI_COLORS.red,
  purple: UI_COLORS.violet,
};

type IconTone = "green" | "cyan" | "yellow" | "pink" | "purple";

/** Abre el onboarding y resuelve cuando el jugador pulsa INICIAR PARTIDA. */
export function showOnboarding(): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();

  document.getElementById(OVERLAY_ID)?.remove();
  installStyles();

  return new Promise<void>((resolve) => {
    const previousOverflow = document.body.style.overflow;
    const previousTouchAction = document.body.style.touchAction;
    document.body.style.overflow = "hidden";
    document.body.style.touchAction = "none";

    const overlay = document.createElement("div");
    overlay.id = OVERLAY_ID;
    overlay.className = "na-intro__scrim";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "na-intro-title");

    const panel = document.createElement("section");
    panel.className = "na-intro__panel";
    panel.tabIndex = -1;

    const mast = document.createElement("div");
    mast.className = "na-intro__mast";
    mast.append(text("span", "na-intro__wordmark", "NEON ARENA"), text("span", "na-intro__serial", "PVPVE"));
    panel.append(mast);

    const title = text("h1", "na-intro__title", "ENTRA A LA ARENA");
    title.id = "na-intro-title";
    panel.append(title);
    panel.append(
      text(
        "p",
        "na-intro__dek",
        "Sobreviví a la horda. Superá a los rivales. Quedá último en pie."
      )
    );

    const progress = document.createElement("nav");
    progress.className = "na-intro__progress";
    progress.setAttribute("aria-label", "Progreso del onboarding");
    const progressOne = progressItem("CONTROLES");
    const progressTwo = progressItem("ARENA");
    progress.append(progressOne.root, progressTwo.root);
    panel.append(progress);

    const stepOne = document.createElement("div");
    stepOne.className = "na-intro__step";
    stepOne.append(
      text("h2", "na-intro__step-title", "MOVER · APUNTAR · DISPARAR"),
      text("p", "na-intro__hint", "Elegí tu esquema. La asistencia de aim perdona el pulso; la dirección sigue siendo tuya.")
    );

    const controls = document.createElement("div");
    controls.className = "na-intro__controls";
    controls.append(
      controlCard("DESKTOP", "WASD", "MOUSE", "Mover con WASD · el mouse apunta y el arma dispara automáticamente", "cyan"),
      controlCard("MOBILE", "L", "R", "Stick izquierdo mueve · stick derecho apunta y dispara", "green")
    );
    stepOne.append(controls);

    const rule = document.createElement("div");
    rule.className = "na-intro__rule";
    rule.append(
      text("span", "na-intro__rule-mark", "ZONA"),
      text("span", "", "El mapa cierra su anillo: quedarte afuera duele.")
    );
    stepOne.append(rule);

    const stepTwo = document.createElement("div");
    stepTwo.className = "na-intro__step";
    stepTwo.hidden = true;
    stepTwo.append(
      text("h2", "na-intro__step-title", "LA PARTIDA EN 20 SEGUNDOS"),
      text("p", "na-intro__hint", "Todo lo importante, a la vista. El servidor manda; vos decidís a quién perseguir.")
    );

    const briefing = document.createElement("div");
    briefing.className = "na-intro__briefing";
    briefing.append(
      briefingCard("OBJETIVO", "Ser el último jugador vivo. Si el reloj termina, gana quien tenga más bajas.", "green"),
      briefingCard("HORDA", "GRUNT · RUSHER · TANK · ELITE. Matarlos da XP; un aliado neutral también pelea.", "pink"),
      briefingCard("ARSENAL", "Pistola, escopeta, rifle, metralleta, fuego y cohetes. El loot cambia tu forma de pelear.", "yellow"),
      briefingCard("PODERES", "Cada nivel ofrece tres mejoras. Elegí una y seguí moviéndote.", "purple"),
      briefingCard("PRÁCTICA", "Sin servidor configurado, jugás la arena local contra bots.", "cyan")
    );
    stepTwo.append(briefing);

    const actions = document.createElement("div");
    actions.className = "na-intro__actions";
    const back = button("← VOLVER", "ghost");
    const next = button("VER EL PLAN →", "primary");
    actions.append(back, next);

    panel.append(stepOne, stepTwo, actions);
    overlay.append(panel);
    document.body.append(overlay);

    let step = 1;
    const renderStep = (nextStep: 1 | 2): void => {
      step = nextStep;
      stepOne.hidden = step !== 1;
      stepTwo.hidden = step !== 2;
      next.textContent = step === 1 ? "VER EL PLAN →" : "INICIAR PARTIDA →";
      back.hidden = step === 1;
      progressOne.root.dataset.active = String(step === 1);
      progressTwo.root.dataset.active = String(step === 2);
      progressOne.root.setAttribute("aria-current", step === 1 ? "step" : "false");
      progressTwo.root.setAttribute("aria-current", step === 2 ? "step" : "false");
      // No empujes el scroll interno al CTA: en paneles cortos el browser
      // intentaría revelar el botón y escondería el título. El CTA recibe foco
      // sin scroll solo después de avanzar; al volver, arrancamos arriba.
      panel.scrollTop = 0;
      if (step === 2) next.focus({ preventScroll: true });
    };

    const close = (): void => {
      overlay.remove();
      document.body.style.overflow = previousOverflow;
      document.body.style.touchAction = previousTouchAction;
      resolve();
    };

    next.addEventListener("click", () => {
      if (step === 1) renderStep(2);
      else close();
    });
    back.addEventListener("click", () => renderStep(1));
    overlay.addEventListener("keydown", (event) => {
      if (event.key === "Escape") event.preventDefault();
      if (event.key === "Enter" && event.target === overlay) next.click();
    });

    renderStep(1);
    panel.focus();
  });
}

function progressItem(label: string): { root: HTMLDivElement } {
  const root = document.createElement("div");
  root.className = "na-intro__progress-item";
  root.dataset.active = "false";
  root.setAttribute("aria-current", "false");
  root.append(text("span", "", label));
  return { root };
}

function controlCard(
  label: string,
  moveKey: string,
  aimKey: string,
  copy: string,
  tone: IconTone
): HTMLDivElement {
  const card = document.createElement("div");
  card.className = `na-intro__control-card tone-${tone}`;
  card.append(text("div", "na-intro__card-kicker", label));
  const keys = document.createElement("div");
  keys.className = "na-intro__keys";
  keys.append(
    keycap(moveKey, moveKey === "WASD" ? "MOVE" : "MOVER"),
    text("span", "na-intro__key-arrow", "→"),
    keycap(aimKey, aimKey === "MOUSE" ? "AIM + AUTO" : "AIM")
  );
  card.append(keys, text("p", "na-intro__card-copy", copy));
  return card;
}

function keycap(value: string, label: string): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = "na-intro__key-wrap";
  wrap.append(text("span", "na-intro__key", value), text("span", "na-intro__key-label", label));
  return wrap;
}

function briefingCard(title: string, copy: string, tone: IconTone): HTMLElement {
  const card = document.createElement("article");
  card.className = `na-intro__brief-card tone-${tone}`;
  card.append(text("h3", "", title), text("p", "", copy));
  return card;
}

function button(label: string, kind: "primary" | "ghost"): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = `na-intro__button na-intro__button--${kind}`;
  el.textContent = label;
  return el;
}

function text<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  value: string
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.textContent = value;
  return el;
}

function installStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    #${OVERLAY_ID}, #${OVERLAY_ID} * { box-sizing:border-box; }
    #${OVERLAY_ID} { ${uiCssVars()} }
    .na-intro__scrim {
      position:fixed; inset:0; z-index:10000; display:grid; place-items:center;
      padding:clamp(14px, 3vw, 44px); overflow:auto; color:var(--ui-ink);
      background:var(--ui-bg); font-family:var(--ui-font-body);
      touch-action:none; isolation:isolate;
    }
    .na-intro__scrim::before {
      content:""; position:absolute; inset:0; pointer-events:none;
      background:linear-gradient(116deg, transparent 0 36%, rgba(94,231,242,.08) 36.1% 36.35%, transparent 36.45% 66%, rgba(184,242,74,.06) 66.1% 66.3%, transparent 66.4%);
      opacity:.75;
    }
    .na-intro__panel {
      position:relative; width:min(900px,100%); max-height:calc(100dvh - 28px); overflow:auto;
      padding:clamp(20px,4vw,46px); border:1px solid var(--ui-line-strong);
      border-top:3px solid var(--ui-cyan); background:var(--ui-surface);
      box-shadow:0 24px 64px rgba(0,0,0,.46);
      clip-path:polygon(0 14px,14px 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%);
    }
    .na-intro__panel::after { content:""; position:absolute; inset:10px; pointer-events:none; border:1px solid rgba(238,247,245,.08); clip-path:polygon(0 8px,8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%); }
    .na-intro__mast { display:flex; justify-content:space-between; gap:16px; color:var(--ui-cyan); font:700 11px/1.2 var(--ui-font-mono); letter-spacing:.14em; }
    .na-intro__wordmark { color:var(--ui-green); }
    .na-intro__serial { color:var(--ui-quiet); }
    .na-intro__title { margin:16px 0 4px; max-width:720px; color:var(--ui-ink); font:800 clamp(30px,6vw,64px)/.96 var(--ui-font-display); letter-spacing:.02em; }
    .na-intro__dek { margin:0; max-width:610px; color:var(--ui-muted); font-size:clamp(13px,1.7vw,17px); line-height:1.45; }
    .na-intro__progress { display:flex; gap:20px; margin:26px 0 24px; border-bottom:1px solid var(--ui-line); }
    .na-intro__progress-item { display:flex; align-items:center; padding:9px 0 10px; color:var(--ui-quiet); font:700 11px var(--ui-font-mono); letter-spacing:.12em; border-bottom:2px solid transparent; }
    .na-intro__progress-item[data-active="true"] { color:var(--ui-ink); border-bottom-color:var(--ui-green); }
    .na-intro__step[hidden] { display:none; }
    .na-intro__step-title { margin:0; color:var(--ui-ink); font:800 clamp(16px,2.6vw,23px)/1.1 var(--ui-font-display); letter-spacing:.04em; }
    .na-intro__hint { margin:8px 0 18px; max-width:730px; color:var(--ui-muted); font-size:12px; line-height:1.55; }
    .na-intro__controls { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); border-block:1px solid var(--ui-line); }
    .na-intro__control-card { min-height:132px; padding:16px 18px 16px 0; border:0; background:transparent; }
    .na-intro__control-card + .na-intro__control-card { padding-left:18px; border-left:1px solid var(--ui-line); }
    .na-intro__control-card::before { content:""; display:block; width:28px; height:2px; margin-bottom:14px; background:var(--tone); }
    .na-intro__card-kicker { color:var(--tone); font:700 10px var(--ui-font-mono); letter-spacing:.16em; }
    .na-intro__keys { display:flex; align-items:center; gap:12px; margin:18px 0 12px; }
    .na-intro__key-wrap { display:grid; gap:4px; min-width:62px; }
    .na-intro__key { display:grid; min-height:40px; place-items:center; padding:6px 9px; color:var(--ui-bg); background:var(--tone); font:800 14px var(--ui-font-mono); }
    .na-intro__key-label { color:var(--ui-quiet); font:700 9px var(--ui-font-mono); letter-spacing:.1em; }
    .na-intro__key-arrow { color:var(--ui-quiet); font-size:18px; }
    .na-intro__card-copy, .na-intro__brief-card p { margin:0; color:var(--ui-muted); font-size:11px; line-height:1.5; }
    .na-intro__briefing { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); border-top:1px solid var(--ui-line); }
    .na-intro__brief-card { min-height:118px; padding:15px 18px 15px 0; border:0; border-bottom:1px solid var(--ui-line); background:transparent; }
    .na-intro__brief-card:nth-child(even) { padding-left:18px; border-left:1px solid var(--ui-line); }
    .na-intro__brief-card h3 { margin:0 0 7px; color:var(--tone); font:800 15px/1.1 var(--ui-font-display); letter-spacing:.08em; }
    .na-intro__rule { display:flex; align-items:center; gap:12px; margin:18px 0 0; padding:10px 0; color:var(--ui-muted); border-bottom:1px solid var(--ui-line); border-left:2px solid var(--ui-cyan); padding-left:12px; font-size:11px; }
    .na-intro__rule-mark { color:var(--ui-cyan); font:700 10px var(--ui-font-mono); letter-spacing:.12em; }
    .na-intro__actions { position:sticky; bottom:0; z-index:2; display:flex; justify-content:flex-end; gap:10px; margin-top:24px; padding-top:12px; background:var(--ui-surface); }
    .na-intro__button { min-height:44px; padding:0 17px; border:1px solid transparent; font:800 12px var(--ui-font-mono); letter-spacing:.1em; cursor:pointer; transition:transform .12s ease, background .12s ease, border-color .12s ease; }
    .na-intro__button:hover { transform:translateY(-1px); }
    .na-intro__button:focus-visible { outline:2px solid var(--ui-ink); outline-offset:3px; }
    .na-intro__button--primary { color:var(--ui-bg); background:var(--ui-green); }
    .na-intro__button--primary:hover { background:#d0f86a; }
    .na-intro__button--ghost { color:var(--ui-muted); background:transparent; border-color:var(--ui-line-strong); }
    .na-intro__button--ghost:hover { color:var(--ui-ink); border-color:var(--ui-cyan); }
    .tone-green { --tone:var(--ui-green); } .tone-cyan { --tone:var(--ui-cyan); } .tone-yellow { --tone:var(--ui-amber); } .tone-pink { --tone:var(--ui-red); } .tone-purple { --tone:var(--ui-violet); }
    @media (max-width: 620px) {
      .na-intro__scrim { padding:8px; place-items:start center; }
      .na-intro__panel { max-height:calc(100dvh - 16px); padding:20px 16px 18px; }
      .na-intro__mast { font-size:9px; } .na-intro__serial { display:none; }
      .na-intro__title { margin-top:14px; font-size:clamp(30px,11vw,48px); }
      .na-intro__progress { margin:20px 0; }
      .na-intro__progress-item { flex:1; justify-content:center; font-size:10px; }
      .na-intro__controls, .na-intro__briefing { grid-template-columns:1fr; }
      .na-intro__control-card, .na-intro__brief-card { min-height:0; padding:15px 0; }
      .na-intro__control-card + .na-intro__control-card, .na-intro__brief-card:nth-child(even) { padding-left:0; border-left:0; }
      .na-intro__control-card + .na-intro__control-card { border-top:1px solid var(--ui-line); }
      .na-intro__brief-card { border-bottom:1px solid var(--ui-line); }
      .na-intro__keys { margin:12px 0 9px; }
      .na-intro__brief-card { min-height:0; }
      .na-intro__actions { position:relative; bottom:auto; margin:18px -4px 0; padding:12px 0 6px; }
      .na-intro__button { flex:1; }
    }
    @media (min-width: 621px) and (max-height: 680px) {
      .na-intro__panel { padding:18px 30px 14px; }
      .na-intro__title { margin-top:8px; font-size:clamp(38px,5vw,48px); }
      .na-intro__dek { font-size:13px; line-height:1.25; }
      .na-intro__progress { margin:14px 0 14px; }
      .na-intro__step-title { font-size:18px; }
      .na-intro__hint { margin:5px 0 10px; font-size:11px; }
      .na-intro__control-card { min-height:104px; padding:11px 13px; }
      .na-intro__keys { margin:9px 0 7px; }
      .na-intro__key { min-height:34px; }
      .na-intro__rule { margin-top:10px; padding:7px 10px; }
      .na-intro__actions { margin-top:11px; padding-top:6px; }
    }
    @media (prefers-reduced-motion: reduce) { .na-intro__button { transition:none; } }
  `;
  document.head.append(style);
}
