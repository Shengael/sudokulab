import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function offlineShell(): Plugin {
  let outDir: string;
  return {
    name: "sudoku-offline-shell",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const files = ["index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png",
        ...(await readdir(resolve(outDir, "assets"))).sort().map((name) => `assets/${name}`)];
      const worker = await readFile(new URL("./src/web/service-worker.js", import.meta.url), "utf-8");
      const hash = createHash("sha256").update(worker);
      for (const file of files) hash.update(await readFile(resolve(outDir, file)));
      const version = hash.digest("hex").slice(0, 16);
      await writeFile(resolve(outDir, "sw.js"),
        `const SUDOKU_CACHE = "sudoku-shell-${version}";\nconst SUDOKU_FILES = ${JSON.stringify(files)};\n${worker}`);
    },
  };
}

export default defineConfig({
  plugins: [react(), offlineShell()],
  base: "./",
});
