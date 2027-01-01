/**
 * What a patron's dangerous goods do (trade/dangers.ts has what they are and what shakes them), seen to as the clock
 * runs (tick.ts settle). Explosives go off, casks leak, cultures get out, acid eats the ship, propellant burns and
 * animals get loose. They hurt and sicken, but kill nobody who was whole (the user's pick 3a, 1 January 2027).
 */
import { dayOf } from "./calendar";
import type { CrewMember } from "./crew";
import { crewHurt, type Both } from "./crewlife";
import { stopFastForward } from "./fastforward";
import type { GameState } from "./game";
import { now } from "./gameclock";
import { hullLoss, withHud, type HudLine } from "./hudlines";
import { currentPhys } from "./injury";
import { dice as rollDice, check, describeCheck } from "./rules";
import { SHIP } from "./ship";
import { loggedOn } from "./shiplog";
import { bestHand, canAct, handDMs } from "./skills";
import { cap } from "./text";
import { tenths, type Hazard } from "./trade/cargo";
import { DANGERS, hazardOf, type Shake } from "./trade/dangers";
import { FAULT_NAME, FAULT_TEXT, jumpPowerNeed, unpowered, weaponsLeft, type FaultKind } from "./upkeep";

/** Core p80: the END check, the damage a failure does, and how it is named. By 2D when the cultures get out; none of the killers on that table. */
const DISEASES = [
  { upTo: 10, name: "Regina Flu", target: 6, damage: () => Math.max(0, rollDice(1) - 2) },
  { upTo: 12, name: "pneumonia", target: 8, damage: () => rollDice(1) },
] as const;
/** The most checks a disease is fought with before it has run its course. */
const COURSE = 3;
/** Core p80's immediate effects, as far as a leaking cask goes: dice of damage by the rads taken. */
const radDice = (rads: number): number => (rads <= 50 ? 0 : rads <= 150 ? 1 : 2);
const HOW: Readonly<Record<Shake, string>> = { jump: "in the jump", hard: "in the landing", crash: "in the crash", laser: "in the fight", hold: "when the hold was hit", skim: "in the skim" };
/** The weekly look at the casks (2D + Engineer (power)), and the 2D an animal needs to be out of its pen. */
const CASKS = 4, PEN = 11;

