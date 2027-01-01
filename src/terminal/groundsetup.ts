/** Combat training's other half: a practice fight on foot, set up here and fought on groundview.ts. */
import { errText, esc } from "../shared/text";
import { SHIP } from "../shared/ship";
import { armouryTons, issue } from "../shared/ground/locker";
import { fightingWorth, trained } from "../shared/ground/people";
import { autoKits, canGo, FOES, objectivesOf, ourPlace, placeBuilt, placeNamed, practice, STRENGTHS, withPlans, type FoeKind, type Objective, type Place } from "../shared/ground/practice";
import { armourOf, weaponOf, type Kit } from "../shared/ground/kit";
import { PLACES } from "../shared/ground/places";
import { camerasFor, scanFor } from "../shared/ground/shipscan";
import { skillNow } from "../shared/skills";
import type { CrewMember } from "../shared/crew";
import { S } from "./session";
import { beginGround } from "./groundview";
import { actButton } from "./html";
import { kitIcons } from "./kiticons";

/** The choices, kept while the game runs. `ship`: "" for ours, a design's name, or "@" and one of the places that aren't ships, laid out by `seed`. `going`: who goes, by name; null until changed (the best six). */
const pick: { ship: string; seed: number; objective: Objective; foe: FoeKind; strength: number; count: number; arms: "fitted" | "armoury"; going: string[] | null; note: string } =
  { ship: "", seed: 1 + (Date.now() % 9999), objective: "bridge", foe: "pirates", strength: 1, count: 6, arms: "fitted", going: null, note: "" };
const MOST = 12;

const goers = () => { const all = canGo(S.crew).sort((a, b) => fightingWorth(b) - fightingWorth(a)); return { all, going: pick.going ? all.filter((m) => pick.going!.includes(m.name)) : (all.some(trained) ? all.filter(trained) : all).slice(0, 6) }; };
/** What each has for a practice at a place: as they are fitted out now, or what they would have from an armoury of a ton. */
function kitsAt(place: Place, going: readonly CrewMember[]): Map<CrewMember, Kit> {
  if (pick.arms === "armoury" && !armouryTons()) { const kits = autoKits(going, 1, SHIP.tl, place.field.aboard); return new Map(going.map((m, i) => [m, kits[i]!])); }
  const had = issue(S.game?.ship.locker, S.crew, SHIP.tl, armouryTons(), going, false, place.field.aboard).of;
  return new Map(going.map((m) => [m, had.get(m)!.kit]));
}
/** What somebody has with them, for a list of who goes. */
const kitText = (k: Kit | undefined): string => (k ? [...k.arms.map((x) => weaponOf(x.weapon).name), armourOf(k.armour)?.name ?? "no armour", ...(k.belt ? ["grav belt"] : [])].join(", ") : "");
function ground(): { place: Place | null; note: string } {
  if (!pick.ship) return ourPlace();
  if (pick.ship.startsWith("@")) return { place: placeBuilt(pick.ship.slice(1), pick.seed, SHIP.tons), note: "" };
  const p = placeNamed(pick.ship);
  return !p ? { place: null, note: "Her floor plan can't be read." } : p.fault ? { place: null, note: `Something is wrong with her floor plan: ${p.fault}.` } : { place: p, note: "" };
}

