/**
 * Saves from earlier versions, brought up to date. Everything a save has had to have changed is here, and nowhere else:
 * the rest of the code knows only the game as it is now.
 *
 * `SAVE_FIXES` need only the save: game.ts readGame runs them once, the first time a window reads the game, and
 * loadGameText on a save loaded. The few that need the charts or the crew run as the terminal starts (`gameFixes`,
 * `crewFixes`). Each is told by what the save holds, so it does nothing to one already put right, and they go in order:
 * a new one goes at the end.
 *
 * Two put right one player's save after a bug (the Nyma job, the cash-out of 1108): kept, so an old backup of it still
 * loads right.
 */
import { LOG_CAP } from "./logarchive";
import { logDate, writeGame, berthed, type GameState, type ShipState } from "./game";
import type { Task, TaskKind } from "./game";
import type { CombatState } from "./combat/engine";
import type { ParkedShip } from "./fleet";
import type { Patron } from "./patrons";
import type { Universe } from "./universe";
import type { Play } from "./tick";
import { addDays, dayOf, PERIOD_DAYS } from "./calendar";
import { writeCrew, withoutCopies, datedCrew, type CrewMember } from "./crew";
import { paidPayDays, putByPay } from "./payroll";
import { memberKey } from "./funds";
import { migrateLaw } from "./law";

/** A ship as an older save has her: what is missing is missing, and what has gone is still there. */
type OldShip = Partial<Omit<ShipState, "hold">> & {
  hold?: ShipState["hold"] | number;
  place?: string; power?: unknown; cargo?: number;
  parked?: Omit<ParkedShip, "id"> & { id?: string };
  navyBar?: Record<string, string>;
  barPending?: { auth: string; at: string; base?: string }[];
  foundHands?: { at: string; until: string; skill: string; people: CrewMember[] };
};
/** The ship put right, on the save's date; null if there is nothing to do. */
type SaveFix = (ship: OldShip, date: string) => OldShip | null;

const without = <K extends keyof OldShip>(ship: OldShip, ...keys: K[]): OldShip => {
  const s = { ...ship };
  for (const k of keys) delete s[k];
  return s;
};

