/**
 * Training fights against ships of the captain's choosing, from Sensors.
 */
import { foeOf, type FoeId } from "../shared/combat/foes";
import { startTraining, type Training } from "../shared/combat/game";
import { esc, plural } from "../shared/text";
import { DESIGNS, SHIP } from "../shared/ship";
import { BAND_NAME, type Band, BANDS } from "../shared/distance";
import { S } from "./session";
import { switchTo } from "./shell";
import { startFight } from "../shared/fights";
import { writeGame } from "../shared/store";
import { groundChoice, groundSetupHtml, startGround } from "./groundsetup";

/** Combat training's choices (Sensors): who they are, how it starts, the range, their crews and their ships. Kept while the game runs. */
const TRAIN_FOES: [FoeId, string][] = [["pirates", "Pirates"], ["vargr", "Vargr corsairs"], ["raiders", "Raiders"], ["zhodani", "A Zhodani patrol"],
  ["swordWorlds", "A Sword Worlds patrol"], ["rebels", "Rebels"], ["terrorists", "Terrorists"], ["patrol", "The system patrol"], ["hunters", "Pirate hunters"],
  ["merchant", "A merchant: runs, and yields when hurt"]];

const trainPick: { foe: FoeId; start: Training["start"]; range: string; chosen: boolean; rows: { design: string; count: number }[]; group: "" | "force" | "none"; tier: number; skill: string } =
  { foe: "pirates", start: "hail", range: "", chosen: false, rows: [{ design: "Free Trader", count: 1 }], group: "", tier: 0, skill: "" };

/** A fight between ships, or one on foot aboard one (groundsetup.ts). */
let foot = false;
export const onFoot = (): boolean => foot;

/** The Combat training sheet (Sensors): drawn when something on it changes, not on the panel's timer. */
export function trainingHtml(): string {
  return `<h3 class="top">Combat training</h3>
    <p><label class="inline"><input type="radio" name="tr-kind" value="ship" ${foot ? "" : "checked"}> Ship against ship</label> <label class="inline"><input type="radio" name="tr-kind" value="foot" ${foot ? "checked" : ""}> On foot, aboard a ship</label></p>
    ${foot ? groundSetupHtml() : shipTrainingHtml()}`;
}
function shipTrainingHtml(): string {
  const p = trainPick, law = p.foe === "patrol" || p.foe === "hunters";
  const opt = (v: string, label: string, on: string) => `<option value="${esc(v)}" ${v === on ? "selected" : ""}>${esc(label)}</option>`;
  const sizes: [string, (t: number) => boolean][] = [["Small craft and fighters", (t) => t < 100], ["Ships", (t) => t >= 100 && t <= 2000], ["Capital ships", (t) => t > 2000]];
  const designs = (on: string) => sizes.map(([l, f]) => `<optgroup label="${l}">${DESIGNS.filter((d) => f(d.tons)).map((d) => opt(d.name, `${d.name} · ${d.tons.toLocaleString()} t`, on)).join("")}</optgroup>`).join("");
  const total = p.rows.reduce((t, r) => t + r.count, 0);
  const starts: [Training["start"], string][] = [["hail", "They hail us"], ["trap", "A trap: they spring it at Close, catching us unawares"], ["demand", "We call on them to heave to"], ["fire", "We open fire without warning"]];
  const tiers: [string, string][] = [["0", "Their usual ones"], ["1", "Escorts and a mercenary cruiser"], ["2", "Frigates and a battle cruiser"], ["3", "A light cruiser"]];
  const skills: [string, string][] = [["", "As theirs would be"], ["0", "Green (skill 0)"], ["1", "Trained (skill 1)"], ["2", "Veterans (skill 2)"], ["3", "Elite (skill 3)"]];
  return `<p class="note">A simulation: the ${esc(SHIP.name)} as she is now (her hull, damage, crew and software) against whoever is chosen. Nothing in it touches the game: no damage, wounds, fuel, ammunition, money, cargo or law is kept, and no time passes. There's no jumping out of it.</p>
    <fieldset><legend>Them</legend>
      <label class="row">Who they are <select id="tr-foe">${TRAIN_FOES.map(([v, l]) => opt(v, l, p.foe)).join("")}</select></label>
      <label class="row">How it starts <select id="tr-start">${starts.map(([v, l]) => opt(v, l, p.start)).join("")}</select></label>
      <label class="row">Range <select id="tr-range">${opt("", p.start === "trap" ? "Close" : "Medium", p.range)}${BANDS.map((b) => opt(b, BAND_NAME[b], p.range)).join("")}</select></label>
      <label class="row">Their crews <select id="tr-skill">${skills.map(([v, l]) => opt(v, l, p.skill)).join("")}</select></label>
    </fieldset>
    <fieldset><legend>Their ships</legend>
      <label class="row"><input type="radio" name="tr-ships" value="come" ${p.chosen ? "" : "checked"}> As they'd come</label>
      ${p.chosen ? "" : `<label class="row">Group <select id="tr-group">${opt("", "As the dice and our strength say", p.group)}${opt("force", "A group, whatever our strength", p.group)}${opt("none", "One ship only", p.group)}</select></label>
        ${law ? `<label class="row">Their ships <select id="tr-tier">${tiers.map(([v, l]) => opt(v, l, String(p.tier))).join("")}</select></label>` : ""}`}
      <label class="row"><input type="radio" name="tr-ships" value="chosen" ${p.chosen ? "checked" : ""}> These ships</label>
      ${p.chosen ? `${p.rows.map((r, i) => `<div class="row inline-row">
          <select data-tr-design="${i}">${designs(r.design)}</select>
          <input type="number" min="1" max="12" value="${r.count}" data-tr-count="${i}" style="width:4em" aria-label="How many">
          ${p.rows.length > 1 ? `<button type="button" class="small" data-tr-del="${i}" title="Take this line out">×</button>` : ""}</div>`).join("")}
        ${p.rows.length < 6 && total < 12 ? `<button type="button" class="small" id="tr-add">Add another design</button>` : ""}
        <p class="m">${plural(total, "ship")}, 12 at most. Small craft come as fighters (a pilot and gunners, nobody to board with); ships with crews to board.</p>` : ""}
    </fieldset>
    <p><button type="button" class="act" id="tr-go">Start training</button></p>`;
}

