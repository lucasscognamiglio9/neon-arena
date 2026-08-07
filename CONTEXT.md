# CONTEXT — Neon Arena

Lenguaje ubicuo del dominio. Si una palabra está acá, se usa así en código, docs y UI.

## El juego en una frase

Arena `.io` PvPvE en navegador (mobile + laptop): te movés con twin-stick, las armas
apuntan con asistencia, sobrevivís a una horda mientras competís contra otros jugadores
por ser el **último en pie**.

## Entidades

- **Player (Jugador)**: persona real conectada. Controla movimiento (stick izq) y apuntado
  (stick der / mouse, con auto-aim assist). Tiene HP, nivel in-match, arma equipada.
- **FillerBot (Bot de relleno)**: IA que ocupa un *slot de jugador* cuando faltan humanos
  para llenar la arena. Compite como un jugador más. NO es la horda.
- **Creep (Bot malo / horda)**: enemigos PvE que aparecen en oleadas. Amenaza compartida.
  Al morir dan **XP** y, a veces, **loot**. Son la fuente de dopamina survivor.
- **Ally (Bot bueno / aliado neutral)**: IA neutral que pelea contra los Creeps y crea caos.
  No es controlable; no es enemigo del jugador salvo provocación.

## Combate

- **Twin-stick**: stick izq = mover, stick der = apuntar+disparar. Desktop: WASD + mouse.
- **Auto-aim assist**: el apuntado "pega" suave al enemigo más cercano para perdonar el
  dedo en mobile. Apuntás de verdad, pero con tolerancia.
- **Arma blanca (Melee)**: golpe en arco/área a corta distancia.
- **Arma de proyectil (Ranged)**: dispara en la dirección apuntada.
- **Rareza**: común → raro → épico → legendario. Define drop rate y poder.

## Progresión (dos capas)

- **Upgrade in-match**: dentro de la partida subís de **nivel** matando Creeps; al subir
  elegís 1 de 3 mejoras. Se reinicia cada partida. (Modelo Vampire Survivors.)
- **Loot épico**: armas raras que aparecen como pickups en el mapa durante la partida.
- **Desbloqueo (Unlock)**: conseguir un arma épica por primera vez la agrega a tu
  **Colección** permanente. Persiste entre partidas y cross-device.
- **Colección (Collection)**: set de armas que un jugador desbloqueó. Vive en el backend
  ligada a la **Identidad**.

## Sesión y red

- **Arena**: instancia de partida. Tiene principio (lobby) y fin (queda uno en pie).
- **Sala (Room)**: sala privada con **link/código**. Entran amigos; si faltan, se rellena
  con FillerBots. Una Sala corre una Arena. (= Colyseus Room.)
- **Servidor autoritativo**: el server Colyseus es la única fuente de verdad del estado.
  El cliente predice/interpola pero no decide.
- **Identidad anónima**: el jugador elige un nombre; el progreso se guarda ligado a un id
  persistente (sin password) y se puede portar entre dispositivos por link/código.

## Estética

- **Neon geométrico**: todo se dibuja por código (formas + glow + partículas + trails).
  Cero sprites. Tipo Geometry Wars.
- **Juice**: feedback exagerado y satisfactorio — screen shake, números de daño volando,
  flashes, partículas al matar. Es un requisito, no un extra.
- **Audio sintetizado**: SFX generados por código (ZzFX). Sin assets de audio.
