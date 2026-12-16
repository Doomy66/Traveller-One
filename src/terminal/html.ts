/**
 * Pieces of a page the stations share: text made safe for it, panels, buying by the ton, folds and links kept working
 * as a panel is drawn again.
 */
import { NEXUS_BULK_TONS } from "../shared/ports";

// A function, not a const, so the header can use it before this line runs.
export function esc(t: string): string {
  return t.replace(/[&<>"]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;"));
}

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

export function body(html: string): HTMLElement {
  const b = document.createElement("section");
  b.className = "panel-body";
  b.innerHTML = html;
  return b;
}

/** An error's words, for showMessage. */
export const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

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
  return tons > 0 ? `${verb} ${Math.round(tons * 10) / 10} t · Cr${Math.round(tons * perTon).toLocaleString()}` : verb;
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

/**
 * A box for a sum of credits, shown with thousands separators (1,173,334) as it is typed:
 * anything but the digits (and a leading minus) is ignored, and the caret stays after the
 * same digit. `commit` gets the whole number when the box is changed.
 */
export function moneyInput(box: HTMLInputElement, commit: (v: number) => void): void {
  const read = (t: string) => { const neg = t.trim().startsWith("-"), d = t.replace(/[^0-9]/g, ""); return d ? (neg ? -1 : 1) * Number(d) : NaN; };
  box.addEventListener("input", () => {
    const at = box.selectionStart ?? box.value.length;
    const digitsBefore = box.value.slice(0, at).replace(/[^0-9]/g, "").length;
    const v = read(box.value);
    if (!Number.isFinite(v)) return;
    box.value = v.toLocaleString();
    let i = 0, seen = 0;
    while (i < box.value.length && seen < digitsBefore) { if (/[0-9]/.test(box.value[i]!)) seen++; i++; }
    box.setSelectionRange(i, i);
  });
  box.addEventListener("change", () => {
    const v = read(box.value);
    if (Number.isFinite(v)) commit(Math.round(v));
  });
}
