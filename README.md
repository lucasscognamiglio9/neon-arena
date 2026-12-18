# Neon Arena

A browser `.io` arena for mobile and laptop. Twin-stick, aim assist, last player standing against other players while a horde attacks. All visuals are drawn in code.

## Stack

- **client/**: Phaser 3 + Vite (rendering, input, audio)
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

The static Vercel deploy runs without a server: when `VITE_SERVER` is not set, the lobby offers a local practice mode against bots in the browser. See [`docs/practice-mode.md`](docs/practice-mode.md).

## Docs

- `CONTEXT.md`: domain language
- `docs/adr/`: architecture decisions
- `ROADMAP.md`: pending work
