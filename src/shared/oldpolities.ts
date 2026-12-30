/**
 * Saves from before a polity went by its name (polity.ts; 24 December 2026): what was kept under the map's codes ("AsTv",
 * "JuPr") moved to the polities' own ids. A code that covers several polities, or many a clan, goes to the one we dealt
 * with: that of the world it was kept with (a job's, an attack's), else of our best contact in space of that code, else
 * of the nearest world of it. Told by the codes left in the save, so it does nothing the second time. So with what was kept
 * for a world that answered to nobody until its owner was read off the map (28 December 2026): it goes to the owner.
 */
import type { GameState } from "./game";
import { parsecs, type Universe, type World } from "./universe";
import { authorityOf, oneWorld, partOfMore, powerName, realmName, type Authority } from "./polity";
import { servesIn } from "./bases";
import { honourOf, type Service } from "./honours";
import { dayOf } from "./calendar";
import { logged } from "./shiplog";
import { cap } from "./text";

/** Where a save names a polity: fields holding its id (or, for `auth`, an Authority), and records kept by it. */
const FIELDS = new Set(["auth", "navy", "polity", "official", "toPower", "jobFor", "marqueBy", "orderedBy", "issuer", "enemy"]);
const RECORDS = new Set(["laws", "pri", "favours", "navyServed", "navyEscortUsed", "levels"]);

type Bag = Record<string, unknown>;
const bag = (x: unknown): x is Bag => !!x && typeof x === "object" && !Array.isArray(x);

/** Two of a record's entries that turn out to be one polity's: jobs and favours add up, a level or a PRI is the higher, a date the later. */
function joined(record: string, a: unknown, b: unknown): unknown {
  if (typeof a === "number" && typeof b === "number") return record === "levels" ? Math.max(a, b) : a + b;
  if (typeof a === "string" && typeof b === "string") return dayOf(a) > dayOf(b) ? a : b;
  if (!bag(a) || !bag(b)) return b;
  const offences = [...((a.offences as unknown[] | undefined) ?? []), ...((b.offences as unknown[] | undefined) ?? [])];
  return { ...a, ...b, ...(offences.length ? { offences } : {}), ...("pri" in a || "pri" in b ? { pri: Math.max(Number(a.pri ?? 0), Number(b.pri ?? 0)) } : {}) };
}

/** The game with its polities by name; null if it has none by code. */
export function namedPolities(g: GameState, u: Universe): GameState | null {
  // A code whose worlds go by something else now, with those worlds.
  const worlds = new Map<string, World[]>();
  for (const w of u.worlds) if (w.allegiance && authorityOf(w).id !== w.allegiance) (worlds.get(w.allegiance) ?? worlds.set(w.allegiance, []).get(w.allegiance)!).push(w);
  for (const w of u.worlds) if (w.owner && authorityOf(w).id !== `@${w.at}`) worlds.set(`@${w.at}`, [w]);
  // The great powers' ids are codes, and stay.
  const old = (id: unknown): id is string => typeof id === "string" && worlds.has(id) && (id.startsWith("@") || powerName(id) === id);
  const here = u.byHex.get(g.at), contacts = [...(g.ship.regulars ?? [])].filter((r) => servesIn(r)).sort((a, b) => b.done - a.done);
  const worldFor = (code: string, at?: string): World => {
    const from = [at, ...contacts.map((r) => r.at), g.ship.pri?.[code]?.lastAttack?.at, g.at].map((x) => (x ? u.byHex.get(x) : undefined));
    return from.find((w) => w?.allegiance === code) ?? worlds.get(code)!.reduce((a, b) => (here && parsecs(here, b) < parsecs(here, a) ? b : a));
  };
  const named = (code: string, at?: string): Authority => authorityOf(worldFor(code, at));

  const record = (key: string, x: Bag, at?: string): Bag => {
    let out: Bag = x;
    for (const k of Object.keys(x)) {
      const [code, service] = k.split("|") as [string, string | undefined];
      if (!old(code)) continue;
      const { [k]: was, ...rest } = out, attack = bag(was) && bag(was.lastAttack) ? String(was.lastAttack.at) : g.ship.pri?.[code]?.lastAttack?.at;
      const a = named(code, attack ?? at), id = service ? `${a.id}|${service}` : a.id, now = bag(was) && "name" in was ? { ...was, name: a.name } : was;
      out = { ...rest, [id]: id in rest ? joined(key, rest[id], now) : now };
    }
    return out;
  };
  const walk = (x: unknown, key: string, at?: string): unknown => {
    if (typeof x === "string") {
      if (FIELDS.has(key) && old(x)) return named(x, at).id;
      // A base job's words: where it is reported.
      return key !== "text" ? x : x.replace(/\bany (naval|scout) base of (\w{2,4})\b/g, (all, kind: string, code: string) => {
        if (!old(code)) return all;
        const w = worldFor(code, at), a = authorityOf(w);
        return oneWorld(a.id) ? `the ${kind} base at ${w.name}` : `any ${kind} base of ${a.name}`;
      });
    }
    if (Array.isArray(x)) { const out = x.map((y) => walk(y, key, at)); return out.some((y, i) => y !== x[i]) ? out : x; }
    if (!bag(x)) return x;
    if (key === "auth" && old(x.id)) return { ...x, ...named(x.id, at) };
    const own = [x.at, x.base].find((h): h is string => typeof h === "string" && u.byHex.has(h)) ?? at;
    const from = RECORDS.has(key) ? record(key, x, own) : x;
    let out = from;
    for (const k of Object.keys(from)) { const y = walk(from[k], k, k === "toPower" && typeof from.to === "string" ? from.to : own); if (y !== from[k]) out = out === from ? { ...from, [k]: y } : Object.assign(out, { [k]: y }); }
    return out;
  };

  const { scoutIntel, ...rest } = g.ship;
  let ship = walk(rest, "") as typeof rest & Pick<GameState["ship"], "scoutIntel">;
  // The Scouts' intelligence covers the whole of a power now: told afresh where that is more than it was (corsair.ts scoutIntel).
  const told = scoutIntel?.map((id) => (old(id) ? named(id).id : id)), kept = told?.filter((id, i) => id === scoutIntel![i] || !partOfMore(id, u));
  if (scoutIntel) ship = { ...ship, scoutIntel: kept!.length === scoutIntel.length && kept!.every((id, i) => id === scoutIntel[i]) ? scoutIntel : [...new Set(kept)] };
  if (ship === rest || (scoutIntel && ship.scoutIntel === scoutIntel && Object.entries(rest).every(([k, v]) => (ship as Bag)[k] === v))) return null;
  // Said where it changes what we can expect: honours with a part of a power that is no one government.
  const lines = contacts.filter((r) => honourOf(r.done) && old(u.byHex.get(r.at)?.allegiance)).flatMap((r) => {
    const a = authorityOf(u.byHex.get(r.at)!), service: Service = servesIn(r)!;
    return partOfMore(a.id, u) ? [`Our honours from the ${service === "naval" ? "Navy" : "Scouts"} at ${r.where} are with ${a.name}, and count a level less in the rest of ${realmName(a.id, u)}.`] : [];
  });
  const next = { ...g, ship };
  return lines.length ? { ...next, ship: { ...next.ship, log: logged(next, ...[...new Set(lines)].map(cap)) } } : next;
}
