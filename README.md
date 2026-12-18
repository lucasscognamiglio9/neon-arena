# Neon Arena

A multiplayer arena game that runs in the browser on phones and laptops. You move with one stick and aim with the other, with aim assist. The last player standing wins while a horde attacks everyone. All visuals are drawn in code.

## Stack

- **client/**: Phaser 3 and Vite (rendering, input, audio)
- **server/**: Colyseus (authoritative server, game loop, state sync)
- **shared/**: state schema and constants

## Run locally

```bash
npm install
npm run dev:server   # ws://localhost:2567
npm run dev:client   # http://localhost:5173
npm test             # simulation tests (Vitest)
```

Open two tabs on :5173 to play against yourself; empty slots fill with bots.

The static Vercel deploy has no game server. When `VITE_SERVER` is not set, the lobby offers a practice mode against bots in the browser. See [`docs/practice-mode.md`](docs/practice-mode.md).

## Docs

- `CONTEXT.md`: domain language
- `docs/adr/`: architecture decisions
- `ROADMAP.md`: pending work