const SAVE_FIXES: readonly SaveFix[] = [
  // The PRI follows the crew (law.ts CrewPri, 15 December 2026).
  (s) => (s.pri ? null : { ...s, ...priToCrew(s) }),
  // The ending says how it came (game.ts Ending): before, `court` set, `where` a world's name; else a hex.
  (s) => {
    const end = s.ended as unknown as { date: string; where?: string; why: string; court?: boolean } | undefined;
    if (!end || end.where === undefined) return null;
    return { ...s, ended: end.court ? { by: "court", date: end.date, court: end.where, why: end.why } : { by: "fight", date: end.date, at: end.where, why: end.why } };
  },
  // A regular's call is kept by its day: the 28-day period becomes the day it began.
  (s, date) => {
    type Called = NonNullable<ShipState["regulars"]>[number] & { called?: number };
    if (!s.regulars?.some((r) => (r as Called).called !== undefined && !r.calledOn)) return null;
    return { ...s, regulars: s.regulars.map((r) => { const { called, ...rest } = r as Called; return called !== undefined && !rest.calledOn ? { ...rest, calledOn: addDays(date, called * 28 - dayOf(date)) } : rest; }) };
  },
  // Engineering was the status desk: no power sliders; maintenance from now.
  (s, date) => {
    if (!("power" in s) && s.maintDue && s.lastOverhaul && typeof s.spares === "number") return null;
    return { ...without(s, "power"), maintDue: s.maintDue || addDays(date, PERIOD_DAYS), lastOverhaul: s.lastOverhaul || date, spares: typeof s.spares === "number" ? s.spares : 0 };
  },
  // There was no hold (a number of tons, never anything in particular).
  (s) => (Array.isArray(s.hold) && !("cargo" in s) ? null : { ...without(s, "cargo"), hold: Array.isArray(s.hold) ? s.hold : [] }),
  // The crew weren't paid: the first pay day four weeks on.
  (s, date) => (typeof s.payDue === "string" && s.payDue ? null : { ...s, payDue: addDays(date, PERIOD_DAYS) }),
  // There was no mortgage: the first payment four weeks on, nothing repaid yet.
  (s, date) => (typeof s.mortgageDue === "string" && s.mortgageDue ? null : { ...s, mortgageDue: addDays(date, PERIOD_DAYS) }),
  // The crew didn't come from Char-Gen.
  (s) => (typeof s.crewSeed === "number" ? null : { ...s, crewSeed: 1105 }),
  // Naval Intelligence officers paid on time for a dispatch, a quiet cargo or a reconnaissance before such jobs made
  // regulars (patrons.ts befriend; the user's, 6 December 2026): regulars now, as if they had been all along.
  (s) => {
    if (s.navalRegulars) return null;
    const regs = [...(s.regulars ?? [])];
    for (const p of s.patrons ?? []) {
      if (p.station !== "naval" || p.done !== "paid" || p.mission.trap || ["rescue", "target", "anti"].includes(p.mission.kind)) continue;
      if (regs.some((x) => x.who === p.who && x.at === p.at)) continue;
      regs.push({ id: `reg|${p.id}`, who: p.who, title: p.title, roll: p.roll ?? 0, at: p.at, where: p.where, station: "naval", done: 1, since: addDays(p.until, -28) });
    }
    return { ...s, regulars: regs, navalRegulars: true };
  },
  // A lost ship's hull rolled destroyed (missionplay.ts faultsOf, before the user's pick 2a of 13 December 2026): a
  // ship whose hull is destroyed is gone, so it is Severity 4 now, mended as any other.
  (s) => {
    if (!s.patrons?.some((p) => p.mission.rescue?.faults?.some((f) => f.kind === "hull" && f.destroyed))) return null;
    return { ...s, patrons: s.patrons.map((p) => {
      const r = p.mission.rescue;
      if (!r?.faults?.some((f) => f.kind === "hull" && f.destroyed)) return p;
      const faults = r.faults.map((f) => { if (f.kind !== "hull" || !f.destroyed) return f; const { destroyed: _d, ...rest } = f; return { ...rest, severity: 4 }; });
      return { ...p, mission: { ...p.mission, rescue: { ...r, faults } } };
    }) };
  },
  // A Navy job let down barred every naval base of its power; now only the one it came from (the user's, 16 December
  // 2026). An old bar, by the power, goes to the base of the last job of theirs that failed.
  (s) => {
    if (!s.navyBar || !Object.keys(s.navyBar).some((k) => !/^\d{4}$/.test(k))) return null;
    const bar: Record<string, string> = {};
    for (const [k, until] of Object.entries(s.navyBar)) {
      if (/^\d{4}$/.test(k)) { bar[k] = until; continue; }
      const p = [...(s.patrons ?? [])].reverse().find((x) => (x.navy === k || x.mission.official === k) && (x.done === "failed" || x.done === "late" || x.done === "lost"));
      if (p) bar[p.at] = until;
    }
    return { ...s, navyBar: bar };
  },
  // A closed base is a failure on Naval Intelligence's table now (the user's, 16 December 2026): one closed until a
  // date failed 84 days before it; one still to close failed today.
  (s, date) => {
    if (!s.navyBar && !s.barPending) return null;
    return { ...without(s, "navyBar", "barPending"), navyFails: [...(s.navyFails ?? []),
      ...Object.entries(s.navyBar ?? {}).map(([base, until]) => ({ base, date: addDays(until, -84) })),
      ...(s.barPending ?? []).map((b) => ({ base: b.base ?? b.at, date, auth: b.auth }))] };
  },
  // Locations had only "orbit" or "jumpPoint".
  (s) => {
    if (s.loc && !("place" in s)) return null;
    return { ...without(s, "place"), loc: s.loc ?? (s.place === "jumpPoint" ? { mode: "clear", body: "main" } : { mode: "orbit", body: "main" }) };
  },
  // One ship at most was laid up: a list of her, with an id.
  (s) => {
    if (!("parked" in s)) return null;
    const one = s.parked;
    return { ...without(s, "parked"), ...(one ? { laidUp: [...(s.laidUp ?? []), { ...one, id: one.id ?? `${one.name}|${one.since}` }] } : {}) };
  },
  // Patrons that shared an id, and the job that took at Nyma (repairJobs).
  (s, date) => { const fixed = repairJobs(s as ShipState, date); return fixed === s ? null : fixed; },
  // Hands found asking round were kept together, all for one skill: each on their own, from no round (batch 0).
  (s) => {
    const old = s.foundHands;
    if (!old) return null;
    return { ...without(s, "foundHands"), handsFound: [...old.people.map((m) => ({ at: old.at, skill: old.skill, until: old.until, batch: 0, m })), ...(s.handsFound ?? [])] };
  },
  // A fight had one ship of theirs, and no record of the mounts used or sanded.
  (s) => {
    const c = s.combat;
    if (!c || (c.focus && Object.values(c.turns).every((t) => t.used && t.sanded))) return null;
    const fight = structuredClone(c) as CombatState;
    for (const t of Object.values(fight.turns)) { t.used ??= []; t.sanded ??= []; }
    if (!fight.focus) {
      fight.focus = "e0";
      fight.order = fight.order.map((k) => (k === "pirate" ? "e0" : k));
      for (const v of fight.salvos) v.foe ??= "e0";
    }
    return { ...s, combat: fight };
  },
  // Tasks were told apart by their labels, and two by a mark of their own.
  (s) => {
    type Old = Task & { waiting?: true; unstick?: boolean };
    if (!s.busy?.tasks.some((t) => !t.kind)) return null;
    return { ...s, busy: { ...s.busy, tasks: s.busy.tasks.map((t) => {
      if (t.kind) return t;
      const { waiting, unstick, ...rest } = t as Old;
      return { ...rest, kind: waiting ? "background" : unstick ? "dig" : kindOfTask(t) };
    }) } };
  },
];

