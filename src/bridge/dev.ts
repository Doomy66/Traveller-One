/**
 * For developing only: the slower old ways brought back to be measured, and what is reported to the dev server.
 */
import * as B from "@babylonjs/core";

/**
 * Developing: VITE_OLD=lamps,order,... brings back the slower way of doing each named thing, to
 * measure it against the new (the profiler below switches some of them in turn while running).
 */
export const DEV_OLD = new Set<string>(import.meta.env.DEV ? [String(import.meta.env.VITE_OLD ?? ""), new URLSearchParams(location.search).get("old") ?? ""].join(",").split(",").filter(Boolean) : []);
if (DEV_OLD.has("all")) for (const k of ["alpha", "lamps", "jumpLight", "order", "windows", "screens", "crew", "merge", "worker"]) DEV_OLD.add(k);
export const startedOld = new Set(DEV_OLD);
export const dev: { old: Set<string>; jumpLight: B.PointLight | null; warmed: boolean; holdWarm: boolean } = { old: DEV_OLD, jumpLight: null, warmed: false, holdWarm: import.meta.env.DEV && !!import.meta.env.VITE_PROFILE_NOWARM };

/**
 * The "[perf]" and "[bridge]" reports go to the dev server too, which keeps them in node_modules/.perf.log
 * (vite.config.ts), to be read without the terminal the server runs in.
 */
export function reportToServer(): void {
  if (import.meta.hot) {
    const hot = import.meta.hot, log = console.log.bind(console);
    console.log = (...a: unknown[]) => {
      log(...a);
      if (typeof a[0] === "string" && (a[0].startsWith("[perf]") || a[0].startsWith("[bridge]"))) hot.send("t1:perf", a[0]);
    };
    // Errors too, and whether the window is being drawn at all (a covered one is not, and its timings mean nothing).
    const err = console.error.bind(console);
    console.error = (...a: unknown[]) => { err(...a); hot.send("t1:perf", `[error] ${a.map(String).join(" ").slice(0, 400)}`); };
    window.addEventListener("error", (e) => hot.send("t1:perf", `[error] ${e.message} (${e.filename.split("/").pop() ?? ""}:${e.lineno})`));
    window.addEventListener("unhandledrejection", (e) => hot.send("t1:perf", `[error] unhandled: ${String(e.reason).slice(0, 400)}`));
  }
}
