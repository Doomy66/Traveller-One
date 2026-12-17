/**
 * Stolen goods on Comms (trade/stolen.ts): their mark, and the buttons to have them cleaned or hand them in, for the
 * hold and the black market.
 */
import { cr, esc } from "../shared/text";
import { cantAfford } from "../shared/trade/market";
import { cleanCost, cleanGoods, handIn, handInPay, type Goods } from "../shared/trade/stolen";
import { S } from "./session";
import { written } from "./shell";
import type { Dealings } from "./dealings";

export const STOLEN_ICON = `<span title="Stolen: looted from a ship">🏴‍☠️</span>`;

/** Clean and Hand in for lot `i` of the hold, where either can be done. */
export function stolenButtons(d: Dealings, l: Goods, i: number): string {
  const { g, u, here, inspected } = d;
  const cost = cleanCost(g, u, here, S.crew, l), pay = handInPay(g, u, here, S.crew, l);
  const btn = (attr: string, label: string, title: string, why: string | null | undefined) =>
    `<button type="button" class="small" ${attr}="${i}" ${why ? "disabled " : ""}title="${esc(why || title)}">${label}</button>`;
  return (cost === null ? "" : btn("data-clean", `Clean · ${cr(cost)}`, "The black market gives it new papers: it sells like any other after", inspected || cantAfford(g, cost)))
    + (pay === null ? "" : btn("data-handin", `Hand in · +${cr(pay)}`, "Hand it in as lost property, for the reward", inspected));
}

/** The stolen goods aboard that are ours to deal with, for the black market's panel: "" if none. */
export function stolenHtml(d: Dealings): string {
  const { g, u } = d;
  const rows = g.ship.hold.map((l, i) => (l.kind === "goods" && l.stolen && !l.mission
    ? `<tr><td>${STOLEN_ICON} ${esc(l.name)}<span class="m">from ${esc(u.byHex.get(l.from)?.name ?? l.from)}, ${l.bought}</span></td><td class="num">${l.tons}</td><td class="num">${stolenButtons(d, l, i)}</td></tr>` : "")).join("");
  return rows ? `<h3>Stolen goods aboard</h3><table class="trade"><tr><th>Lot</th><th class="num">Tons</th><th></th></tr>${rows}</table>
    <p class="note">A black market contact cleans them for 10% of their market value, and then they sell on the open market. A corsair base or a Law Level 0 world buys them as they are.</p>` : "";
}

/** The Clean and Hand in buttons, wherever they are drawn. */
export function wireStolen(b: HTMLElement, d: Dealings): void {
  b.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-clean], button[data-handin]");
    if (!el || el.disabled) return;
    const { u, here } = d, { clean, handin } = el.dataset;
    written(clean !== undefined ? cleanGoods(S.game!, u, here, S.crew, Number(clean)) : handIn(S.game!, u, here, S.crew, Number(handin)));
  });
}