/** Whatever is due of the dangerous goods aboard: the shakes put by, the weeks gone, the power out. Null: nothing. */
export function hazardsDue(g: GameState, crew: CrewMember[]): Both | null {
  if (!crew.length || g.ship.jump || g.ship.combat) return null;
  const shocks = g.ship.shocks ?? [], lots = g.ship.hold.flatMap((l) => { const h = hazardOf(l); return h && l.kind === "freight" ? [{ id: l.id, h }] : []; });
  if (!shocks.length && !lots.length) return null;
  const live = now(g), today = dayOf(live.date), weeksOf = (h: Hazard) => Math.floor((today - dayOf(h.since)) / 7), dark = lots.some((x) => x.h.kind === "cultures" && !x.h.spent) && !!unpowered(live);
  const late = lots.filter((x) => DANGERS[x.h.kind].weekly && weeksOf(x.h) > x.h.weeks);
  if (!shocks.length && !late.length && !dark) return null;

  const { shocks: _seen, ...ship0 } = g.ship;
  let at: GameState = { ...g, ship: { ...ship0, faults: [...(ship0.faults ?? [])] } }, people = crew;
  let wrong = false;
  /** In the log, and on the HUD unless it is only the log's. */
  const note = (l: string, hud?: HudLine) => { at = { ...at, ship: { ...at.ship, log: loggedOn(at, live.date, cap(l)) } }; if (hud) at = withHud(at, [hud]); };
  const say = (l: string) => { wrong = true; note(l, { alert: l }); };
  const setLot = (id: string, f: (h: Hazard) => Hazard) => { at = { ...at, ship: { ...at.ship, hold: at.ship.hold.map((l) => (l.kind === "freight" && l.id === id && l.hazard ? { ...l, hazard: f(l.hazard) } : l)) } }; };
  /** Hull points off, leaving at least one of those she had. Returns them. */
  const hull = (n: number): string => {
    const had = Math.round(at.ship.condition * SHIP.hullPoints), lost = Math.max(0, Math.min(n, had - 1));
    at = { ...at, ship: { ...at.ship, condition: Math.max(0, at.ship.condition - lost / SHIP.hullPoints) } };
    return hullLoss(lost);
  };
  const whole = new Set(crew.filter((m) => !m.wounds).map((m) => m.name));
  const aboard = () => people.filter((m) => !m.dead && !m.away);
  /** Hurt, never to death if they were whole. */
  const hurt = (who: readonly { m: CrewMember; dmg: number }[], how: string, aid: boolean) => {
    const hits = who.map(({ m, dmg }) => { const p = currentPhys(m); return { name: m.name, dmg: !whole.has(m.name) ? dmg : Math.min(dmg, p.STR + p.DEX + p.END - 1) }; }).filter((h) => h.dmg > 0);
    if (!hits.length) return;
    const r = crewHurt(at, people, hits, how, aid);
    at = r.g; people = r.crew;
  };
  const anyone = (): CrewMember | undefined => { const l = aboard().filter(canAct); return l[Math.floor(Math.random() * l.length)]; };

  const leak = (h: Hazard, how: string) => {
    const m = anyone(), rads = rollDice(1) * 50;
    say(`A cask of ${h.name} leaked ${how}${m ? `: ${m.name} took ${rads} rads` : ""}.`);
    if (m) hurt([{ m, dmg: rollDice(radDice(rads)) }], "by radiation from the cargo", false);
  };
  const loose = (h: Hazard, how: string) => {
    const hand = bestHand(people, { skill: "Animals", spec: "handling", stats: ["DEX"] }), c = check(`Catching a loose animal (${hand.name})`, 8, handDMs(hand));
    const m = c.success ? undefined : hand.m ?? anyone();
    const l = `One of the ${h.name} got loose ${how}. ${describeCheck(c)}${c.success ? ": caught" : ""}.`;
    if (c.success) note(l, l); else say(l);
    if (m) hurt([{ m, dmg: rollDice(1) }], "by the animal", true);
  };
  const ill = (h: Hazard, how: string) => {
    const r = rollDice(2), d = DISEASES.find((x) => r <= x.upTo)!, medic = bestHand(people, { skill: "Medic", stats: ["EDU"] }), c = check(`Treating ${d.name} (${medic.name})`, 8, handDMs(medic), "Treating the sick"), help = c.success ? Math.max(1, c.effect) : 0;
    const sick = aboard().map((m) => { let dmg = 0; for (let n = 0; n < COURSE && rollDice(2) + m.dm.END + help < d.target; n++) dmg += d.damage(); return { m, dmg }; }).filter((x) => x.dmg > 0);
    say(`The cold store for the ${h.name} failed ${how}, and ${d.name} got out. ${describeCheck(c)}: ${sick.length ? `${sick.length === 1 ? "one person" : `${sick.length} people`} fell ill` : "nobody fell ill"}.`);
    hurt(sick, `by ${d.name}`, false);
  };
  const eaten = (h: Hazard, how: string) => {
    // Never the jump drive, nor the last of her Thrust, nor the power to jump: she isn't to be stranded by it.
    const r = rollDice(1), kind: FaultKind | null = r >= 5 && weaponsLeft(at.ship.faults) ? "weapon" : SHIP.thrust > 1 ? "mdrive" : SHIP.power * 0.75 >= jumpPowerNeed() ? "power" : null;
    if (!kind) { say(`A tank of ${h.name} leaked ${how}, and was mopped up before it reached anything.`); return; }
    at.ship.faults!.push({ id: `${live.date}-leak-${at.ship.faults!.length}`, kind, text: FAULT_TEXT[kind], since: live.date });
    say(`A tank of ${h.name} leaked ${how} and damaged ${kind === "weapon" ? "a weapon" : `the ${FAULT_NAME[kind]}`}: repair it at Engineering.`);
  };
  const burn = (id: string, h: Hazard, how: string) => {
    const lost = hull(rollDice(1)), part = rollDice(1) / 10;
    let tons = 0;
    at = { ...at, ship: { ...at.ship, hold: at.ship.hold.flatMap((l) => { if (l.kind !== "freight" || l.id !== id) return [l]; tons = Math.min(l.tons, Math.max(1, Math.round(l.tons * part))); return tons >= l.tons ? [] : [{ ...l, tons: tenths(l.tons - tons) }]; }) } };
    say(`The ${h.name} caught fire ${how}: ${lost}${tons ? `, and ${tons} t of it burnt` : ""}.`);
  };
  const blast = (id: string, h: Hazard, how: string) => {
    const lost = hull(rollDice(2)), was = at.ship.hold.length;
    at = { ...at, ship: { ...at.ship, hold: at.ship.hold.filter((l) => !(l.kind === "freight" && l.id === id)) } };
    say(`The ${h.name} went off ${how}: ${lost}${at.ship.hold.length < was ? ", and the cargo is gone" : ""}.`);
  };

  // Gone off, or got out: once each.
  const out = new Set<string>();
  for (const s of shocks) {
    const h = s.hazard, need = DANGERS[h.kind].on[s.how], how = HOW[s.how];
    if (need === undefined || rollDice(2) < need) continue;
    // Out already, by an earlier shake or a power cut.
    if (h.kind === "cultures") { const l = at.ship.hold.find((x) => x.kind === "freight" && x.id === s.id); if ((l && hazardOf(l)?.spent) || out.has(s.id)) continue; out.add(s.id); ill(h, how); setLot(s.id, (x) => ({ ...x, spent: true })); }
    else if (h.kind === "explosives") { if (!out.has(s.id)) blast(s.id, h, how); out.add(s.id); }
    else if (h.kind === "radioactives") leak(h, how);
    else if (h.kind === "corrosives") eaten(h, how);
    else if (h.kind === "volatile") burn(s.id, h, how);
    else loose(h, how);
  }
  if (dark) for (const x of lots) { const l = at.ship.hold.find((q) => q.kind === "freight" && q.id === x.id), h = l && hazardOf(l); if (h?.kind === "cultures" && !h.spent) { ill(h, "with the power out"); setLot(x.id, (q) => ({ ...q, spent: true })); } }
  for (const x of late) {
    for (let w = x.h.weeks; w < weeksOf(x.h); w++) {
      if (x.h.kind === "animals") { if (rollDice(2) >= PEN) loose(x.h, "this week"); continue; }
      const hand = bestHand(people, { skill: "Engineer", spec: "power", stats: ["INT", "EDU"] }), c = check(`Keeping the casks sound (${hand.name})`, CASKS, handDMs(hand));
      note(`The casks of ${x.h.name} looked over: ${describeCheck(c)}.`);
      if (!c.success) leak(x.h, "this week");
    }
    setLot(x.id, (h) => ({ ...h, weeks: weeksOf(h) }));
  }
  return { g: wrong ? stopFastForward(at) : at, crew: people };
}
