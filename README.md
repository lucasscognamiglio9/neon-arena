# Neon Arena

Arena `.io` PvPvE en navegador (mobile + laptop). Twin-stick, auto-aim assist, último en
pie contra otros jugadores mientras sobrevivís a una horda. Estética neon por código.

## Stack

- **client/** — Phaser 3 + Vite (render neon, input, audio)
- **server/** — Colyseus (servidor autoritativo, game loop, sync de estado)
- **shared/** — schema de estado + constantes (fuente de verdad compartida)

## Correr en local

```bash
npm install
npm run dev:server   # ws://localhost:2567
npm run dev:client   # http://localhost:5173
npm test             # tests de la simulación (vitest)
```

Abrí dos pestañas en :5173 para jugar contra vos mismo; los slots faltantes se rellenan
con bots.

### Demo pública sin backend

El deploy estático de Vercel funciona sin WebSocket: si `VITE_SERVER` no está
configurado, el lobby ofrece `JUGAR ARENA LOCAL` y ejecuta Practice Mode contra
bots en el navegador. No es multiplayer ni genera una sala compartible. Para
habilitar create/join en local, configurá `VITE_SERVER=ws://localhost:2567` antes
de iniciar Vite. En desktop el mouse apunta continuamente y el arma dispara
automáticamente según su cadencia; touch conserva el stick derecho explícito.
Ver [`docs/practice-mode.md`](docs/practice-mode.md).

## Docs

- `CONTEXT.md` — lenguaje ubicuo del dominio
- `docs/adr/` — decisiones de arquitectura
- `ROADMAP.md` — slices verticales pendientes
