# ADR 0001 — Stack: Phaser 3 + Colyseus + TypeScript

Estado: aceptado · Fecha: 2026-06-16

## Contexto

Juego `.io` arena multiplayer online (cada jugador en su casa), browser mobile + laptop,
tiempo real lento, objetivo terminarlo. El riesgo dominante es el netcode autoritativo.

## Decisión

- **Cliente**: Phaser 3 (render WebGL, input táctil + teclado, audio, partículas, tweens,
  cámaras incluidos → menos plomería, terminamos antes).
- **Server**: Colyseus — framework de servidor autoritativo para arena `.io`. Aporta
  rooms, sincronización de estado por schema, y patches delta. Minimiza el netcode propio.
- **Lenguaje**: TypeScript en los tres paquetes.
- **Monorepo**: `shared` (schema + constantes), `server` (Colyseus), `client` (Phaser+Vite).
  El schema de estado vive en `shared` y lo consumen ambos lados → una sola fuente de verdad.
- **Persistencia**: Postgres/SQLite junto al server para Colección + Identidad. (Se evalúa
  el motor concreto en un ADR posterior; arrancamos con SQLite por simplicidad.)

## Alternativas descartadas

- PartyKit/Cloudflare: deploy más simple pero el game loop autoritativo se escribe casi de
  cero (menos batería que Colyseus).
- Convex: excelente para persistencia/turnos, no ideal para movimiento en tiempo real.
- PixiJS/Canvas plano para el cliente: más control pero más plomería de input/audio.

## Consecuencias

- Necesitamos hostear un server Node persistente (Fly.io/Railway), no Vercel serverless.
- El schema compartido obliga a disciplina: cambios de estado tocan `shared` primero.
