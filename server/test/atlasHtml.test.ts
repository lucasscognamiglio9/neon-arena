import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Visual Atlas HTML bootstrap", () => {
  const html = readFileSync(resolve(process.cwd(), "../client/atlas.html"), "utf8");

  it("loads the Vite entrypoint and explains raw-file viewer failures", () => {
    expect(html).toContain('src="/src/atlas.ts"');
    expect(html).toContain('id="atlas-boot-fallback"');
    expect(html).toContain("El visor de archivos del editor no puede cargar");
  });

  it("ships the non-tedious editor affordances in the initial DOM", () => {
    for (const id of [
      "atlas-search",
      "atlas-gallery",
      "atlas-state-matrix",
      "atlas-timeline",
      "atlas-speed",
      "atlas-compare-entry",
      "atlas-color",
      "atlas-fx",
      "atlas-copy-json",
      "atlas-download-json",
    ]) expect(html).toContain(`id="${id}"`);
  });

  it("keeps a direct static Practice route available for Vercel smoke tests", () => {
    const practice = readFileSync(resolve(process.cwd(), "../client/practice.html"), "utf8");
    expect(practice).toContain('data-neon-practice="true"');
    expect(practice).toContain('src="/src/main.ts"');
  });
});
