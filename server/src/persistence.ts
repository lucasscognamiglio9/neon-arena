import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Perfil persistente de un jugador, identificado por su dispositivo.
 * `collection` lista los IDs de armas desbloqueadas (sin duplicados).
 */
export interface Profile {
  deviceId: string;
  name: string;
  collection: string[];
}

// Ruta del archivo JSON donde se persisten todos los perfiles.
const DATA_DIR = join(import.meta.dirname, "..", "data");
const DATA_FILE = join(DATA_DIR, "profiles.json");

// Demora del debounce de escritura a disco (ms).
const FLUSH_DELAY = 500;

// Store en memoria: deviceId -> Profile. Se hidrata perezosamente.
let store: Map<string, Profile> | null = null;

// Timer pendiente de flush; null cuando no hay escritura agendada.
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Carga el store desde disco la primera vez. Si el archivo no existe o el JSON
 * está corrupto, arranca con un store vacío sin propagar el error.
 */
function ensureStore(): Map<string, Profile> {
  if (store) return store;

  store = new Map<string, Profile>();

  try {
    if (existsSync(DATA_FILE)) {
      const raw = readFileSync(DATA_FILE, "utf8");
      const parsed: unknown = JSON.parse(raw);

      // El archivo guarda un array de perfiles; validamos defensivamente.
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          const profile = normalize(entry);
          if (profile) store.set(profile.deviceId, profile);
        }
      }
    }
  } catch {
    // JSON corrupto o ilegible: descartamos y seguimos con store vacío.
    store.clear();
  }

  return store;
}

/**
 * Sanea una entrada arbitraria del JSON a un Profile válido, o devuelve null
 * si no tiene la forma esperada. Evita que datos basura rompan el runtime.
 */
function normalize(entry: unknown): Profile | null {
  if (typeof entry !== "object" || entry === null) return null;

  const candidate = entry as Record<string, unknown>;
  const deviceId = candidate.deviceId;
  if (typeof deviceId !== "string" || deviceId === "") return null;

  const name = typeof candidate.name === "string" ? candidate.name : "";
  const collection = Array.isArray(candidate.collection)
    ? candidate.collection.filter((w): w is string => typeof w === "string")
    : [];

  return { deviceId, name, collection };
}

/**
 * Agenda una escritura a disco con debounce: múltiples cambios seguidos
 * colapsan en un único flush ~500ms después del último.
 */
function scheduleFlush(): void {
  if (flushTimer) return;

  flushTimer = setTimeout(() => {
    flushTimer = null;
    flush();
  }, FLUSH_DELAY);

  // No bloquear la salida del proceso por un flush pendiente.
  flushTimer.unref?.();
}

/**
 * Serializa el store a disco de forma síncrona. Crea el directorio si falta.
 * Cualquier fallo de E/S se traga para no tumbar el servidor.
 */
function flush(): void {
  if (!store) return;

  try {
    if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
    const data = JSON.stringify([...store.values()], null, 2);
    writeFileSync(DATA_FILE, data, "utf8");
  } catch {
    // Persistencia best-effort: si falla el disco, el estado en memoria sigue vivo.
  }
}

/**
 * Devuelve el perfil del dispositivo, creándolo si no existe.
 * Un `deviceId` vacío produce un perfil efímero (no se guarda en el store).
 */
export function loadProfile(deviceId: string, defaultName = "Anon"): Profile {
  const map = ensureStore();

  if (deviceId === "") {
    return { deviceId: "", name: defaultName, collection: [] };
  }

  const existing = map.get(deviceId);
  if (existing) return existing;

  const profile: Profile = { deviceId, name: defaultName, collection: [] };
  map.set(deviceId, profile);
  scheduleFlush();
  return profile;
}

/**
 * Actualiza el nombre del perfil. No hace nada si el `deviceId` es vacío.
 */
export function saveName(deviceId: string, name: string): void {
  if (deviceId === "") return;

  const profile = loadProfile(deviceId);
  profile.name = name;
  scheduleFlush();
}

/**
 * Desbloquea un arma para el dispositivo. Devuelve `true` si fue un desbloqueo
 * nuevo, `false` si ya la tenía o el `deviceId` es vacío.
 */
export function unlockWeapon(deviceId: string, weaponId: string): boolean {
  if (deviceId === "") return false;

  const profile = loadProfile(deviceId);
  if (profile.collection.includes(weaponId)) return false;

  profile.collection.push(weaponId);
  scheduleFlush();
  return true;
}
