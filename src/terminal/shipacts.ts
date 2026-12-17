/**
 * What can be done with the ship picked at Sensors, all in one place at the top of its right-hand panel (the user's,
 * 16 December 2026: the buttons were always below the fold). The eight usual actions are always there, in the same
 * places, greyed when they can't be used, with the reasons written once beneath; what only some ships offer (a prize,
 * salvage, a lost ship, a rival, a hail to answer) is in groups of its own after them.
 */
import type { GameState } from "../shared/game";
import type { CrewMember } from "../shared/crew";
import type { Contact } from "../shared/traffic";
import { attackBlocked, noGunReaches, outgunAt } from "../shared/fights";
import { missionText } from "../shared/patrons";
import { nobodyAboard, rivalOf, RIVAL_FIRES, TOO_FAR } from "../shared/missionplay";
import { chaseNow, findOf, hailNow, hailStands, missionShip, type ActGroup } from "./contacts";
import { actButton, type Act } from "./html";
import { esc } from "../shared/text";
import { besideFind } from "../shared/pursuit";
import { shipScanBlock } from "../shared/sensing";
import { V } from "./view";

/** The ship picked at Sensors: how far off, and whether we know who she is. */
export interface Picked { c: Contact; km: number; known: boolean }

/** The eight usual actions, and why those that matter can't be used. */
function usual(g: GameState, crew: readonly CrewMember[], pick: Picked | undefined): { acts: Act[]; notes: string[] } {
  const none = "No ship picked", c = pick?.c;
  const ch = c ? chaseNow(g, c) : null, attack = c ? attackBlocked(g, c, pick!.km) : none;
  const fire = attack ?? noGunReaches(g, crew, pick!.km);
  // Adrift beside us already: nothing to intercept (playtest, 16 December 2026).
  const beside = !!c?.derelict && !besideFind(g, c.id, pick!.km), chasing = !!ch?.stage || beside, closing = ch?.next?.data.includes("closein");
  // A lost ship too far off to work on: targeted and intercepted in one (pursuit.ts interceptHer).
  const ms = c ? missionShip(g, c) : null, far = !!ms?.views?.herParts(ms.j).off?.startsWith(TOO_FAR);
  const step: Act = !ch ? { label: "Intercept", data: "", why: none }
    : ch.target ? (far ? { label: "Intercept", data: `data-herintercept="${esc(ms!.j.id)}"`, title: "Targets her and sets the intercept" } : { label: "Intercept", data: "", why: "Target her first" })
    : chasing ? { label: "Intercept", data: "", why: ch.stage === "to-range" || ch.stage === "to-meet" ? "The intercept is under way" : beside ? "We're near enough to work on her" : "We're beside her" }
    : ch.next!.why ? { ...ch.next!, label: "Intercept" } : ch.next!;
  const acts: Act[] = [
    ch?.target ? { ...ch.target, title: "Her course from now on is fixed, and she stays in our list" } : { label: "Target her", data: "", why: ch ? "She's our target already" : none },
    step,
    closing ? { ...ch!.next!, title: !c || c.derelict || nobodyAboard(g, c.id) ? "To a kilometre off" : "To a kilometre off. She may not like it, and hail us" } : { label: "Close in", data: "", why: !ch ? none
      : ch.stage === "closing" ? "Closing in now" : ch.stage === "close" ? "We're a kilometre off her already" : ch.stage === "hailed" ? "Answer her hail first" : beside ? "We're near enough to work on her" : "Once we keep station on her" },
    ch?.off ? { ...ch.off, title: "Setting any other course gives her up too" } : { label: "Break off the chase", data: "", why: ch ? "We aren't chasing her" : none },
    { label: "Hail", data: c ? `data-hail="${esc(c.id)}"` : "", why: c ? null : none },
    { label: "Detailed scan", data: c ? `data-shipscan="${esc(c.id)}"` : "", why: c ? shipScanBlock(g, c, pick!.km) : none,
      title: "Routine (6+) Electronics (sensors), 1D × 10 minutes: shows who she is, her class and her weapons, and on an Effect of 6+ her cargo and crew" },
    { label: "Order her to heave to", data: `data-attack="demand"`, why: attack, title: "A merchant may heave to, or run" },
    { label: "Open fire", data: `data-attack="fire"`, why: fire, danger: true,
      title: "Without warning she can take no actions in the first round. A patrol fights, and arrests; attacking a lawful ship is piracy. A ship running dark with no reason to may be a pirate, and fair game" },
  ];
  // Why not, where it isn't plain from the buttons themselves.
  const notes = !c ? ["Click a ship on the plot, or in the list."]
    : [...(step.why && !chasing ? [`No intercept. ${step.why}.`] : []), ...(attack ? [`No attack. ${attack}.`] : [])];
  return { acts, notes };
}

