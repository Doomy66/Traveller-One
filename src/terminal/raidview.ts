/**
 * A raid on a corsair base (the user's, 25 December 2026): who goes, then the ground (groundview.ts) at Sensors until it is
 * settled. Begun from Piloting, down on the base's field (courses.ts).
 */
import { esc, plural, signed } from "../shared/text";
import type { GameState } from "../shared/game";
import { writeGame } from "../shared/store";
import type { CrewMember } from "../shared/crew";
import { armourOf, weaponOf } from "../shared/ground/kit";
import { fightingWorth } from "../shared/ground/people";
import { FOES } from "../shared/ground/practice";
import { beginRaid, prospect, raidable, raiders, raidNow, raidOver, raidUnderWay, type Prospect } from "../shared/ground/raid";
import { charDM, currentPhys } from "../shared/injury";
import { peoplesAt } from "../shared/peoples";
import { skillOf, untrainedDM } from "../shared/skills";
import { hereOf, systemNow } from "../shared/whereabouts";
import { page } from "./boardview";
import { cameThrough } from "./fightview";
import { goersHtml, groundHelp } from "./groundsetup";
import { beginGround, dropGround, groundShown, groundSide, mountGround } from "./groundview";
import { actButton } from "./html";
import { S } from "./session";
import { current, show } from "./shell";

/** Whether we are choosing who goes: the base's seed; who, by name; and anything that went wrong. */
let choosing: { of: string; going: Set<string> | null; note: string } | null = null;

/** Choose who goes. */
export function planRaid(): void {
  const base = S.game && raidable(S.game);
  if (base) { choosing = { of: base.seed, going: null, note: "" }; show("sensors"); }
}

/** The raid, or the choice of who is in it, if there is one: false to show Sensors as usual. */
export function showRaid(): boolean {
  const g = S.game!;
  if (g.ship.raid) {
    const on = raidUnderWay(g);
    choosing = null;
    // The ground isn't what it was when it was saved: called off, nobody hurt.
    if (!on) { setTimeout(() => { if (S.game?.ship.raid === g.ship.raid) settle(S.game!); }); return false; }
    deck(on);
    return true;
  }
  const base = choosing && raidable(g);
  if (!base || base.seed !== choosing?.of) { choosing = null; return false; }
  const body = systemNow(g, S.universe!).bodies.find((b) => b.key === base.body);
  choose(prospect(g, base, body?.uwp ?? ""));
  return true;
}

/** The raid settled: what it came to in the game and on the crew's records, and told at Local. */
function settle(before: GameState): void {
  const fought = !before.ship.raid?.s.quiet || before.ship.raid.s.over !== undefined, r = raidOver(before, S.crew, hereOf(S.universe!, before));
  S.crew = r.crew;
  if (fought) cameThrough("The raid is over", before, r.g);
  writeGame(r.g, r.crew);
}

const AIM = "Take their power plant, down on the lower level: end a round with someone in there and nobody of theirs able to stop them, and the base is ours. Or beat them all.";
function deck({ raid, ground }: NonNullable<ReturnType<typeof raidUnderWay>>): void {
  const title = `The corsair base on ${raid.name}`, now = () => hereOf(S.universe!, S.game!);
  if (groundShown() !== ground.s) beginGround(ground, title, AIM, false, () => {}, {
    home: "Back aboard our ship",
    off: { label: "Call them back", back: true, ask: "Call them back? They make for our ship's ramp. Anyone who can't walk is left behind, and lost." },
    keep: () => { if (S.game?.ship.raid) writeGame(raidNow(S.game, ground.s, now())); },
    done: () => { dropGround(); if (S.game?.ship.raid) settle(raidNow(S.game, ground.s, now())); },
    after: (won) => (won ? "The base is ours. Load what we want from it, and be gone before their ships come." : "The base is still theirs, and its ships will be coming. Those who got back are aboard; the rest are lost."),
  });
  const { sheet, strip, side } = page(title);
  sheet.classList.add("on-deck");
  groundSide(side, strip, () => {});
  mountGround(sheet);
}