/** What a task from before they had kinds is, by its label. */
const TASK_LABELS: readonly [RegExp, TaskKind][] = [
  [/^Skimming fuel$/, "skim"], [/^Waiting for the fuel to refine$/, "refine"], [/^Waiting$/, "wait"], [/^Plotting /, "plot"], [/^Searching the area$/, "sweep"],
  [/^Lying in wait$/, "lurk"], [/^Patching the hull$/, "patch"], [/^Repairing her /, "herRepair"], [/^Repairing /, "repair"], [/^Digging /, "dig"], [/^Shipyard repairs$/, "yardRepair"],
  [/^Replacing /, "replace"], [/^Refitting /, "refit"], [/^Annual overhaul$/, "overhaul"], [/^Buying /, "buy"], [/^Selling /, "sell"], [/^Boarding /, "board"], [/^Loading /, "load"],
  [/^Customs inspection$/, "customs"], [/^(Port police searching the ship|Searched by the port police)$/, "police"], [/^Held by the port authority$/, "held"], [/^In prison /, "prison"],
  [/^Doctoring /, "doctor"], [/^Arranging the port police$/, "bribe"], [/^Asking round for a hand$/, "hand"], [/^Asking round /, "ask"], [/^Calling on /, "call"], [/^Looking for a black market$/, "blackMarket"],
  [/^Meeting a fixer$/, "fixer"], [/^Seeking a letter of marque$/, "marque"], [/^Answering a distress call$/, "distress"], [/^(Salvaging|Taking a cargo pod aboard)$/, "salvage"], [/^Securing the prize$/, "prize"], [/^Before the prize court$/, "prizeCourt"],
];
const kindOfTask = (t: Task): TaskKind =>
  t.prospect ? (t.prospect.kind === "scan" ? "beltscan" : "mine") : t.scan ? "scan" : t.siteSearch ? "siteSearch" : t.plot ? "plot" : TASK_LABELS.find(([l]) => l.test(t.label))?.[1] ?? "refuel";