/** A rival searcher (missionplay.ts warnOffRival): warned or threatened off the search, once. */
function rivalActs(g: GameState, crew: readonly CrewMember[], { c, km }: Picked): ActGroup | null {
  const rv = rivalOf(g, c.id)?.r.rival;
  if (!rv) return null;
  if (rv.covered.some((k) => k <= -2)) return rv.covered.includes(-3) ? { title: "Rival searcher", acts: [], note: "She won't be warned off the search." } : null;
  const fires = RIVAL_FIRES[rv.kind], o = outgunAt(g, crew, c, km);
  return { title: "Rival searcher", acts: [
    { label: "Warn her off the search", data: `data-warn="warn"`, title: `Persuade (INT or SOC), ${rv.kind === "jumper" ? "Average (8+)" : "Difficult (10+)"}; if it works she leaves the search` },
    { label: "Threaten her", data: `data-warn="threaten"`, title: `Persuade (STR or SOC), Very Difficult (12+), so it seldom works${fires === null ? ", and a company ship won't fight over it" : `; if not, she opens fire on 2D ${fires}+, or ignores us`}` },
  ], note: `${o > 0 ? `We outgun her two to one here: DM+1 to threaten her${fires === null ? "" : ", DM−1 on her roll to fire"}. ` : o < 0 ? `She outguns us two to one here: DM−1 to threaten her${fires === null ? "" : ", DM+1 on her roll to fire"}. ` : ""}One try, either way: after that she won't hear another word.` };
}

/** A mission's lost ship: her crew, her cargo, a prize crew, and mending her (at Engineering). */
function lostActs(g: GameState, c: Contact): ActGroup | null {
  const m = missionShip(g, c), parts = m?.views?.herParts(m.j);
  if (!m || !parts) return null;
  // Our reminder that she can be mended (the user's, 16 December 2026): it only opens Engineering.
  const acts = [...parts.acts, ...(m.repair ? [{ label: "Repair her", data: `data-goto="engineering"`, why: m.repair.why, title: "Opens Engineering, where her damage is mended" }] : [])];
  if (!acts.length) return null;
  // Each reason once; one that holds only some of them back says which.
  const held = acts.filter((a) => a.why), whys = [...new Set(held.map((a) => a.why!))];
  return { title: "Lost ship", acts, note: whys.map((w) => `${whys.length === 1 && held.length === acts.length ? "" : `${held.filter((a) => a.why === w).map((a) => a.label).join(", ")}: `}${w}.`).join(" ") || undefined };
}

const grid = (acts: readonly Act[]) => `<div class="act-grid">${acts.map((a) => actButton(a, false, true)).join("")}</div>`;

/** The actions block for the right-hand panel: the usual eight, the answer to our last hail, then what this ship offers. */
export function shipActsHtml(g: GameState, crew: readonly CrewMember[], pick: Picked | undefined): string {
  const { acts, notes } = usual(g, crew, pick), hail = hailNow(g);
  const groups: (ActGroup & { words?: string })[] = [hail, ...(pick ? [findOf(g, pick.c, pick.km)?.group, lostActs(g, pick.c), rivalActs(g, crew, pick)] : [])].filter((x): x is ActGroup => !!x);
  return `<div class="ship-acts"><h3 class="top">Actions${pick ? `: ${pick.known ? esc(pick.c.name) : "unidentified ship"}` : ""}</h3>
    ${grid(acts)}
    ${notes.length ? `<p class="m">${notes.map(esc).join(" ")}</p>` : ""}
    ${pick && V.sensorsHail?.id === pick.c.id && V.sensorsHail.when === hailStands(pick.c) ? `<p class="hail-answer">${esc(V.sensorsHail.text)}</p>` : ""}
    ${groups.map((x) => `<div class="special"><h3>${esc(x.title)}</h3>${x.words ? `<p>${esc(x.words)}</p>` : ""}${x.acts.length ? grid(x.acts) : ""}${x.note ? `<p class="m">${esc(x.note)}${/[.!?]$/.test(x.note) ? "" : "."}</p>` : ""}</div>`).join("")}</div>`;
}

/** What there is to read of a chase, a find or a mission's ship, for the strip along the bottom: no buttons. */
export function shipNotesHtml(g: GameState, { c, km }: Picked): string {
  const m = missionShip(g, c), f = findOf(g, c, km), ch = chaseNow(g, c);
  return `${m || f ? `<div class="cblock">${m ? `<h3>${esc(m.title)}</h3><p class="mission-note">${esc(missionText(m.j))}.</p>${m.views?.herParts(m.j).notes ?? ""}<p class="m">${m.full}</p>` : ""}${f?.html ?? ""}</div>` : ""}
    <div class="cblock"><h3>Chase</h3>${ch.before}${ch.after}</div>`;
}