/** Combat training's sheet wired once (Sensors): each change kept, and the sheet drawn again. */
export function wireTraining(sheet: HTMLElement, redraw: () => void): void {
  sheet.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement, p = trainPick;
    if (el.name === "tr-kind") foot = el.value === "foot";
    else if (groundChoice(el)) { /* kept there */ }
    else if (el.id === "tr-foe") { p.foe = el.value as FoeId; p.tier = 0; }
    else if (el.id === "tr-start") p.start = el.value as Training["start"];
    else if (el.id === "tr-range") p.range = el.value;
    else if (el.id === "tr-skill") p.skill = el.value;
    else if (el.id === "tr-group") p.group = el.value as "" | "force" | "none";
    else if (el.id === "tr-tier") p.tier = Number(el.value);
    else if (el.name === "tr-ships") p.chosen = el.value === "chosen";
    else if (el.dataset.trDesign) p.rows[Number(el.dataset.trDesign)]!.design = el.value;
    else if (el.dataset.trCount) {
      // Twelve ships at most in all, not twelve a line: the other lines' ships count against it.
      const i = Number(el.dataset.trCount), others = p.rows.reduce((t, r, j) => t + (j === i ? 0 : r.count), 0);
      p.rows[i]!.count = Math.max(1, Math.min(12 - others, Math.round(Number(el.value)) || 1));
    }
    else return;
    redraw();
  });
  sheet.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.id === "tr-add") { trainPick.rows.push({ design: trainPick.rows.at(-1)?.design ?? "Free Trader", count: 1 }); redraw(); }
    else if (b.dataset.trDel) { trainPick.rows.splice(Number(b.dataset.trDel), 1); redraw(); }
    else if (b.id === "tr-go") startTrainingNow();
    else if (b.dataset.gsGo !== undefined) { b.disabled = true; void startGround(redraw); }
  });
}

/** Combat training begins (combat/game.ts startTraining): fought at Sensors like any fight. */
function startTrainingNow(): void {
  if (!S.game || S.game.ship.combat) return;
  const p = trainPick;
  writeGame(startTraining(S.game, S.crew, { foe: p.foe, start: p.start, ...(p.range ? { range: p.range as Band } : {}),
    ...(p.chosen ? { ships: p.rows.map((r) => ({ ...r })) } : { ...(p.group ? { group: p.group } : {}), ...(p.tier ? { tier: p.tier } : {}) }),
    ...(p.skill !== "" ? { skill: Number(p.skill) } : {}) }, Date.now() % 1_000_000));
  switchTo("sensors");
}

/** Developing (window.__pirates() in the console): a real fight now, as an encounter would start one. */
export function devFight(): void {
  if (!S.game || S.game.ship.combat || S.game.ship.jump) return;
  const seed = Date.now() % 100_000;
  const trap = Math.random() < 1 / 3;
  const hostile: FoeId | null = !trap && Math.random() < 0.5 ? "raiders" : null;
  writeGame(trap ? startFight(S.game, S.crew, S.universe!, seed, { range: "close", cause: "A pirate's trap (test)", surprise: true })
    : hostile ? startFight(S.game, S.crew, S.universe!, seed, { foe: hostile, cause: `${foeOf(hostile).label} (test)` })
    : startFight(S.game, S.crew, S.universe!, seed, { cause: "Pirates (test)" }));
  switchTo("sensors");
}
