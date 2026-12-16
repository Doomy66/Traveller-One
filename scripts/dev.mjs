// Starts Vite, then Electron pointed at it. Closing Electron stops both.
import { createServer } from "vite";
import { spawn } from "node:child_process";
import electron from "electron";

// Its own port, so it runs beside `npm run web` (vite.config.ts, 5180); the next free one if that is taken.
const server = await createServer({ server: { port: 5181, strictPort: false } });
await server.listen();
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error("Vite did not report a local URL");
console.log(`Vite on ${url}`);

const child = spawn(electron, ["."], {
  stdio: "inherit",
  env: { ...process.env, VITE_DEV_URL: url },
});
child.on("close", async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
