/**
 * Pieces of a page the stations share: text made safe for it, panels, buying by the ton, folds and links kept working
 * as a panel is drawn again.
 */
import { esc, cr, errText } from "../shared/text";
import { NEXUS_BULK_TONS } from "../shared/ports";

/**
 * A button for something that can be done: what it says, what it does (the data attribute its station listens for),
 * and why it can't be pressed now, if it can't. `title`: what it comes to, on hover.
 */
export interface Act { label: string; data: string; why?: string | null; title?: string; danger?: boolean }

/** An action's button: `small`, or the big kind. `quiet`: its reason is written elsewhere, not under it (whynot.ts). */
export function actButton(a: Act, small = false, quiet = false): string {
  const tip = a.why ?? a.title;
  return `<button type="button" class="${small ? "small" : "act"}${a.danger ? " danger" : ""}" ${a.data}${a.why ? " disabled" : ""}${tip ? ` title="${esc(tip)}"` : ""}${quiet ? " data-quiet" : ""}>${a.label}</button>`;
}

export function sidePanel(title: string, html: string): HTMLElement {
  const side = document.createElement("aside");
  side.className = "side";
  side.innerHTML = `<h2>${title}</h2>${html}`;
  return side;
}

/** A station with a map: the map's place, and the panel beside it. */
export function viewAndSide(host: HTMLElement): { view: HTMLElement; side: HTMLElement } {
  const view = document.createElement("section"), side = document.createElement("aside");
  view.className = "view";
  side.className = "side";
  host.append(view, side);
  return { view, side };
}

/** Clicks on a panel's buttons, those that can be pressed: `act` gets the button and its data attributes. */
export function onButton(root: HTMLElement, act: (el: HTMLButtonElement, set: DOMStringMap) => void, sel = "button"): void {
  root.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>(sel);
    if (el && !el.disabled) act(el, el.dataset);
  });
}

/** The goods sliders on a panel: each one's Buy button says how much and what it costs. */
export const wireSliders = (root: HTMLElement): void =>
  root.addEventListener("input", (e) => { const el = e.target as HTMLInputElement; if (el.dataset.price) updateBuyLabel(el); });

/** The app was started before what was asked of it was added (its main process has no such handler). */
export const noHandler = (err: unknown): boolean => /No handler registered/.test(String(err));

/** Why the app could not do `what` ("open Char-Gen"), in words. `lacks`: what an app started before it was added predates. */
export const appError = (what: string, err: unknown, lacks = "it"): string =>
  noHandler(err) ? `Could not ${what}: restart TravellerOne (this window predates ${lacks}) and try again.` : `Could not ${what}: ${errText(err)}`;

/** Whether a key pressed is being typed into a box: not a slider or a tick box, which take no letters. */
export function typing(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t?.tagName) return false;
  if (t.tagName === "INPUT") return !/^(range|checkbox|radio|button)$/.test((t as HTMLInputElement).type);
  return t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName);
}

export function body(html: string): HTMLElement {
  const b = document.createElement("section");
  b.className = "panel-body";
  b.innerHTML = html;
  return b;
}

