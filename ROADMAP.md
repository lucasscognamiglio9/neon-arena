# ROADMAP — Neon Arena

Se construye por **slices verticales**. La meta es el scope completo (ADR 0002), pero cada
slice deja algo jugable y verificable.

## ✅ Slice 0 — Esqueleto de netcode (HECHO)

Servidor autoritativo Colyseus + cliente Phaser. 4 jugadores (humanos + FillerBots),
movimiento, creeps spawneando, proyectiles, daño, último en pie. Estado sincroniza.
Tests de simulación en verde. **De-riesga el online.**

## ✅ Slice 1 — Game feel jugable (el "juice") (HECHO)

- [x] **Audio** — ZzFX, SFX por código (disparo/hit/kill/level-up/muerte).
- [x] **Juice visual** — partículas, screen shake, números de daño, hit flash, trails.
- [x] **Controles táctiles** — twin-stick virtual mobile.
- [x] **HUD** — HP, nivel, barra de XP, vivos, kills, timer.

## ✅ Slice 2 — Armas y progresión in-match (HECHO 2a + 2b)

- [x] **Roster de armas** (`shared/weapons.ts`) — 6 armas data-driven con rareza.
- [x] Wiring en `ArenaRoom`: melee en arco (con PvP) + ranged (abanico/360/pierce sin doble-hit).
- [x] **Level-up**: elegir 1 de 3 upgrades in-match (no-bloqueante; bots auto-eligen).
- [x] **FIX**: colisión barrida anti-tunneling (proyectiles rápidos ya pegan).
- [ ] **Loot en mapa**: pickups de armas épicas. → pasa al Slice 4 (meta).

## ✅ Slice 3 — Bots con cerebro (HECHO)

- [x] **IA de FillerBots** (`sim.botDecision`) — perseguir/kitear/strafear, target creep o jugador.
- [x] **Creeps variados** (`shared/creeps.ts`) — grunt/rusher/tank con stats y spawn por oleada.
- [x] **Allies** — aliados neutrales que cazan creeps; los creeps los atacan también.
- [ ] Pendiente fino: que los bots esquiven proyectiles (dodge). → pulido (Slice 5).

## ✅ Slice 4 — Meta-progresión y salas (HECHO)

- [x] **Loot épico en el mapa** (Slice 4a) — pickups que equipás y desbloqueás.
- [x] **Identidad anónima** persistente cross-device (deviceId localStorage, sin password).
- [x] **Colección** desbloqueable (persistencia en archivo JSON; desbloqueo al recoger loot).
- [x] **Lobby** con código de sala (crear/unirse; roomId de Colyseus como código).

## ✅ Slice 5 — Pulido y deploy (HECHO base)

- [x] **Interpolación** cliente (suavizado de posiciones a 60fps).
- [x] **Minimapa**, **pantalla de fin** (último en pie), **música** procedural.
- [x] **Config de deploy**: Dockerfile + fly.toml (server) + vercel.json + DEPLOY.md.
- [ ] Pendiente fino: balance, dodge de bots, spatial hashing. → iteración de tuning.
