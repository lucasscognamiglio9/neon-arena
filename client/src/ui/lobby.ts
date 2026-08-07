// Pantalla de lobby DOM previa a la arena, estetica neon.
// Sin networking: solo presenta UI y resuelve la eleccion del jugador.

import { UI_COLORS, UI_FONT, uiCssVars } from "./tokens";

/** Eleccion del jugador al salir del lobby. */
export interface LobbyChoice {
  name: string;
  mode: 'create' | 'join' | 'practice';
  roomCode: string | null;
}

// Paleta neon compartida con el resto del cliente.
const VERDE = UI_COLORS.green;
const CYAN = UI_COLORS.cyan;
const FONDO = UI_COLORS.bg;

/**
 * Muestra el lobby full-screen sobre document.body y devuelve la eleccion.
 * El overlay se remueve del DOM al resolver.
 */
export function showLobby(opts: { initialName: string; collection?: string[]; serverAvailable?: boolean }): Promise<LobbyChoice> {
  return new Promise<LobbyChoice>((resolve) => {
    const serverAvailable = opts.serverAvailable ?? true;
    // Overlay raiz: cubre toda la ventana con scroll por si el contenido no entra.
    const overlay = document.createElement('div');
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '9999',
      background: FONDO,
      color: UI_COLORS.ink,
      fontFamily: UI_FONT.body,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '14px',
      padding: '24px',
      boxSizing: 'border-box',
      overflowY: 'auto',
      isolation: 'isolate',
    } satisfies Partial<CSSStyleDeclaration>);
    overlay.style.cssText += `;${uiCssVars()}`;

    // Wordmark austero: el juego se reconoce por la forma y el color, no por un halo.
    const titulo = document.createElement('h1');
    titulo.textContent = 'NEON ARENA';
    Object.assign(titulo.style, {
      margin: '0',
      fontSize: 'clamp(40px, 12vw, 88px)',
      fontWeight: '800',
      letterSpacing: '0.04em',
      color: UI_COLORS.ink,
      fontFamily: UI_FONT.display,
      textAlign: 'center',
      lineHeight: '0.95',
    } satisfies Partial<CSSStyleDeclaration>);

    // Contenedor del formulario, ancho acotado para desktop.
    const panel = document.createElement('div');
    Object.assign(panel.style, {
      display: 'flex',
      flexDirection: 'column',
      gap: '13px',
      width: '100%',
      maxWidth: '460px',
      padding: '22px',
      boxSizing: 'border-box',
      border: `1px solid ${UI_COLORS.lineStrong}`,
      borderTop: `3px solid ${CYAN}`,
      background: UI_COLORS.surface,
      boxShadow: '0 22px 60px rgba(0,0,0,.45)',
      clipPath: 'polygon(0 12px,12px 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%)',
    } satisfies Partial<CSSStyleDeclaration>);

    // --- Input de nombre ---
    const inputNombre = crearInput('Tu nombre', opts.initialName ?? '');
    inputNombre.maxLength = 20;

    // --- Boton crear sala ---
    const btnCrear = crearBoton('CREAR SALA', VERDE);

    // Practice siempre está disponible: es la ruta jugable para el deploy
    // estático y una forma explícita de probar sin prometer multiplayer.
    const btnPractice = crearBoton(serverAvailable ? 'PRACTICE · LOCAL' : 'JUGAR ARENA LOCAL', serverAvailable ? CYAN : VERDE);
    const serverHint = document.createElement('p');
    serverHint.textContent = serverAvailable
      ? 'Practice corre en este navegador y no crea una sala compartible.'
      : 'Servidor multiplayer no configurado. Esta demo Vercel es local por diseño.';
    Object.assign(serverHint.style, {
      margin: '0',
      color: serverAvailable ? UI_COLORS.muted : UI_COLORS.amber,
      fontSize: '12px',
      lineHeight: '1.45',
      textAlign: 'center',
    } satisfies Partial<CSSStyleDeclaration>);

    // Separador visual entre crear y unirse.
    const o = document.createElement('div');
    o.textContent = '— o uní una sala —';
    Object.assign(o.style, { textAlign: 'center', color: UI_COLORS.quiet, fontSize: '11px', fontFamily: UI_FONT.mono, letterSpacing: '.08em' } satisfies Partial<CSSStyleDeclaration>);

    // --- Input de codigo + boton unirse ---
    const inputCodigo = crearInput('CODIGO DE SALA', '');
    // Colyseus genera roomIds case-sensitive de hasta 9 chars: NO forzar mayúsculas.
    inputCodigo.maxLength = 12;
    inputCodigo.style.letterSpacing = '0.15em';
    inputCodigo.style.textAlign = 'center';

    const btnUnirse = crearBoton('UNIRSE', CYAN);

    // Mensaje de error de validacion.
    const error = document.createElement('div');
    Object.assign(error.style, {
      minHeight: '18px',
      color: UI_COLORS.red,
      fontSize: '13px',
      textAlign: 'center',
    } satisfies Partial<CSSStyleDeclaration>);

    panel.append(inputNombre, btnPractice, serverHint, btnCrear, o, inputCodigo, btnUnirse, error);

    if (!serverAvailable) {
      btnCrear.disabled = true;
      btnUnirse.disabled = true;
      inputCodigo.disabled = true;
      btnCrear.style.opacity = '0.35';
      btnUnirse.style.opacity = '0.35';
      inputCodigo.style.opacity = '0.35';
      btnCrear.title = 'Configurá VITE_SERVER para habilitar multiplayer';
      btnUnirse.title = 'Configurá VITE_SERVER para habilitar multiplayer';
    }

    // Nombre saneado: vacio -> "Anon".
    const nombre = (): string => inputNombre.value.trim() || 'Anon';

    // Resuelve, removiendo el overlay del DOM.
    const cerrar = (choice: LobbyChoice): void => {
      overlay.remove();
      resolve(choice);
    };

    btnCrear.addEventListener('click', () => {
      cerrar({ name: nombre(), mode: 'create', roomCode: null });
    });

    btnPractice.addEventListener('click', () => {
      cerrar({ name: nombre(), mode: 'practice', roomCode: null });
    });

    btnUnirse.addEventListener('click', () => {
      const codigo = inputCodigo.value.trim();
      if (!codigo) {
        error.textContent = 'Ingresa un codigo de sala.';
        inputCodigo.focus();
        return;
      }
      cerrar({ name: nombre(), mode: 'join', roomCode: codigo });
    });

    // Enter en el codigo dispara unirse.
    inputCodigo.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') btnUnirse.click();
    });

    overlay.append(titulo, panel);

    // --- Coleccion (opcional) como chips ---
    if (opts.collection && opts.collection.length > 0) {
      const wrap = document.createElement('div');
      Object.assign(wrap.style, {
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        width: '100%',
        maxWidth: '460px',
        alignItems: 'center',
      } satisfies Partial<CSSStyleDeclaration>);

      const label = document.createElement('div');
      label.textContent = 'ARSENAL DESBLOQUEADO';
      Object.assign(label.style, { color: UI_COLORS.muted, font: `700 10px ${UI_FONT.mono}`, letterSpacing: '.12em' } satisfies Partial<CSSStyleDeclaration>);

      const chips = document.createElement('div');
      Object.assign(chips.style, {
        display: 'flex',
        flexWrap: 'wrap',
        gap: '8px',
        justifyContent: 'center',
      } satisfies Partial<CSSStyleDeclaration>);

      for (const item of opts.collection) {
        const chip = document.createElement('span');
        chip.textContent = item;
        Object.assign(chip.style, {
          border: `1px solid ${UI_COLORS.lineStrong}`,
          color: CYAN,
          borderRadius: '0',
          clipPath: 'polygon(0 4px,4px 0,100% 0,100% calc(100% - 4px),calc(100% - 4px) 100%,0 100%)',
          padding: '4px 12px',
          fontSize: '12px',
          background: UI_COLORS.surfaceDeep,
          fontFamily: UI_FONT.mono,
        } satisfies Partial<CSSStyleDeclaration>);
        chips.append(chip);
      }

      wrap.append(label, chips);
      overlay.append(wrap);
    }

    document.body.append(overlay);
    inputNombre.focus();
  });
}

