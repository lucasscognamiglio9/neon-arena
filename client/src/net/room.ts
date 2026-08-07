import { Client } from "colyseus.js";
import { ROOM_NAME, type InputMessage } from "@neon/shared";
import { PracticeRoom, type PracticeRoomOptions } from "../practice/practiceRoom";

const endpoint = String(import.meta.env.VITE_SERVER ?? "").trim();
export const hasConfiguredServer = endpoint.length > 0;

let client: Client | undefined;

function getClient(): Client {
  if (!hasConfiguredServer) throw new Error("VITE_SERVER no está configurado; usá Practice Mode local.");
  client ??= new Client(endpoint);
  return client;
}

interface JoinOpts {
  name: string;
  deviceId: string;
}

export interface ArenaRoomLike {
  readonly state: any;
  readonly sessionId: string;
  readonly roomId: string;
  send(type: string, message?: unknown): void;
  onMessage<T = any>(type: string, callback: (message: T) => void): void;
  leave?(): unknown;
}

// Crear una sala privada nueva. El roomId resultante es el código a compartir.
export async function createArena(opts: JoinOpts): Promise<ArenaRoomLike> {
  return getClient().create(ROOM_NAME, opts) as unknown as ArenaRoomLike;
}

// Unirse a una sala existente por su código (roomId).
export async function joinArenaById(code: string, opts: JoinOpts): Promise<ArenaRoomLike> {
  return getClient().joinById(code, opts) as unknown as ArenaRoomLike;
}

export function createPracticeArena(options: PracticeRoomOptions): PracticeRoom {
  return new PracticeRoom(options);
}

export function sendInput(room: ArenaRoomLike, input: InputMessage) {
  room.send("input", input);
}