/** A save with every fix it needs made, or null if it needs none. */
export function broughtUpToDate(g: GameState): GameState | null {
  let ship: OldShip = g.ship ?? {}, changed = false;
  for (const fix of SAVE_FIXES) {
    const next = fix(ship, g.date);
    if (next) { ship = next; changed = true; }
  }
  return changed ? { ...g, ship: ship as ShipState } : null;
}

/** The same for a save as text (one loaded); as it was if it isn't a game, which readGame then says. */
export function textUpToDate(text: string): string {
  try {
    const g = JSON.parse(text) as GameState;
    if (typeof g.at !== "string" || typeof g.date !== "string") return text;
    const now = broughtUpToDate(g);
    return now ? JSON.stringify(now) : text;
  } catch { return text; }
}

// ---- As the terminal starts: what needs the charts or the crew ------------------------

/** The game put right with the charts to hand, before anything reads where she is. */
export function gameFixes(P: Play, u: Universe): void {
  const keep = (g: GameState) => { P.game = g; writeGame(g); };
  // A single record of the law goes to the authority where it began (law.ts).
  if (P.game!.ship.law) keep(migrateLaw(P.game!, u));
  // Docking or landing didn't drop the target: berthed, with no chase under way, she goes.
  if (P.game!.ship.target && !P.game!.ship.chase && berthed(P.game!)) { const { target: _t, ...ship } = P.game!.ship; keep({ ...P.game!, ship }); }
  // A chase from before targets were kept (chase.ts): dropped; any course it set is flown to its end.
  if (P.game!.ship.chase && !("stage" in P.game!.ship.chase)) { const { chase: _old, ...ship } = P.game!.ship; keep({ ...P.game!, ship }); }
}

/** In ship.repaired once a game from before pay was put by (payroll.ts PUT_BY) has had it for the pay days already paid. */
const PUT_BY_BACKDATED = "pay put by";

/** The crew put right, the stored record having been read (`P.crew`); `stored` is false for one just rolled. */
export function crewFixes(P: Play, stored: boolean): void {
  const seed = P.game!.ship.crewSeed;
  if (stored) {
    const once = withoutCopies(P.crew);
    if (once.length !== P.crew.length) { P.crew = once; writeCrew(seed, P.crew); }
    // When each came aboard: crew from before it was kept date from the oldest record in the save (the account's
    // first entry, or the log's oldest line).
    const firsts = [P.game!.ship.ledger?.[0]?.date, P.game!.ship.log?.at(-1)?.slice(0, 8)].filter((d): d is string => !!d && /^\d{3}-\d{4}$/.test(d));
    const oldest = firsts.sort((x, y) => dayOf(x) - dayOf(y))[0] ?? P.game!.date;
    const dated = datedCrew(P.crew, P.game!.date, oldest);
    if (dated) { P.crew = dated; writeCrew(seed, P.crew); }
  }
  // A fifth of each salary put by in the crew's own mustering-out cash (payroll.ts PUT_BY, the user's, 12 December
  // 2026), for the pay days paid before that came in, each since they came aboard: once, in a game from before then.
  if (!P.game!.ship.repaired?.includes(PUT_BY_BACKDATED)) {
    const g = P.game!, since = P.crew.map((m) => m.joined).filter((d): d is string => !!d).sort((x, y) => dayOf(x) - dayOf(y))[0] ?? g.date;
    const by = putByPay(seed, paidPayDays(g.ship.payDue, since)), kept = by?.kept ?? 0;
    if (by) P.crew = by.crew as CrewMember[];
    const line = `${g.date} A fifth of the crew's pay is now put by in their mustering-out cash each pay day; for the pay days since they came aboard, Cr${kept.toLocaleString()} in all.`;
    P.game = { ...g, ship: { ...g.ship, repaired: [...(g.ship.repaired ?? []), PUT_BY_BACKDATED], ...(kept ? { log: [line, ...(g.ship.log ?? [])].slice(0, LOG_CAP) } : {}) } };
    writeGame(P.game, by?.crew);
  }
  const r = P.crew.length ? repairCashOut(P.game!, P.crew) : null;
  if (r) {
    const crew = r.crew !== P.crew ? (P.crew = r.crew) : undefined;
    P.game = r.g;
    writeGame(P.game, crew);
  }
}

