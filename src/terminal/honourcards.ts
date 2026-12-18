/**
 * Comms' cards for the honours owed to the crew (medals.ts; the user's design, 18 December 2026): a medal to pin on
 * someone, and the Scouts' training to give. Neither can be put away without a choice, and neither stops anything else.
 */
import { esc } from "../shared/text";
import { statScore, type CrewMember } from "../shared/crew";
import type { GameState } from "../shared/game";
import { owedName, medalPlace, trainingPlace, wearersOf, socAfter, trainees, pinMedal, giveTraining, TRAINING, SOC_MAX } from "../shared/medals";
import { skillOf } from "../shared/skills";
import { writeGame } from "../shared/store";
import { S } from "./session";

/** Choices as buttons, or with many to choose from (a big ship's crew), one list and a button. */
const BUTTONS_UP_TO = 8;
function choices(attr: string, options: { value: string; label: string }[], act: string): string {
  if (options.length <= BUTTONS_UP_TO) return `<p>${options.map((o) => `<button type="button" class="small" data-${attr}="${esc(o.value)}">${esc(o.label)}</button>`).join(" ")}</p>`;
  return `<p><select data-${attr}-pick>${options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("")}</select>
    <button type="button" class="small" data-${attr}-go>${act}</button></p>`;
}

/** The cards for every medal and training owed, or "" for none. */
export function honourCardsHtml(g: GameState, crew: readonly CrewMember[]): string {
  const medals = (g.ship.medalsOwed ?? []).map((o, k) => {
    const name = owedName(o), who = wearersOf(crew, name);
    const label = (i: number) => { const m = crew[i]!, soc = statScore(m, "SOC") ?? 0; return `${m.name} (SOC ${soc < SOC_MAX ? `${soc} to ${socAfter(m)}` : `${SOC_MAX}: no gain`})`; };
    return `<div class="event"><p class="world"><b>A medal from ${esc(medalPlace(g, o))}</b></p>
      <p>${esc(o.from)} pins ${esc(name)} (SOC +1, to ${SOC_MAX} at most). Who wears it?</p>
      ${who.length ? choices("medal", who.map((i) => ({ value: `${k}|${i}`, label: label(i) })), "Pin it on")
        : `<p class="m">Nobody aboard can wear it: everyone present wears one already.</p>`}</div>`;
  }).join("");
  const options = trainees(crew).flatMap((x) => x.skills.map((s) => {
    const m = crew[x.i]!, t = TRAINING[s.k]!, now = skillOf(m, t.skill, t.spec);
    return { i: x.i, k: s.k, label: `${m.name}: ${t.label} ${now < 0 ? "untrained" : now} to ${s.to}` };
  }));
  const training = (g.ship.trainingOwed ?? []).map((o, k) => `<div class="event"><p class="world"><b>Scout training from ${esc(trainingPlace(g, o))}</b></p>
    <p>${esc(o.from)} offers a course for one of the crew: a level of Astrogation, Pilot or Electronics (sensors), to 4 at most. Who goes, and in what?</p>
    ${options.length ? choices("train", options.map((x) => ({ value: `${k}|${x.i}|${x.k}`, label: x.label })), "Train")
      : `<p class="m">Nobody aboard can gain a level in any of them.</p>`}</div>`).join("");
  return medals + training;
}

/** The cards' buttons wired: the choice made, saved with the crew, and the station drawn again (`redraw`). */
export function wireHonourCards(root: HTMLElement, redraw: () => void): void {
  const done = (r: ReturnType<typeof pinMedal>) => { if (!r) return; S.crew = r.crew; writeGame(r.g, r.crew); redraw(); };
  const medal = (v: string) => { const [k, i] = v.split("|").map(Number); done(pinMedal(S.game!, S.crew, k!, i!)); };
  const train = (v: string) => { const [k, i, s] = v.split("|").map(Number); done(giveTraining(S.game!, S.crew, k!, i!, s!)); };
  for (const [attr, act] of [["medal", medal], ["train", train]] as const) {
    for (const b of root.querySelectorAll<HTMLButtonElement>(`button[data-${attr}]`)) b.addEventListener("click", () => act(b.getAttribute(`data-${attr}`)!));
    for (const b of root.querySelectorAll<HTMLButtonElement>(`button[data-${attr}-go]`)) {
      b.addEventListener("click", () => { const pick = b.parentElement?.querySelector<HTMLSelectElement>(`select[data-${attr}-pick]`); if (pick) act(pick.value); });
    }
  }
}
