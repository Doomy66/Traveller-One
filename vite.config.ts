import { defineConfig, type Plugin } from "vite";
import { resolve } from "node:path";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { universePath } = require("./electron/universe-path.cjs") as { universePath(): string };

/**
 * PlanetHex's engine, used straight from its own checkout beside this one
 * (D:\GitHub\PlanetHex). How the repositories share code is still to be
 * settled; for now each is read from its checkout.
 */
const PLANETHEX = resolve(import.meta.dirname, "../PlanetHex/src");
/** Traveller-Ship-Design's engine and catalogue, the same way. */
const SHIPDESIGN = resolve(import.meta.dirname, "../Traveller-Ship-Design/src");
/** Traveller-Char-Gen's engine, for the crew. */
const CHARGEN = resolve(import.meta.dirname, "../Traveller-Char-Gen/src");

/**
 * Serves the universe file at /universe in development, for the browser-only
 * mode (npm run web). Electron reads it through the main process instead.
 */
function universe(): Plugin {
  return {
    name: "traveller-universe",
    configureServer(server) {
      server.middlewares.use("/universe", async (_req, res) => {
        try {
          const file = universePath();
          const text = await readFile(file, "utf8");
          res.setHeader("Content-Type", "application/json");
          res.setHeader("X-Universe-Path", encodeURIComponent(file));
          res.end(text);
        } catch (err) {
          res.statusCode = 404;
          res.end(String(err));
        }
      });
    },
  };
}

// Three pages: the bridge (main monitor), the terminal (second monitor) and the dice (a small window of their own).
// base is relative so Electron can load the built files from disk.
/**
 * Developing: the bridge's "[perf]" and "[bridge]" reports (src/bridge/dev.ts sends them), kept in
 * node_modules/.perf.log, started afresh with the server.
 */
function perfLog(): Plugin {
  return {
    name: "traveller-perf-log",
    configureServer(server) {
      const file = resolve(import.meta.dirname, "node_modules/.perf.log");
      void writeFile(file, "").catch(() => {});
      server.ws.on("t1:perf", (line: unknown) => {
        void appendFile(file, `${new Date().toTimeString().slice(0, 8)} ${String(line)}\n`).catch(() => {});
      });
    },
  };
}

export default defineConfig({
  base: "./",
  // The version, from package.json, for the About screen (src/terminal/about.ts).
  define: { __APP_VERSION__: JSON.stringify((require("./package.json") as { version: string }).version) },
  plugins: [universe(), perfLog()],
  resolve: { alias: { "@planethex": PLANETHEX, "@shipdesign": SHIPDESIGN, "@chargen": CHARGEN } },
  server: { port: 5180, strictPort: true, fs: { allow: [import.meta.dirname, PLANETHEX, SHIPDESIGN, CHARGEN] } },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 8000,
    rollupOptions: {
      input: {
        bridge: resolve(import.meta.dirname, "index.html"),
        terminal: resolve(import.meta.dirname, "terminal.html"),
        dice: resolve(import.meta.dirname, "dice.html"),
      },
    },
  },
});
