/**
 * A boarding fought out on foot (the user's, 25 December 2026: the whole fight, in place of the quick rule whenever we
 * choose): who goes, then the deck (groundview.ts) in the ship fight's place at Sensors until it is settled.
 */
import { errText, esc } from "../shared/text";
import { SHIP } from "../shared/ship";
import { writeGame } from "../shared/store";
import type { CombatState } from "../shared/combat/engine";
import type { CrewMember } from "../shared/crew";
import { aboardNow, fightOnFoot, fitNow, footLost, footNow, footOver, footUnderWay, type Aboard } from "../shared/ground/boarding";
import { armouryTons, issue } from "../shared/ground/locker";
import type { Ground } from "../shared/ground/fight";
import { FOES, STRENGTHS } from "../shared/ground/practice";
import { scanOffer } from "../shared/ground/shipscan";
import { sensorsHit } from "../shared/combat/ships";
import { fightingWorth } from "../shared/ground/people";
import { S } from "./session";
import { content, current, show } from "./shell";
import { beginGround, dropGround, groundIs, groundSide, mountGround } from "./groundview";
import { goersHtml, groundHelp, kitText } from "./groundsetup";
import { actButton, sidePanel } from "./html";

/** The boarding we are choosing people for (the fight's seed and the ship), who goes, by name, and anything that went wrong. */
let choosing: { of: string; going: Set<string>; note: string } | null = null;
const idOf = (c: CombatState, a: Aboard): string => `${c.seed}|${a.key}|${c.round}|${a.ours}`;

/** Choose who fights: those already across, or everyone fit on our own ship. */
export function chooseFoot(c: CombatState): void {
  const a = aboardNow(c);
  if (a) choosing = { of: idOf(c, a), going: new Set(a.ours && a.party.length ? a.party : fitNow(c, S.crew).fit.map((m) => m.name)), note: "" };
}

/** The fight on foot, or the choice of who is in it, if there is one: false to show the fight between the ships. */
export function showBoarding(c: CombatState): boolean {
  const on = footUnderWay(c), a = on?.a ?? aboardNow(c);
  // Its floor plan has gone since it was saved: back to the quick rule.
  if (a?.foot && !on) { setTimeout(() => { if (S.game?.ship.combat === c) writeGame(footLost(S.game)); }); return false; }
  if (on) { choosing = null; deck(on); return true; }
  dropGround();
  if (!a || choosing?.of !== idOf(c, a)) { choosing = null; return false; }
  choose(c, a);
  return true;
}

/** The page: a heading, the main view with its sheet, and the strip under it; and the panel beside it. */
export function page(title: string): { sheet: HTMLElement; strip: HTMLElement; side: HTMLElement } {
  const outer = document.createElement("section");
  outer.className = "view weapons-view";
  outer.innerHTML = `<nav class="subtabs weapons-tabs"><button type="button" class="on">${esc(title)}</button></nav><div class="weapons-plot"><div class="panel-body sheet"></div></div><div class="weapons-status"></div>`;
  const side = sidePanel("Sensors", "");
  content.append(outer, side);
  return { sheet: outer.querySelector<HTMLElement>(".sheet")!, strip: outer.querySelector<HTMLElement>(".weapons-status")!, side };
}
const titleOf = (a: Aboard): string => (a.ours ? `Aboard the ${a.ship.name}` : `Boarders aboard the ${SHIP.name}`);
const aimOf = (a: Aboard): string => (a.ours ? "Take her bridge: end a round with someone on it and nobody there able to stop them, and she is ours." : "Hold the bridge. Theirs if they end a round on it with none of ours there able to stop them.");

