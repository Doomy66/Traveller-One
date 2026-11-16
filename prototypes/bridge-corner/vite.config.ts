import { defineConfig } from "vite";
import { resolve } from "node:path";

// Two pages: the bridge (main monitor) and the terminal (second monitor).
// base is relative so Electron can load the built files from disk.
export default defineConfig({
  base: "./",
  server: { port: 5180, strictPort: true },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 8000,
    rollupOptions: {
      input: {
        bridge: resolve(import.meta.dirname, "index.html"),
        terminal: resolve(import.meta.dirname, "terminal.html"),
      },
    },
  },
});
