import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const clientRoot = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  server: { port: 5173 },
  // @neon/shared es TS source en el workspace; vite/esbuild lo transpila.
  optimizeDeps: { exclude: ["@neon/shared"] },
  build: {
    rollupOptions: {
      input: {
        gameplay: resolve(clientRoot, "index.html"),
        practice: resolve(clientRoot, "practice.html"),
        atlas: resolve(clientRoot, "atlas.html"),
      },
    },
  },
});