/** Drawn aboard: where they are cutting in, which those waiting for them can hear. */
const comingBy = ({ field, s }: Ground, a: Aboard): string => (a.ready && s.exits[1] !== null ? ` They are coming in ${a.tube ? "through the hull at" : "at"} ${field.rooms[field.squares[s.exits[1]]!.room]!.name}, ${field.levels[field.squares[s.exits[1]]!.level]}.` : "");
function deck(on: NonNullable<ReturnType<typeof footUnderWay>>): void {
  const { a, ground } = on;
  const id = `foot|${S.game!.ship.combat!.seed}|${a.key}`;
  if (!groundIs(id)) beginGround(ground, titleOf(a), `${aimOf(a)}${comingBy(ground, a)}${a.note ? ` ${a.note}` : ""}`, !a.ours, () => {}, {
    id, ...(a.ready ? { stuck: true as const } : {}),
    home: "Back to the ships", stands: () => (a.ours ? `The bridge of the ${a.ship.name} is still hers.` : "The bridge is still ours."),
    off: a.ours ? { label: "Call them back", back: true, ask: "Call them back? They make for the way they came in by. Anyone who can't walk is carried if somebody near can manage the weight; whoever isn't got out is lost." } : { label: "Give in", back: false, ask: "Give in? Everyone lays down their arms, and the ship is theirs." },
    keep: () => { if (S.game?.ship.combat) writeGame(footNow(S.game, ground.s)); },
    done: () => { dropGround(); if (S.game?.ship.combat) writeGame(footOver(footNow(S.game, ground.s))); },
    after: (won) => (a.ours ? (won ? `The ${a.ship.name} is ours.` : "She is still theirs. Those who got off her are back aboard; the rest are lost.") : won ? "The boarders are beaten." : "The ship is theirs."),
  });
  const { sheet, strip, side } = page(titleOf(a));
  sheet.classList.add("on-deck");
  groundSide(side, strip, () => {});
  mountGround(sheet);
}

function choose(c: CombatState, a: Aboard): void {
  const { all, fit } = fitNow(c, S.crew), { sheet, strip, side } = page(titleOf(a)), people = [...fit].sort((x, y) => fightingWorth(y) - fightingWorth(x));
  side.innerHTML = groundHelp();
  strip.innerHTML = `<p class="m">The fight between the ships waits. Whatever happens to them here is real: wounds, and deaths.</p>`;
  const draw = () => {
    const pick = choosing!, going = people.filter((m) => pick.going.has(m.name)), had = issue(S.game!.ship.locker, all, SHIP.tl, armouryTons(), going, false, true).of;
    const carrying = (m: CrewMember) => kitText(had.get(m)?.kit);
    const f = FOES[a.kind];
    sheet.innerHTML = `<h3 class="top">${esc(titleOf(a))}</h3>
      <p>${esc(aimOf(a))}</p>${a.ready ? `<p class="note">They think we have given in. Fight it out on foot, and you put everybody where you want them before they come aboard; the quick rule takes no account of it.</p>` : ""}${a.note ? `<p class="note">${esc(a.note)}</p>` : ""}
      <fieldset><legend>Them</legend><p>${a.n} of ${a.ours ? "hers who can fight" : `them ${a.ready ? "are coming" : "came"} aboard`}: ${esc((a.called ? `${a.called}s` : f.name).toLowerCase())}, ${esc(STRENGTHS[a.strength]!.name.toLowerCase())}, with ${esc(f.text)}.</p></fieldset>
      <fieldset><legend>Us</legend>${goersHtml(people, going, (m) => (going.includes(m) ? carrying(m) : ""))}
      ${a.ours ? `<p class="m">${esc(scanOffer(S.game!, fit, going, "Adjacent", false, false, [sensorsHit(c.ships.player)]))}</p>` : ""}
      <p class="m">Kit as they are fitted out (Admin, Kit).${a.ours ? " If it is lost, whoever doesn't get back is lost with her." : ""}</p></fieldset>
      ${pick.note ? `<p class="note">${esc(pick.note)}</p>` : ""}
      <p>${actButton({ label: `Fight it out with ${going.length === 1 ? "one of ours" : `${going.length} of ours`}`, data: "data-foot-go", why: !a.place ? a.note : !a.n ? "Nobody aboard her will fight" : !going.length ? "Nobody is going" : null })} ${actButton({ label: "Leave it to the quick rule", data: "data-foot-back" }, true)}</p>`;
  };
  sheet.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.gsWho === undefined || !choosing) return;
    if (el.checked) choosing.going.add(el.dataset.gsWho); else choosing.going.delete(el.dataset.gsWho);
    draw();
  });
  sheet.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b || !choosing) return;
    if (b.dataset.footBack !== undefined) { choosing = null; show(current); return; }
    if (b.dataset.footGo === undefined) return;
    b.disabled = true;
    const before = S.game!, failed = (why: string) => { if (choosing) { choosing.note = why; draw(); } };
    fightOnFoot(before, S.crew, [...choosing.going]).then((r) => { if (typeof r === "string") failed(r); else if (S.game?.ship.combat === before.ship.combat) writeGame({ ...S.game!, ship: { ...S.game!.ship, combat: r.g.ship.combat } }); else show(current); }, (x: unknown) => failed(`It could not be set up: ${errText(x)}`));
  });
  draw();
}