// ---- The fixes themselves, where they are long ----------------------------------------

/** Each authority's PRI, its date and last attack off the ship's record to the crew's, and off any laid-up ship's, where they no longer count. */
function priToCrew(ship: OldShip): Pick<ShipState, "pri" | "laws" | "laidUp"> {
  const split = (l: Record<string, unknown>) => { const { pri, since, lastAttack, ...rest } = l; return { pri, since, lastAttack, rest }; };
  const crew: NonNullable<ShipState["pri"]> = {}, laws: NonNullable<ShipState["laws"]> = {};
  for (const [id, l] of Object.entries((ship.laws ?? {}) as Record<string, Record<string, unknown>>)) {
    const x = split(l);
    if (typeof x.pri === "number" && (x.pri > 0 || x.lastAttack)) crew[id] = { pri: x.pri, ...(x.since ? { since: x.since as string } : {}), ...(x.lastAttack ? { lastAttack: x.lastAttack as { at: string; date: string } } : {}), ...(l.name ? { name: l.name as string } : {}) };
    if (Object.keys(x.rest).some((k) => k !== "name")) laws[id] = x.rest as NonNullable<ShipState["laws"]>[string];
  }
  const laidUp = ship.laidUp?.map((p) => (p.vessel.laws ? { ...p, vessel: { ...p.vessel, laws: Object.fromEntries(Object.entries(p.vessel.laws as Record<string, Record<string, unknown>>)
    .map(([id, l]) => [id, split(l).rest]).filter(([, r]) => Object.keys(r as object).some((k) => k !== "name"))) as NonNullable<ShipState["laws"]> } } : p));
  return { pri: crew, laws: Object.keys(laws).length ? laws : undefined, laidUp };
}

/**
 * Patrons sharing an id (fixed 28 November 2026): two asks round started in the same game hour had the same seed, so
 * their patrons had the same id, and taking one took the first with that id. Exact copies are dropped and the others
 * renamed `<id>#2` and on, as game.ts heardAfter now does as they are met.
 *
 * At Nyma on 139-1111 that took Corin Dellacroix's job (10 t to Escobarre, 10 days) when the captain took Rhea
 * Strand's (12 t to Terdis, 50 days): the user's word, 28 November 2026. Her job is put in its place, taken on
 * 140-1111, her goods in the hold; his goes back to being offered, his goods out of the hold.
 * The same object if nothing was wrong; the swap is noted in the log on `today`.
 */