export function groundSetupHtml(): string {
  const opt = (v: string | number, label: string, on: string | number) => `<option value="${esc(String(v))}"${v === on ? " selected" : ""}>${esc(label)}</option>`;
  const where = ground(), { all, going } = goers(), tons = armouryTons(), todo = objectivesOf(where.place), what = todo.find((o) => o.id === pick.objective)!, kits = where.place ? kitsAt(where.place, going) : undefined;
  return `<p class="note">A simulation, by the book's rules for a fight on foot: our crew as they are, wounds and all, one turn each in a six-second round. Nobody is hurt, nothing is used up, and the game waits.</p>
    <fieldset><legend>Where and what for</legend>
      <label class="row">Where <select data-gs="ship">${opt("", `Our own ship, the ${SHIP.name}`, pick.ship)}${[...new Set(PLACES.map((p) => p.group))].map((g) => `<optgroup label="${esc(g)}">${PLACES.filter((p) => p.group === g).map((p) => opt(`@${p.id}`, p.name, pick.ship)).join("")}</optgroup>`).join("")}<optgroup label="Aboard a ship">${withPlans().map((n) => opt(n, n, pick.ship)).join("")}</optgroup></select></label>
      ${where.note ? `<p class="note">${esc(where.note)}</p>` : ""}
      <label class="row">Objective <select data-gs="objective">${todo.map((o) => opt(o.id, o.name, pick.objective)).join("")}</select></label>
      <p class="m">${esc(what.text)}</p>
    </fieldset>
    <fieldset><legend>Them</legend>
      <label class="row">Who they are <select data-gs="foe">${Object.entries(FOES).map(([id, f]) => opt(id, f.name, pick.foe)).join("")}</select></label>
      <p class="m">With ${esc(FOES[pick.foe].text)}.</p>
      <label class="row">How good <select data-gs="strength">${STRENGTHS.map((x) => opt(x.level, x.name, pick.strength)).join("")}</select></label>
      <label class="row">How many <input type="number" min="1" max="${MOST}" value="${pick.count}" data-gs="count" style="width:4em"></label>
    </fieldset>
    <fieldset><legend>Us</legend>
      <label class="row">Arms <select data-gs="arms">${opt("fitted", "As they are fitted out (Admin, Kit)", pick.arms)}${tons ? "" : opt("armoury", "As if we had an armoury", pick.arms)}</select></label>
      ${goersHtml(all, going, (m) => kits?.get(m))}
    </fieldset>
    ${pick.note ? `<p class="note">${esc(pick.note)}</p>` : ""}
    <p>${actButton({ label: "Start the practice", data: `data-gs-go`, why: !where.place ? "No floor plan to fight on" : !going.length ? "Nobody is going" : null })}</p>`;
}
/** The crew to pick from, each with a tick if they are going, the pictures of any special kit, their skills, and what those going carry. */
export const goersHtml = (all: readonly CrewMember[], going: readonly CrewMember[], kitOf: (m: CrewMember) => Kit | undefined, more: (m: CrewMember) => string = () => ""): string => `<ul class="ground-goers">${all.map((m) => { const kit = kitOf(m), has = [more(m), going.includes(m) ? kitText(kit) : ""].filter(Boolean).join(". "); return `<li><label><input type="checkbox" data-gs-who="${esc(m.name)}"${going.includes(m) ? " checked" : ""}> ${esc(m.name)}</label> ${kit ? kitIcons(kit) : ""} <span class="m">${esc(m.postName)} · Gun Combat ${lv(skillNow(m, "Gun Combat"))}, Melee ${lv(skillNow(m, "Melee"))}${has ? ` · ${esc(has)}` : ""}</span></li>`; }).join("")}</ul>
      <p class="m">${going.length} going.</p>`;
const lv = (n: number): string => (n < 0 ? "none" : String(n));

/** A choice changed on the sheet; true if it was one of these. */
export function groundChoice(el: HTMLInputElement | HTMLSelectElement): boolean {
  const k = el.dataset.gs, v = el.value;
  if (el.dataset.gsWho !== undefined) { const now = new Set(goers().going.map((m) => m.name)); if ((el as HTMLInputElement).checked) now.add(el.dataset.gsWho); else now.delete(el.dataset.gsWho); pick.going = [...now]; return true; }
  if (k === "ship") pick.ship = v; else if (k === "objective") pick.objective = v as Objective; else if (k === "foe") pick.foe = v as FoeKind; else if (k === "strength") pick.strength = Number(v);
  else if (k === "count") pick.count = Math.max(1, Math.min(MOST, Math.round(Number(v)) || 1)); else if (k === "arms") pick.arms = v as "fitted" | "armoury"; else return false;
  return true;
}

/** The panel beside the choices: how such a fight goes. */
export const groundHelp = (): string => `<h2>Sensors</h2><h3>A fight on foot</h3>
  <p>Everyone takes one turn a round, highest Initiative first: a Significant Action (an attack, first aid) and a Minor one (6 metres on foot, aiming, a reload), or three Minor.</p>
  <p>The deck is seen from above, or in 3D. Lit squares are what our side can see now. An enemy lost from sight stays marked where they were last seen, and a room with shooting in it shows red.</p>
  <p>Click a square to walk there, or an enemy to pick them as the target. The buttons give the odds of each attack before it is made.</p>
  <p class="note">Leave them to it and our side fights for itself. Take over again whenever you like.</p>`;

/** Begin; `shown` puts it on the page. */
export async function startGround(shown: () => void): Promise<void> {
  const where = ground(), { going } = goers();
  if (!where.place || !going.length || S.game?.ship.combat) return;
  const kits = kitsAt(where.place, going), o = objectivesOf(where.place).find((x) => x.id === pick.objective)!;
  try {
    const g = await practice({ place: where.place, objective: pick.objective, foe: pick.foe, strength: pick.strength, count: pick.count, ours: going, armoury: 0, kits: going.map((m) => kits.get(m)!), tl: SHIP.tl, seed: Date.now() % 1_000_000 });
    if (S.game) { if (pick.objective === "repel") camerasFor(g); else scanFor(g, S.game, S.crew, going, "Adjacent", g.s.dice); }
    pick.note = "";
    beginGround(g, `${o.name}: ${where.place.name}`, o.text, !pick.ship || pick.objective === "repel", () => { pick.seed++; return startGround(shown); });
  } catch (e) { pick.note = `The practice could not be set up: ${errText(e)}`; }
  shown();
}
