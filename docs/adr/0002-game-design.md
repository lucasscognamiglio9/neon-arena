# ADR 0002 — Diseño de juego: PvPvE último en pie

Estado: aceptado · Fecha: 2026-06-16

## Decisión

- **Modo**: battle royale lite PvPvE. Los jugadores se pueden dañar entre sí. Gana el
  último en pie (o el de más kills cuando se acaba el tiempo).
- **Bots, tres roles distintos**:
  - *FillerBot*: rellena slots de jugador faltantes; compite como humano.
  - *Creep* (horda mala): oleadas PvE, dan XP/loot al morir.
  - *Ally* (aliado bueno): IA neutral que pelea a los Creeps y genera caos emergente.
- **Control**: twin-stick + auto-aim assist. Mobile (joysticks virtuales) y desktop
  (WASD + mouse) deben sentirse bien.
- **Armas**: melee (arco/área) + ranged (proyectil), con sistema de rareza.
- **Progresión**: in-match level-ups (elegir 1 de 3) + loot épico en mapa que desbloquea
  armas en la Colección permanente. Objetivo dopamínico: arsenal decente en < 30 min.
- **Salas**: privadas con link/código + relleno con FillerBots (mata el cold-start).
- **Identidad**: anónima persistente cross-device, sin password.

## Por qué

Reconcilia "competitivo + armas + bots de dos bandos" con "terminable": la horda PvE da
la dopamina survivor sin depender de que haya muchos humanos; las salas con relleno hacen
que nunca juegues vacío; el auto-aim assist hace viable el cross-platform.

## Riesgo aceptado

Se eligió construir hacia el scope completo (no solo un tracer bullet). Mitigación: aunque
la meta es el scope completo, se construye por **slices verticales**, y el primer slice
es el esqueleto de netcode que de-riesga el online antes de sumar contenido.