function repairJobs(ship: ShipState, today: string): ShipState {
  const list = ship.patrons ?? [];
  if (new Set(list.map((p) => p.id)).size === list.length) return ship;
  const seen = new Map<string, string[]>(), ids = new Set<string>(), patrons: Patron[] = [];
  for (const p of list) {
    const copies = seen.get(p.id) ?? [];
    const text = JSON.stringify(p);
    if (copies.includes(text)) continue;
    seen.set(p.id, [...copies, text]);
    let id = p.id;
    for (let n = 2; ids.has(id); n++) id = `${p.id}#${n}`;
    ids.add(id);
    patrons.push(id === p.id ? p : { ...p, id });
  }
  let hold = ship.hold, log = ship.log ?? [];
  const NYMA = "1105|Beyo 2107|139-1111|10.998|ask|p";
  const corin = patrons.find((p) => p.id === NYMA && p.who === "Corin Dellacroix");
  const rhea = patrons.find((p) => p.id.startsWith(`${NYMA}#`) && p.who === "Rhea Strand");
  if (corin?.taken && rhea?.taken && !corin.done && !rhea.done && hold.some((l) => l.kind === "freight" && l.mission === NYMA)) {
    const taken = rhea.taken, due = addDays(taken, rhea.mission.days);
    const { taken: _t, due: _d, ...offered } = corin;
    patrons.splice(patrons.indexOf(corin), 1, offered);
    patrons.splice(patrons.indexOf(rhea), 1, { ...rhea, taken, due });
    hold = [...hold.filter((l) => !(l.kind === "freight" && l.mission === NYMA)),
      { kind: "freight", id: `${rhea.id}|lot`, tons: rhea.mission.tons ?? 0, from: rhea.at, to: rhea.mission.to, fee: 0, due, mission: rhea.id }];
    log = [`${today} Put right: the job taken at Nyma was Rhea Strand's, ${rhea.mission.tons} t to ${rhea.mission.toName} by ${due}, not Corin Dellacroix's (still on offer until ${corin.until}).`, ...log].slice(0, LOG_CAP);
  }
  return { ...ship, patrons, hold, log };
}

/**
 * A one-off repair to the player's save (the user's request, 2026-11-25): pooled credits turned off there before
 * cashing out was recorded (funds.ts syncPooled) left the account, Cr97,111,784 in all, and went on no one's record.
 * What each took, worked out from the ledger (the account at Cr242,108,254 before, Cr144,996,471 after, to the
 * credit), becomes their own cash, so pooling again buys them in with it. Only that crew (seed 1105), only those
 * whose record still shows what they mustered out with and who have nothing pooled now, and only once.
 */
const CASH_OUT_REPAIR = "cash-out 216-1108";
const CASH_OUT_1105: [string, number, number][] = [
  ["Niael Forrwick", 21000, 30_449_259], ["Rzuknaz", 20000, 28_999_294], ["Hwokho'ryu", 41000, 18_909_875], ["Dava Elmford", 12500, 18_124_559],
  ["Maro Hartan", 10000, 203_176], ["Garan Brannton", 10000, 203_176], ["Corel Elmwick", 27500, 98_008], ["Unaon Kellwick", 35000, 63_291], ["Ftahftahiyryu", 30000, 61_146],
];
function repairCashOut(g: GameState, crew: CrewMember[]): { g: GameState; crew: CrewMember[] } | null {
  if (g.ship.crewSeed !== 1105 || g.ship.repaired?.includes(CASH_OUT_REPAIR)) return null;
  const pooled = g.ship.pooled ?? {}, lines: string[] = [];
  const after = crew.map((m) => {
    const row = CASH_OUT_1105.find(([name, was]) => name === m.name && m.benefits?.cash === was);
    if (!row || !m.benefits || (pooled[memberKey(m)]?.units ?? 0) > 0) return m;
    lines.push(`${logDate(g)} ${m.name}'s record put right: Cr${row[2].toLocaleString()}, what they took from the ship's account when pooled credits were turned off on 216-1108.`);
    return { ...m, benefits: { ...m.benefits, cash: row[2] } };
  });
  return { crew: lines.length ? after : crew,
    g: { ...g, ship: { ...g.ship, repaired: [...(g.ship.repaired ?? []), CASH_OUT_REPAIR], ...(lines.length ? { log: [...lines, ...(g.ship.log ?? [])].slice(0, LOG_CAP) } : {}) } } };
}
