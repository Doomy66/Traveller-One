/**
 * What the app does for the terminal: its save and load dialogs, the crew's files, and the sister apps' windows. In a
 * window of its own the terminal has them from Electron (preload.cjs). As the pop-up over the bridge it is a frame of
 * the bridge's page, which Electron gives nothing, so it asks the bridge to (bridge/windows.ts): without that it saved
 * as a plain browser does, with a file dialog for each of the crew (the user's, 26 December 2026).
 */
import type { TravellerBridge } from "./stations";

/** What the pop-up may ask the bridge for: each answers once. */
const ASKED = ["readUniverse", "saveGame", "loadGame", "saveCharacter", "saveCharGen", "editInCharGen", "editInShipDesigner"] as const;
/** What the bridge tells the pop-up as it happens. */
const TOLD = ["onCharGenReturned", "onShipReturned"] as const;
type Asked = (typeof ASKED)[number];
type Told = (typeof TOLD)[number];
export type AppFiles = Pick<TravellerBridge, Asked | Told>;
interface Ask { id: number; what: Asked; args: unknown[] }
interface Answer { id: number; value?: unknown; error?: string }

/** In the pop-up's address: the bridge has the app to ask. */
export const APP_PARAM = "app=1";

let relay: AppFiles | null = null;

/** The app, whichever way it is reached; undefined in a plain browser. */
export function appFiles(): AppFiles | undefined {
  if (window.traveller) return window.traveller;
  if (window.parent === window || new URLSearchParams(location.search).get("app") !== "1") return undefined;
  return (relay ??= askParent());
}

function askParent(): AppFiles {
  let next = 0;
  const waiting = new Map<number, { ok(value: unknown): void; no(err: Error): void }>(), hear = new Map<Told, (r: never) => void>();
  window.addEventListener("message", (e) => {
    if (e.source !== window.parent) return;
    const { appAnswer: a, appTold: t } = (e.data ?? {}) as { appAnswer?: Answer; appTold?: { what: Told; value: never } };
    if (t) hear.get(t.what)?.(t.value);
    const w = a && waiting.get(a.id);
    if (!a || !w) return;
    waiting.delete(a.id);
    if (a.error !== undefined) w.no(new Error(a.error)); else w.ok(a.value);
  });
  const ask = (what: Asked) => (...args: unknown[]) => new Promise((ok, no) => {
    const id = next++;
    waiting.set(id, { ok, no });
    window.parent.postMessage({ appAsk: { id, what, args } satisfies Ask }, "*");
  });
  return Object.fromEntries([...ASKED.map((k) => [k, ask(k)]), ...TOLD.map((k) => [k, (f: (r: never) => void) => { hear.set(k, f); }])]) as unknown as AppFiles;
}

/** On the bridge: the pop-up's asking done by the app, and what comes back passed on to it. */
export function serveApp(popUp: () => Window | null): void {
  const app = window.traveller;
  if (!app) return;
  for (const what of TOLD) app[what]?.((value) => popUp()?.postMessage({ appTold: { what, value } }, "*"));
  window.addEventListener("message", (e) => {
    const ask = (e.data as { appAsk?: Ask } | null)?.appAsk, from = popUp();
    if (!ask || !from || e.source !== from || !ASKED.includes(ask.what)) return;
    const answer = (a: Omit<Answer, "id">) => from.postMessage({ appAnswer: { id: ask.id, ...a } }, "*");
    const does = app[ask.what] as ((...args: unknown[]) => Promise<unknown>) | undefined;
    if (!does) { answer({ error: "No handler registered" }); return; }
    does(...ask.args).then((value) => answer({ value }), (err: unknown) => answer({ error: err instanceof Error ? err.message : String(err) }));
  });
}
