# Imagen del servidor Colyseus de Neon Arena.
# El server corre con tsx (TypeScript directo), asi que NO se omiten las
# devDependencies: tsx/typescript viven ahi y son necesarias en runtime.

# Node 22 slim: runtime liviano con npm incluido.
FROM node:22-slim

# Directorio raiz del monorepo dentro del contenedor.
WORKDIR /app

# 1) Copiamos solo los manifiestos primero para cachear la instalacion.
#    npm ci necesita el package.json de la raiz (workspaces) + el de cada
#    workspace referenciado. Copiamos shared y server (el cliente no se usa aca).
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/package.json
COPY server/package.json ./server/package.json

# 2) Instalacion reproducible de TODO el monorepo desde la raiz.
#    Sin --omit=dev porque tsx (devDependency) es el runtime del server.
RUN npm ci

# 3) Copiamos el codigo fuente que el server necesita: el tsconfig base
#    (TSX_TSCONFIG_PATH lo apunta), el codigo compartido y el del server.
COPY tsconfig.base.json ./tsconfig.base.json
COPY shared ./shared
COPY server ./server

# 4) El server escucha en process.env.PORT (default 2567). Lo dejamos
#    explicito para que Fly/Docker lo expongan.
ENV PORT=2567
EXPOSE 2567

# 5) Arranque: el script "start" del workspace server ya setea
#    TSX_TSCONFIG_PATH=../tsconfig.base.json y corre tsx src/index.ts.
CMD ["npm", "run", "start", "-w", "server"]
