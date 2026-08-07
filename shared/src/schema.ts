import { Schema, MapSchema, type } from "@colyseus/schema";

// Estado sincronizado por Colyseus. Fuente de verdad: el servidor.
// Cualquier cambio de estado de red empieza acá.

export class Player extends Schema {
  @type("string") id = "";
  @type("string") name = "";
  @type("boolean") isBot = false; // FillerBot ocupa slot de jugador
  @type("number") x = 0;
  @type("number") y = 0;
  @type("number") aimX = 1; // dirección de apuntado normalizada
  @type("number") aimY = 0;
  @type("number") hp = 100;
  @type("number") maxHp = 100;
  @type("number") shield = 0;
  @type("number") maxShield = 60;
  @type("number") level = 1;
  @type("number") xp = 0;
  @type("number") kills = 0;
  @type("boolean") alive = true;
  @type("string") weaponId = "pistol"; // arma equipada
  // modificadores de combate (suben con upgrades in-match)
  @type("number") dmgMult = 1;
  @type("number") rateMult = 1; // multiplica la cadencia (>1 = dispara más rápido)
  @type("number") projBonus = 0;
  @type("number") pierceBonus = 0;
  @type("number") projSpeedMult = 1;
  @type("number") moveMult = 1; // velocidad de movimiento
  @type("number") pendingUpgrades = 0; // upgrades sin elegir
}

// Creep = bot malo de la horda (PvE).
export class Creep extends Schema {
  @type("string") id = "";
  @type("string") kind = "grunt";
  @type("number") x = 0;
  @type("number") y = 0;
  @type("number") hp = 10;
}

// Ally = bot bueno neutral. Pelea a los creeps, no ataca jugadores.
export class Ally extends Schema {
  @type("string") id = "";
  @type("number") x = 0;
  @type("number") y = 0;
  @type("number") hp = 30;
  @type("number") maxHp = 30;
}

// Loot = arma del arsenal tirada en el mapa para recoger.
export class Loot extends Schema {
  @type("string") id = "";
  @type("string") weaponId = "";
  @type("number") x = 0;
  @type("number") y = 0;
}

export type PickupKind = "health" | "shield";

// Pickups de supervivencia: curan o rellenan el pool de escudo hasta el cap.
export class Pickup extends Schema {
  @type("string") id = "";
  @type("string") kind: PickupKind = "health";
  @type("number") x = 0;
  @type("number") y = 0;
  @type("number") value = 25;
}

// Proyectil en vuelo (autoritativo).
export class Projectile extends Schema {
  @type("string") id = "";
  @type("string") ownerId = "";
  @type("number") x = 0;
  @type("number") y = 0;
  @type("number") vx = 0;
  @type("number") vy = 0;
  @type("number") dmg = 5;
  @type("number") pierce = 0; // enemigos restantes que puede atravesar
  @type("number") radius = 3;
  @type("number") splashRadius = 0;
  @type("number") splashDamage = 0;
  @type("string") kind = "pistol"; // weapon id para el cliente
}

export class ArenaState extends Schema {
  @type("string") phase = "lobby"; // lobby | playing | ended
  @type("number") wave = 0;
  @type("number") timeLeft = 0;
  @type("number") zoneRadius = 0; // anillo que se cierra (battle-royale)
  @type("string") winnerId = "";
  @type({ map: Player }) players = new MapSchema<Player>();
  @type({ map: Creep }) creeps = new MapSchema<Creep>();
  @type({ map: Ally }) allies = new MapSchema<Ally>();
  @type({ map: Loot }) loot = new MapSchema<Loot>();
  @type({ map: Pickup }) pickups = new MapSchema<Pickup>();
  @type({ map: Projectile }) projectiles = new MapSchema<Projectile>();
}

// Mensajes cliente -> servidor (no van por schema).
export interface InputMessage {
  moveX: number; // -1..1
  moveY: number; // -1..1
  aimX: number; // dirección de apuntado normalizada
  aimY: number;
  firing: boolean;
}