/** The most who are ticked to begin with, of those who can use a weapon. */
const PARTY = 8;
function choose(p: Prospect): void {
  const g = S.game!, title = `Raid the corsair base on ${p.base.name}`, { sheet, strip, side } = page(title);
  side.innerHTML = groundHelp();
  strip.innerHTML = `<p class="m">Whatever happens to them out there is real: wounds, and deaths. The game waits while it is fought.</p>`;
  const people = [...raiders(g, S.crew, null, false).fit].sort((x, y) => fightingWorth(y) - fightingWorth(x)), stealth = (m: CrewMember) => { const l = skillOf(m, "Stealth"); return (l >= 0 ? l : untrainedDM(m)) + charDM(currentPhys(m).DEX); };
  if (!choosing!.going) {
    // The best fighters who can go out there, somebody left aboard.
    const suited = p.airless ? people.filter((m) => armourOf(raiders(g, S.crew, null, false).kits.get(m)?.armour)?.sealed) : people;
    const trained = suited.filter((m) => skillOf(m, "Gun Combat") >= 0 || skillOf(m, "Melee") >= 0);
    choosing!.going = new Set((trained.length ? trained : suited).slice(0, Math.min(PARTY, S.crew.filter((m) => !m.dead && !m.away).length - 1)).map((m) => m.name));
  }
  const draw = () => {
    const { going, kits, why } = raiders(g, S.crew, [...choosing!.going!], p.airless);
    const carrying = (m: CrewMember) => { const k = kits.get(m); return `Stealth DM${signed(stealth(m))}${k ? `. ${[...k.arms.map((x) => weaponOf(x.weapon).name), armourOf(k.armour)?.name ?? "no armour", ...(k.belt ? ["grav belt"] : [])].join(", ")}` : ""}`; };
    sheet.innerHTML = `<h3 class="top">${esc(title)}</h3>
      <p>${p.ready ? "They know us for an enemy, and they are ready: there is no slipping off the ship." : "They take us for a customer. We can slip off the ship and be on them before they know it: most of them will be unarmed, or asleep."}</p>
      <p>${esc(AIM)}</p>
      <fieldset><legend>Them</legend><p>Perhaps ${Math.max(3, p.n - 2)} to ${p.n + 2} corsairs, mostly trained, a few of them veterans, with ${esc(FOES.pirates.text)}. Their ships come 1D hours after the alarm.</p></fieldset>
      <fieldset><legend>Out there</legend><p>${p.airless ? "Nothing to breathe out of doors: everyone who goes needs a sealed suit." : "Air to breathe."} Gravity ${p.gravity < 0.1 ? "next to nothing" : `${p.gravity} G`}.</p></fieldset>
      <fieldset><legend>Us</legend>${goersHtml(people, going, carrying)}
      <p class="m">Kit as they are fitted out (Admin, Kit). Whoever doesn't get back is lost, unless we take the base. Won or lost, the corsairs won't forget it.</p></fieldset>
      ${choosing!.note ? `<p class="note">${esc(choosing!.note)}</p>` : ""}
      <p>${actButton({ label: p.ready ? `Go in with ${plural(going.length, "raider")}` : `Slip off the ship with ${plural(going.length, "raider")}`, data: "data-raid-go", why })} ${actButton({ label: "Not now", data: "data-raid-no" }, true)}</p>`;
  };
  sheet.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement, going = choosing?.going;
    if (el.dataset.gsWho === undefined || !going) return;
    if (el.checked) going.add(el.dataset.gsWho); else going.delete(el.dataset.gsWho);
    draw();
  });
  sheet.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b || !choosing) return;
    if (b.dataset.raidNo !== undefined) { choosing = null; show(current); return; }
    if (b.dataset.raidGo === undefined) return;
    b.disabled = true;
    const failed = (why: string) => { if (choosing) { choosing.note = why; draw(); } };
    beginRaid(S.game!, S.crew, p, [...choosing.going!], peoplesAt(S.universe!, hereOf(S.universe!, S.game!))).then((r) => { if (typeof r === "string") failed(r); else if (S.game && raidable(S.game)) writeGame(r); else show(current); }, (x: unknown) => failed(`It could not be set up: ${x instanceof Error ? x.message : String(x)}`));
  });
  draw();
}