/** Crea un input con estilo neon. */
function crearInput(placeholder: string, value: string): HTMLInputElement {
  const el = document.createElement('input');
  el.type = 'text';
  el.placeholder = placeholder;
  el.value = value;
  Object.assign(el.style, {
    width: '100%',
    boxSizing: 'border-box',
    padding: '16px 18px',
    fontSize: '18px',
    fontFamily: UI_FONT.body,
    color: UI_COLORS.ink,
    background: UI_COLORS.surfaceDeep,
    border: `1px solid ${UI_COLORS.lineStrong}`,
    borderRadius: '0',
    outline: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  // Glow al enfocar.
  el.addEventListener('focus', () => {
    el.style.borderColor = CYAN;
    el.style.background = UI_COLORS.surfaceRaised;
  });
  el.addEventListener('blur', () => {
    el.style.borderColor = UI_COLORS.lineStrong;
    el.style.background = UI_COLORS.surfaceDeep;
  });
  return el;
}

/** Crea un boton grande pulgar-friendly con color de acento. */
function crearBoton(texto: string, color: string): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = texto;
  Object.assign(el.style, {
    width: '100%',
    padding: '18px',
    fontSize: '18px',
    fontWeight: '700',
    letterSpacing: '0.06em',
    fontFamily: UI_FONT.mono,
    color: FONDO,
    background: color,
    border: `1px solid ${color}`,
    borderRadius: '0',
    clipPath: 'polygon(0 8px,8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%)',
    cursor: 'pointer',
    transition: 'transform 0.05s ease, background 0.15s ease',
  } satisfies Partial<CSSStyleDeclaration>);
  el.addEventListener('pointerdown', () => {
    el.style.transform = 'scale(0.97)';
  });
  el.addEventListener('pointerup', () => {
    el.style.transform = 'scale(1)';
  });
  el.addEventListener('pointerleave', () => {
    el.style.transform = 'scale(1)';
  });
  return el;
}
