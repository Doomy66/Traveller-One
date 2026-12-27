/** What we have brought out of ruins we found ourselves (shared/ruins.ts), on Comms' Market: for the Scouts, or a collector on a high-tech world. */
import { RELIC_TL, relicBuyer, sellRelic } from "../shared/ruins";
import { cap, cr, esc } from "../shared/text";
import { actButton } from "./html";
import type { Dealings } from "./dealings";
import { S } from "./session";
import { written } from "./shell";

/** "" with none. */
export function relicsHtml({ g, here }: Dealings): string {
  const relics = g.ship.relics ?? [], to = relicBuyer(g, here);
  return relics.length ? `<h3>Relics</h3><table class="trade"><tr><th>What</th><th class="num">Worth</th><th></th></tr>${relics.map((r) => `<tr><td>${esc(cap(r.what))}<span class="m">from ${esc(r.from)}</span></td><td class="num">${cr(r.worth)}</td>
    <td class="num">${actButton({ label: "Sell", data: `data-relic="${esc(r.id)}"`, why: to ? null : "Nobody here to buy it", title: to ? `To ${to}` : "" }, true)}</td></tr>`).join("")}</table>
    <p class="note">The Scouts buy relics at any of their bases, and collectors on any world of Tech Level ${RELIC_TL} or more. They take up no room.</p>` : "";
}
export function wireRelics(b: HTMLElement, { here }: Dealings): void {
  b.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-relic]");
    if (!el || el.disabled) return;
    const r = sellRelic(S.game!, here, el.dataset.relic!);
    written(typeof r === "string" ? r : r.g);
  });
}
