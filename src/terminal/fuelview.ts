/**
 * Fuel and the starport's services on the page: the buttons that take it on, what a port lacks, and its prices.
 */
import { type GameState } from "../shared/game";
import { type World } from "../shared/universe";
import { periodOf, periodEnd } from "../shared/calendar";
import { portFeature, portEvent, type PortEffects } from "../shared/ports";
import { esc } from "../shared/text";
import { takeFuel, type FuelOption } from "../shared/refuel";
import { S } from "./session";
import { writeGame } from "../shared/store";

/** ", 40 t of it unrefined" when there is any. */
export function fuelSplit(g: GameState): string {
  const raw = Math.min(g.ship.fuel, g.ship.unrefined ?? 0);
  return raw > 0.5 ? `, ${Math.round(raw)} t of it unrefined` : "";
}

/** What a port short of a service (ports.ts, a feature) means for one of its class's: " but none to sell", or "". */
export function lackNote(w: World, what: "fuel" | "shipyard" | "repairs"): string {
  const lacks = portFeature(w)?.lacks;
  const note = what === "fuel" ? (lacks === "fuel" ? "but none to sell" : lacks === "refined" ? "but only unrefined" : "")
    : what === "shipyard" ? (lacks === "shipyard" ? "but none here" : "")
    : lacks === "repairs" ? (w.profile.starport === "D" ? "but none here" : "but the hull only") : "";
  return note ? ` <span class="loss">${note} (short of a service)</span>` : "";
}

/** A port's dearer or cheaper stores and yard work, and a missing service (ports.ts), for Engineering; "" if none. */
export function portPricesNote(fx: PortEffects): string {
  const pct = (k: number) => `${Math.round(Math.abs(k - 1) * 100)}% ${k > 1 ? "dearer" : "cheaper"}`;
  const parts = [fx.stores !== 1 ? `fuel and spare parts ${pct(fx.stores)}` : "", fx.yard !== 1 ? `yard work and spare parts ${pct(fx.yard)}` : "",
    fx.lacks ? { shipyard: "no shipyard", refined: "no refined fuel", repairs: "fewer repairs than its class", fuel: "no fuel" }[fx.lacks] : ""].filter(Boolean);
  if (!parts.length) return "";
  const why = [fx.feature?.name, fx.event?.name].filter(Boolean).join("; ");
  return `<p class="${fx.stores > 1 || fx.yard > 1 || fx.lacks ? "soon" : "gain"}">This port: ${parts.join(", ")} (${esc(why)}).</p>`;
}

/**
 * A port's feature, and the event there this period if `event` (ports.ts): for Comms, and the port's details. The
 * feature is in the navigation databases; the event is known there, or from a rumour.
 */
export function portLines(w: World, g: GameState, event: boolean): string {
  const f = portFeature(w), period = periodOf(g.date), e = event ? portEvent(w, period) : null;
  const until = periodEnd(g.date, period);
  return [f ? `<p class="port-feature"><b>${esc(f.name)}</b> <span class="m">${esc(f.text)}.</span></p>` : "",
    e ? `<p class="port-event"><b>${esc(e.name)}</b>, until ${until} <span class="m">${esc(e.text)}.</span></p>` : ""].join("");
}

/** Buttons for what can be done about fuel. */
export function fuelButtons(opts: readonly FuelOption[]): string {
  return opts.map((o, i) => o.blocked
    ? `<button type="button" class="act" disabled>${esc(o.label)}: ${esc(o.blocked)}</button>`
    : `<button type="button" class="act" data-fuel="${i}">${esc(o.label)} · ${esc(o.timeText)}</button>`).join("");
}

/** Start a fuel option: paid for now, the fuel in the tanks when the task ends. */
export function wireFuel(root: HTMLElement, opts: readonly FuelOption[]): void {
  for (const btn of root.querySelectorAll<HTMLButtonElement>("button[data-fuel]")) {
    btn.addEventListener("click", () => {
      const o = opts[Number(btn.dataset.fuel)];
      if (!o) return;
      const next = takeFuel(S.game!, S.crew, o);
      if (next) writeGame(next);
    });
  }
}
