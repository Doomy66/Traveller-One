/**
 * The fight at Sensors: its screen while it lasts, what came of it, and the last one's log.
 */
import { esc, plural } from "../shared/text";
import type { GameState } from "../shared/game";
import { S } from "./session";
import { content, current, show, written } from "./shell";
import { chooseFoot } from "./boardview";
import { confirmSink } from "./html";
import { outcomeText, type CombatState } from "../shared/combat/engine";
import { fightLine, mountCombat, type CombatView } from "./combatview";
import { hushCrew, combatAct, hushHand, combatActions, spareHer } from "../shared/combat/game";
import { scuttleHer, scuttleWanted, nobodyAboard } from "../shared/missionplay";
import { standDown, bystanders } from "../shared/fights";
import { cameOf } from "../shared/shiplog";
import { writeGame } from "../shared/store";

/** What came of the last fight, for Sensors > Local, and where it was (gone once we leave, as its wrecks are). */
let fightResult: { title: string; lines: string[]; at?: string } | null = null;

/** What came of the last fight, unless its system has been left (a year-long run: a week-old one still showed at another world). */
export function lastResult(): typeof fightResult {
  if (fightResult?.at && (fightResult.at !== S.game!.at || S.game!.ship.jump)) fightResult = null;
  return fightResult;
}

/** OK: it has been read. */
export function dropResult(): void { fightResult = null; }

/** The last fight's log (standDown keeps it), drawn as the fight drew it. */
export function lastFightHtml(g: GameState): string {
  const f = g.ship.lastFight;
  if (!f) return `<p class="note">No fight yet: the next one's log is kept here once it ends.</p>`;
  const names = new Map(Object.entries(f.names));
  return `<h3 class="top">${esc(f.title)}${f.training ? " (training)" : ""} <span class="m">${esc(f.date)}</span></h3>
    <div class="combat-log last-fight">${f.log.map((l) => fightLine(l, names)).join("")}</div>`;
}

/** The fight's screen, kept while it lasts (combatview.ts): put back on each redraw, never rebuilt. */
let combatUi: CombatView | null = null;

/** The fight stood down: what came of it (loot, damage, wounds, a wreck or a prize waiting), from the lines it adds to the log, kept for Local until OK. */
function leaveFight(): void {
  dropFight();
  const before = S.game!, c = before.ship.combat, stood = standDown(before, S.crew, S.universe!), after = stood.g;
  const crew = stood.crew !== S.crew ? (S.crew = stood.crew) : undefined;
  if (c?.training) {
    const how: Record<string, string> = { "pirates destroyed": "was destroyed", "pirates disabled": "was disabled", "pirates fled": "broke off", yielded: "struck", escaped: "lost us", taken: "was taken" };
    fightResult = { title: `Combat training: ${c.outcome ? outcomeText(c) : "called off"}`, lines: [...(c.fallen ?? []).map((f) => `${f.ship.name} (${f.ship.type}) ${how[f.outcome] ?? "left the fight"}.`),
      `${plural(c.round, "round")}. A simulation: the ship, the crew, the money and the clock are as they were.`] };
    writeGame(after);
    return;
  }
  cameThrough(c?.outcome ? outcomeText(c) : "The fight is over", before, after);
  writeGame(after, crew);
}
/** What a fight came to, from the lines it added to the log, for Local to show until OK. */
export function cameThrough(title: string, before: GameState, after: GameState): void {
  // The outcome's own log line is the box's title (with the fight's length): kept once, as the title.
  const { lines } = cameOf(before, after), own = lines.find((l) => l.startsWith(title));
  fightResult = lines.length ? { title: own ?? title, lines: lines.filter((l) => l !== own), at: after.at } : null;
}

/** The fight's screen, in the station's place while there is one. */
export function showFight(fight: CombatState): void {
  combatUi ??= mountCombat(
    // Surrender asks first, as opening fire without warning does (the user's, 17 December 2026).
    // So does killing a crew that has surrendered (playtest, 17 December 2026).
    (id) => {
      if (id === "foot") { chooseFoot(S.game!.ship.combat!); show(current); return; }
      void ((id !== "surrender" || confirm(`Surrender? ${combatActions(S.game!.ship.combat!).find((a) => a.id === id)?.detail ?? ""}.`)) && (id !== "scuttle" || confirmSink(S.game!.ship.combat!.ships.pirate.name)) && written(id.startsWith("hush:") ? hushCrew(S.game!, id.slice(5) as "pay" | "threat", S.crew) : id.startsWith("spare:") ? spareHer(S.game!, id === "spare:job") : id === "scuttle" || id === "scuttle:off" ? scuttleHer(S.game!, id === "scuttle:off") : combatAct(S.game!, id)));
    },
    leaveFight,
    () => bystanders(S.game!, S.crew, S.universe!),
    () => S.game!.ship.credits,
    () => ({ pay: hushHand(S.crew, "pay")?.text ?? "nobody aboard (−3)", threat: hushHand(S.crew, "threat")?.text ?? "nobody aboard (−3)" }),
    () => { const p = scuttleWanted(S.game!); return p ? { by: p.who, prize: p.mission.target?.goal === "pirate", but: !!p.mission.target?.murder } : null; },
    // Fought before this was stopped: a mission's lost ship with nobody aboard, who can't report anything.
    () => { const c = S.game!.ship.combat; return c?.contact ? nobodyAboard(S.game!, c.contact) : null; },
  );
  content.append(combatUi.view, combatUi.side);
  combatUi.update(fight, combatActions(fight));
}

/** No fight: its screen goes. */
export function dropFight(): void {
  combatUi?.dispose();
  combatUi = null;
}