/** A file of text, downloaded: in a plain browser, or an app started before saving there was added. */
export function downloadText(text: string, name: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** "Buy 58 t · Cr26,100": a Buy (or Sell) button's words, saying how much and what it costs (or fetches). */
export function buyLabel(tons: number, perTon: number, verb = "Buy"): string {
  return tons > 0 ? `${verb} ${Math.round(tons * 10) / 10} t · ${cr(tons * perTon)}` : verb;
}

/** A slider for how many tons of a good to buy (`attr` names its good), up to what the ship can take; starting there. */
export function tonsSlider(attr: string, d66: number, can: number, perTon: number, bulk?: number): string {
  return `<input type="range" class="slider" min="1" max="${Math.max(1, can)}" step="1" value="${Math.max(1, can)}" data-${attr}="${d66}" data-price="${perTon}"${bulk ? ` data-bulk="${bulk}"` : ""} ${can < 1 ? "disabled" : ""}><output>${Math.max(can, 0)}</output>`;
}

/** A ton's price for a buy of `tons`: a trade nexus's bulk price over 100 tons (ports.ts nexusBulkDM), as buy() charges it. */
export const perTonFor = (tons: number, price: number, bulk?: number): number => (bulk && tons > NEXUS_BULK_TONS ? bulk : price);

/** A slider moved: its number beside it, and the Buy button after it saying how much and what it costs. */
export function updateBuyLabel(el: HTMLInputElement): void {
  if (el.nextElementSibling?.tagName === "OUTPUT") el.nextElementSibling.textContent = el.value;
  let btn = el.nextElementSibling;
  while (btn && btn.tagName !== "BUTTON") btn = btn.nextElementSibling;
  const tons = Number(el.value), bulk = el.dataset.bulk ? Number(el.dataset.bulk) : undefined;
  if (btn) btn.textContent = buyLabel(tons, perTonFor(tons, Number(el.dataset.price), bulk), el.dataset.verb);
}

/** "How this works" folds left open (by the start of what they say), kept open when their panel is drawn again. */
const openHow = new Set<string>();

export function keepHowOpen(root: HTMLElement): void {
  for (const d of root.querySelectorAll<HTMLDetailsElement>("details.how:not([data-kept])")) {
    d.dataset.kept = "1";
    const key = (d.querySelector(".note")?.textContent ?? "").slice(0, 60);
    if (openHow.has(key)) d.open = true;
    d.addEventListener("toggle", () => { if (d.open) openHow.add(key); else openHow.delete(key); });
  }
}

/** A sum as typed: thousands separators dropped, a decimal point kept (the corners run: "1.7" was read as 17). NaN if it is none. */
export function readMoney(t: string): number {
  const neg = t.trim().startsWith("-"), d = t.replace(/[^0-9.]/g, "");
  return /[0-9]/.test(d) ? (neg ? -1 : 1) * Number(d) : NaN;
}

/**
 * A box for a sum of credits, shown with thousands separators (1,173,334) as it is typed:
 * anything but the digits (and a leading minus) is ignored, and the caret stays after the
 * same digit. `commit` gets the whole number when the box is changed.
 */
export function moneyInput(box: HTMLInputElement, commit: (v: number) => void): void {
  const was = box.value;
  box.addEventListener("input", () => {
    const at = box.selectionStart ?? box.value.length;
    const digitsBefore = box.value.slice(0, at).replace(/[^0-9]/g, "").length;
    const v = readMoney(box.value);
    if (!Number.isFinite(v) || box.value.includes(".")) return;
    box.value = v.toLocaleString();
    let i = 0, seen = 0;
    while (i < box.value.length && seen < digitsBefore) { if (/[0-9]/.test(box.value[i]!)) seen++; i++; }
    box.setSelectionRange(i, i);
  });
  box.addEventListener("change", () => {
    const v = readMoney(box.value);
    // What can't be read goes back to what it was, so it doesn't look taken.
    if (Number.isFinite(v)) commit(Math.round(v)); else box.value = was;
  });
}

/** The figures that move on their own (data-live spans). */
const LIVE = /(<span[^>]*data-live="[^"]*"[^>]*>)[^<]*(<\/span>)/g, LIVE_VALUE = /<span[^>]*data-live="([^"]*)"[^>]*>([^<]*)<\/span>/g;

/** Each panel's last drawing, its moving figures taken out. */
const drawn = new WeakMap<HTMLElement, string>();

/**
 * A panel drawn again: in full when what it shows has changed, else only its moving figures (ranges, bearing) written
 * in place, so buttons, tooltips and focus survive and a click mid-update isn't lost. True if it was drawn in full.
 */
export function writeLive(el: HTMLElement, html: string): boolean {
  const shape = html.replace(LIVE, "$1$2");
  if (shape === drawn.get(el) && el.firstChild) {
    for (const m of html.matchAll(LIVE_VALUE)) {
      const x = el.querySelector(`[data-live="${m[1]}"]`);
      if (x && x.textContent !== m[2]) x.textContent = m[2]!;
    }
    return false;
  }
  drawn.set(el, shape);
  el.innerHTML = html;
  return true;
}

/** A map's zoom slider: its box, the slider (0 to 1000), and the figure beside it. */
export function zoomSlider(host: HTMLElement, cls = ""): { box: HTMLElement; slider: HTMLInputElement; times: HTMLOutputElement } {
  const box = document.createElement("label");
  box.className = `map-zoom-ctl${cls}`;
  box.innerHTML = `Zoom <input type="range" min="0" max="1000" step="1" aria-label="Zoom"> <output></output>`;
  host.append(box);
  return { box, slider: box.querySelector("input")!, times: box.querySelector("output")! };
}

/** Asked before we open fire on a ship whose crew have surrendered. `known`: the law has the attack on her on record (law.ts worseFor). */
export const confirmSink = (name: string, known = false): boolean => confirm(`Open fire on the ${name} where she lies? Her crew have surrendered, and nobody aboard will live.${known ? " The attack on her is known, and the law will count her as destroyed (circumstances DM+4): that can bring hunters." : ""}`);
