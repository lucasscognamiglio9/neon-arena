// Identidad anonima persistente del jugador en el browser.
//
// Persiste un id de dispositivo y un nombre elegido en localStorage. Si
// localStorage no esta disponible (modo incognito, storage deshabilitado,
// cuota llena), cae a un almacenamiento en memoria sin lanzar excepciones.

// Claves usadas en localStorage. Prefijo 'neon.' para aislar el namespace.
const DEVICE_ID_KEY = "neon.deviceId";
const NAME_KEY = "neon.name";

// Almacenamiento en memoria como fallback. Vive mientras dure la pestania.
const memoria = new Map<string, string>();

// Lee una clave intentando primero localStorage y cayendo a memoria.
function leer(clave: string): string | null {
  try {
    const valor = localStorage.getItem(clave);
    if (valor !== null) return valor;
  } catch {
    // localStorage inaccesible: seguimos con la memoria.
  }
  return memoria.has(clave) ? memoria.get(clave)! : null;
}

// Escribe una clave en localStorage si se puede, y siempre en memoria
// para mantener consistencia dentro de la sesion actual.
function escribir(clave: string, valor: string): void {
  memoria.set(clave, valor);
  try {
    localStorage.setItem(clave, valor);
  } catch {
    // localStorage inaccesible: el valor ya quedo en memoria.
  }
}

// Genera un id. Usa crypto.randomUUID cuando esta disponible (contexto seguro:
// https o localhost) y cae a un id no-cripto en http por LAN (donde
// crypto.randomUUID no existe). Suficiente para identificar un dispositivo.
function nuevoId(): string {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) {
      return crypto.randomUUID();
    }
  } catch {
    // crypto no disponible: usamos el fallback de abajo.
  }
  return (
    "dev-" +
    Date.now().toString(36) +
    "-" +
    Math.random().toString(36).slice(2, 10)
  );
}

// Devuelve el id anonimo del dispositivo, generandolo y persistiendolo la
// primera vez. Estable entre recargas mientras el storage sobreviva.
export function getDeviceId(): string {
  const existente = leer(DEVICE_ID_KEY);
  if (existente !== null) return existente;
  const nuevo = nuevoId();
  escribir(DEVICE_ID_KEY, nuevo);
  return nuevo;
}

// Devuelve el nombre elegido por el jugador, o null si nunca lo seteo.
export function getName(): string | null {
  return leer(NAME_KEY);
}

// Persiste el nombre elegido por el jugador.
export function setName(name: string): void {
  escribir(NAME_KEY, name);
}
