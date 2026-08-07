# Deploy — Neon Arena

Dos piezas independientes:

- **Server** (Colyseus, autoritativo) → Fly.io. Expone `wss://`.
- **Client** (Phaser + Vite, estatico) → Vercel. Apunta al server via `VITE_SERVER`.

El cliente lee el server de `import.meta.env.VITE_SERVER` y cae a
`ws://<hostname>:2567` en local. En prod hay que setear `VITE_SERVER` a la URL
`wss://` del server de Fly **antes** del build (Vite la inlinea en build time).

---

## 1) Server en Fly.io

Requisitos: cuenta en Fly + [`flyctl`](https://fly.io/docs/flyctl/install/)
instalado y logueado (`fly auth login`).

Desde la raíz del repositorio:

```bash
# Crear la app (toma el nombre de fly.toml: neon-arena). Sin deploy todavia.
fly apps create neon-arena

# Crear el volumen persistente para profiles.json (mismo nombre que en fly.toml).
# Va en el mismo region que primary_region (gru).
fly volumes create neon_data --region gru --size 1

# Build + deploy. Usa server/Dockerfile con la raiz como contexto.
fly deploy
```

Al terminar, la URL publica es `https://neon-arena.fly.dev`.
Para el cliente se usa el equivalente WebSocket seguro:

```
wss://neon-arena.fly.dev
```

Verificacion:

```bash
fly status          # maquina arriba, volumen montado en /app/server/data
fly logs            # "Listening on ..." de Colyseus
```

Notas:

- `auto_stop_machines` apaga la maquina sin trafico y la prende al primer
  request (cold start de un par de segundos). El volumen persiste los perfiles
  entre apagados.
- Si cambias de region, actualiza `primary_region` en `fly.toml` y crea el
  volumen en ese mismo region.

---

## 2) Client en Vercel

Requisitos: cuenta en Vercel + [`vercel`](https://vercel.com/docs/cli) CLI
(`npm i -g vercel`) logueado (`vercel login`).

El build es un monorepo: el **Root Directory** del proyecto en Vercel debe ser
`client`. Ahi vive `vercel.json` (buildCommand `npm run build`, output `dist`,
SPA rewrite). Vercel instala el workspace completo desde la raiz igual.

### Setear VITE_SERVER (clave)

`VITE_SERVER` se inlinea en build time, asi que es una env de build, no runtime.
Seteala apuntando al server de Fly con esquema `wss://`:

```bash
# Desde client/ (o con --cwd client). Pega el valor cuando lo pida:
#   wss://neon-arena.fly.dev
vercel env add VITE_SERVER production
vercel env add VITE_SERVER preview      # opcional, para deploys de preview
```

O via dashboard: Project → Settings → Environment Variables → `VITE_SERVER` =
`wss://neon-arena.fly.dev` (scope Production/Preview).

### Deploy

```bash
# Primera vez: linkear el proyecto, eligiendo "client" como Root Directory.
vercel link

# Deploy a produccion.
vercel --prod
```

Si cambias `VITE_SERVER` despues, hace falta **redeploy** (la var se hornea en
el bundle).

---

## Resumen de orden

1. `fly deploy` → obtenes `wss://neon-arena.fly.dev`.
2. `vercel env add VITE_SERVER production` con esa URL.
3. `vercel --prod`.
