/**
 * The Belt tab's parts: the site the ship is at, and the belt's log.
 */
import { esc } from "../shared/text";
import type { GameState } from "../shared/game";
import { sitePilotHtml } from "./prospectview";
import { S } from "./session";
import { kitOf, mineHere } from "../shared/prospect";
import { SHIP } from "../shared/ship";
import { cargoTons } from "../shared/trade/market";
import { showMessage } from "./shell";
import { holdsShip, busyText, doing } from "../shared/tasks";
import { endTaskNow } from "../shared/fastforward";
import { writeGame } from "../shared/store";

/** The site the ship is holding at (prospect.ts), on Sensors' Belt tab: survey, mining and the hold. */
export function siteHtmlNow(g: GameState): string {
  if (g.ship.trip) return "";
  return sitePilotHtml(g, S.crew, kitOf(g, S.crew), SHIP.cargoCapacity - cargoTons(g),
    holdsShip(g) && !(g.ship.busy?.tasks ?? []).some((t) => t.prospect) ? busyText(g) : null);
}

/** Its buttons: a day's mining, or until the hold is full; stopping it. */
export function wireSite(side: HTMLElement): void {
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-mine]")) b.addEventListener("click", () => {
    const r = mineHere(S.game!, S.crew, Number(b.dataset.mine));
    if (typeof r === "string") showMessage(r); else if (r) writeGame(r);
  });
  side.querySelector<HTMLInputElement>("#leave-common")?.addEventListener("change", (e) => {
    const { keepCommon: _k, ...ship } = S.game!.ship;
    writeGame({ ...S.game!, ship: (e.target as HTMLInputElement).checked ? ship : { ...ship, keepCommon: true } });
  });
  side.querySelector<HTMLInputElement>("#leave-uncommon")?.addEventListener("change", (e) => {
    const { leaveUncommon: _u, ...ship } = S.game!.ship;
    writeGame({ ...S.game!, ship: (e.target as HTMLInputElement).checked ? { ...ship, leaveUncommon: true } : ship });
  });
  side.querySelector<HTMLButtonElement>("#mine-stop")?.addEventListener("click", () => {
    if (doing(S.game!, "mine")) writeGame(endTaskNow(S.game!, "mine", () => ""));
  });
}

/**
 * The belt's log, one line an event (the user's, 10 December 2026: a line for every roll of every day couldn't be
 * followed): a mining run, a scan, a prospecting, each said short, its dice behind a click on it.
 */
export function beltLogHtml(g: GameState, belt: string): string {
  // Only the belt's own work: a main-world belt shares the system's name, which most of the log mentions. A mining run's
  // day-by-day checks follow its line (the log is newest first), and go with it.
  const checks = /^\S+ (Mining drones|Laser drill|Closing in on the rock)/, work = /for sites|along the belt|Prospecting |[Mm]ining /;
  const events: { line: string; rolls: string[] }[] = [];
  let ours = false;
  for (const l of g.ship.log ?? []) {
    if (l.includes(belt) && work.test(l)) { ours = true; if (events.length >= 25) break; events.push({ line: l, rolls: [] }); }
    else if (checks.test(l)) { if (ours) events[events.length - 1]!.rolls.push(l.replace(/^\S+ /, "")); }
    else ours = false;
  }
  // "Macene Belt field 4" is "field 4" here: the panel is the belt's.
  const local = (t: string) => t.split(`${belt} Belt field`).join("field");
  const short = (t: string, rolls: string[]): string => {
    // A mining run: "20 hours 34 minutes mining Site E, Macene Belt field 4: 25.9 t: 1 t Radioactives, 24.9 t Crystals &
    // Gems; 148.1 t of Common Ore left on the rock (Site E is mined out)."
    const mine = /^(.+?) mining (.+?), [^:]+: (.+?)(?:; [\d.]+ t of .+? left on the rock)?(?: \((.+)\))?\.$/.exec(t);
    if (mine) {
      const [, time, site, ore, why] = mine, rich = ore!.replace(/^([\d.]+ t): (.+)$/, "$1 ($2)");
      return `Mined ${site}, ${time}: ${rich}${why ? `; ${why.replace(`${site} is `, "")}` : ""}.`;
    }
    // A check and what came of it: "What (who): 2D … vs 8+, success (Effect +1): the result; more."
    const chk = /^(.+?): (2D .+? vs \d+\+, [^:]+?): (.+)$/.exec(t);
    if (chk) {
      rolls.unshift(`${chk[2]}.`);
      // A prospecting's Effect is on its own line in the dice: "found field 4, 0.02 AU from …, Effect +1 → DM+2 to its scan".
      const [first, ...more] = chk[3]!.replace(/\.$/, "").replace(/, (Effect [^;]*? to its scan)/, (_m, e: string) => { rolls.push(`${e}.`); return ""; }).split("; ");
      if (more.length) rolls.push(`${more.join("; ")}.`);
      return `${chk[1]}: ${first}.`;
    }
    return t;
  };
  const items = events.map(({ line, rolls }) => {
    const m = /^(\S+) (.*)$/.exec(line), date = m?.[1] ?? "", all = [...rolls].reverse(), text = local(short(m?.[2] ?? line, all));
    const head = `<span class="m">${esc(date)}</span> ${esc(text)}`;
    return all.length ? `<li><details><summary>${head}</summary><ul class="rolls">${all.map((r) => `<li>${esc(local(r))}</li>`).join("")}</ul></details></li>` : `<li>${head}</li>`;
  });
  return `<h3>Log</h3>${items.length ? `<ol class="log belt-log">${items.join("")}</ol><p class="note">Newest first; click a line for its dice. The full log is in Admin.</p>` : `<p class="note">Nothing yet at ${esc(belt)}.</p>`}`;
}
