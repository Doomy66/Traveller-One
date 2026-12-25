/**
 * Before anybody has noticed us (the user's, 25 December 2026: we can slip off the ship for surprise). There are no turns:
 * ours walk where they are sent, six seconds at a time, and the enemy's sentries go their rounds. One of theirs with a line
 * to any of ours may notice: Recon against Stealth (Core p84), the least stealthy of ours in their sight rolling for
 * all, once as we come into view, again within ten metres, and again each minute we stay there (house rule). Seen, both sides
 * roll Initiative and the fight begins; if we strike first it is an ambush (Core p73).
 */
import type { Roll } from "../combat/engine";
import { totalDM } from "../skills";
import { able, burdens, check, fighter, look, opened, say, skillDMs, type Fighter, type Ground } from "./fight";
import { above, inAir, under } from "./field";
import { line, metres, waysFrom, wayTo } from "./sight";

export interface Quiet {
  /** Six-second steps so far. */
  tick: number;
  /** Those of theirs on watch: the squares each goes between, and which is next. */
  watch: Record<string, { beat: number[]; to: number }>;
  /** Those of theirs asleep, who notice nothing. */
  asleep: string[];
  /** When each of theirs last had the chance to notice us, and whether that was near to. */
  tried: Record<string, { tick: number; near: boolean }>;
}

const WALK = 6, STROLL = 3, NEAR = 10, AGAIN = 10;

/** Walk toward a square, `most` metres of it, opening a door in the way (which takes the rest of the time). Nobody ends on another's square. */
function walk(g: Ground, f: Fighter, to: number, most: number): boolean {
  const { field, s } = g, held = new Set(s.fighters.filter((x) => x !== f && !x.down).map((x) => x.at)), foes = new Set(s.fighters.filter((x) => x.team !== f.team && !x.down).map((x) => x.at));
  const from = f.at;
  let left = most;
  for (const st of wayTo(waysFrom(field, s, f.at, { through: true }), to)) {
    if (st.door !== undefined && !s.open[st.door]) { s.open[st.door] = true; return true; }
    left -= st.cost;
    if (left < -1e-9 || foes.has(st.to)) break;
    if (!held.has(st.to)) f.at = st.to;
  }
  return f.at !== from;
}

/** What somebody's keeping out of sight is worth. */
export const stealthDMs = (g: Ground, f: Fighter) => [...skillDMs(f, "Stealth", undefined, "DEX"), ...burdens(g, f, true)];
/** Who of ours a given one of theirs has in sight, and how far off the nearest is. */
const inView = (g: Ground, e: Fighter): { who: Fighter[]; d: number } => { const who = g.s.fighters.filter((f) => f.team === 0 && able(f) && !!line(g.field, g.s, e.at, f.at)); return { who, d: Math.min(Infinity, ...who.map((f) => metres(g.field, e.at, f.at))) }; };

/** Whether any of theirs notices us now; the first who does gives the alarm. */
function noticed(g: Ground): boolean {
  const { s } = g, q = s.quiet!;
  for (const e of s.fighters) {
    if (e.team !== 1 || !able(e) || q.asleep.includes(e.id)) continue;
    const { who, d } = inView(g, e), had = q.tried[e.id], near = d <= NEAR;
    if (!who.length || (had && q.tick - had.tick < AGAIN && (had.near || !near))) continue;
    q.tried[e.id] = { tick: q.tick, near };
    const sneak = (f: Fighter) => totalDM(stealthDMs(g, f)), worst = who.reduce((a, b) => (sneak(b) < sneak(a) ? b : a));
    const theirs = check(s, e.name, "noticing anything", [...skillDMs(e, "Recon", undefined, "INT"), ...burdens(g, e, false)]), ours = check(s, worst.name, "keeping out of sight", stealthDMs(g, worst));
    const roll: Roll = { ...ours, target: theirs.total, effect: ours.total - theirs.total };
    if (theirs.total > ours.total) { say(g, `${e.name} has seen ${worst.name}, and gives the alarm.`, [worst, e], roll); return true; }
    say(g, `${worst.name} slips by ${s.known[0][e.id]?.now ? e.name : "somebody"} unseen.`, [worst], roll);
  }
  return false;
}

/** The fight begins: `first`, if it is we who strike and they don't know we are there. */
export function alarm(g: Ground, first: boolean): void {
  if (!g.s.quiet) return;
  delete g.s.quiet;
  if (first) g.s.ambush = 0;
  say(g, first ? "We strike first." : "The alarm is given.", g.s.fighters.filter((f) => f.team === 0));
  opened(g);
}

/**
 * Six seconds: those of ours in `who` toward a square, side by side when they get there; the sentries on their rounds; and
 * who sees whom. "there" when nobody has farther to go, "seen" if the alarm is given, "sighted" if somebody new
 * comes into view, "won" if we stand in the room we came for with nobody there to stop us.
 */
export function creep(g: Ground, to: number, who: readonly string[]): "there" | "seen" | "sighted" | "won" | null {
  const { field, s } = g, q = s.quiet;
  if (!q) return "there";
  q.tick++;
  const going = who.flatMap((id) => { const f = fighter(g, id); return f && f.team === 0 && able(f) ? [f] : []; });
  const held = new Set(s.fighters.filter((x) => !x.down && !going.includes(x)).map((x) => x.at));
  let moved = false;
  // Those on foot, then those in the air, over the same place.
  for (const [party, goal] of [[going.filter((f) => !inAir(field, f.at)), under(field, to)], [going.filter((f) => inAir(field, f.at)), above(field, under(field, to))]] as const) {
    if (!party.length || goal < 0) continue;
    const ways = waysFrom(field, s, goal, { through: true });
    const spots = [...ways.cost].filter(([i]) => !held.has(i)).sort((a, b) => a[1] - b[1]).slice(0, party.length).map(([i]) => i), free = new Set(spots.filter((i) => !party.some((f) => f.at === i)));
    for (const f of party.filter((x) => !spots.includes(x.at)).sort((a, b) => (ways.cost.get(a.at) ?? 1e9) - (ways.cost.get(b.at) ?? 1e9))) {
      const spot = [...free][0];
      if (spot === undefined) break;
      free.delete(spot);
      if (walk(g, f, spot, WALK)) moved = true;
    }
  }
  for (const [id, w] of Object.entries(q.watch)) {
    const f = fighter(g, id);
    if (!f || !able(f) || w.beat.length < 2) continue;
    if (f.at === w.beat[w.to]) w.to = (w.to + 1) % w.beat.length;
    walk(g, f, w.beat[w.to]!, STROLL);
  }
  const fresh = look(g, [0])[0];
  if (s.goal && !s.fighters.some((f) => f.team === 1 && able(f) && field.squares[f.at]!.room === s.goal!.room) && s.fighters.some((f) => f.team === 0 && able(f) && field.squares[f.at]!.room === s.goal!.room)) { s.over = 0; return "won"; }
  if (noticed(g)) { alarm(g, false); return "seen"; }
  return fresh.length ? "sighted" : moved ? null : "there";
}
