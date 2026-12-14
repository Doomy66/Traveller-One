/**
 * What each crew member looks like on the bridge, and which chair they sit in.
 * Shared by the bridge (the figures) and the terminal (their portraits), so
 * both show the same person.
 *
 * The figures are Quaternius's two base bodies (public/assets/crew), so a
 * look is a choice among what they offer: male or female body, one of two
 * skin textures recoloured to a skin tone (very pale to very dark), a hairstyle, hair colour (greying with age), and
 * a uniform colour by department. Seeded by the person, so it never changes.
 */
import type { StationId } from "./stations";
import { CREW_KEY } from "./payroll";
import { checkStatsFor, outCold, type Stat } from "./skills";

/** As much of a crew member as their look and seat need (crew.ts's CrewMember has these). */
export interface Person {
  name: string;
  /** What their looks are picked by, if not their name, UPP and age (a record updated from a file: crew.ts updatedFrom). */
  lookKey?: string;
  upp: string;
  age: number;
  gender: string;
  species: string;
  /** Their main role ("" for none), and any others they hold as well. */
  post: string;
  posts?: string[];
  /** Their skills and characteristic DMs, when known (crew.ts records them), for choosing who sits where. */
  skills?: Record<string, { level: number; specs: Record<string, number> }>;
  dm?: Partial<Record<"STR" | "DEX" | "END" | "INT" | "EDU" | "SOC", number>>;
  /** The console they have been put at by hand (Admin), over the game's choice. */
  seat?: SeatId;
}

/** A chair at a console: a station's own, or a spare console's, by its place in the bridge's list of spares. */
export type SeatId = StationId | `spare${number}`;

/** Whether a seat is a spare console's. */
export function isSpare(seat: SeatId): seat is `spare${number}` {
  return seat.startsWith("spare");
}

export interface Look {
  body: "Male" | "Female";
  skin: "Dark" | "Light";
  /** The skin's tone: the texture's skin is recoloured to it, its shading kept (figure.ts). White for none (Aslan, Vargr). */
  skinTint: string;
  hair: string;
  beard: boolean;
  hairColour: string;
  /** The beard's, where it isn't the hair's: natural, under dyed hair. */
  beardColour?: string;
  uniform: string;
  /** An Aslan's or a Vargr's head (figure.ts HEADS), in place of the human one; none for a human. */
  head?: "lion" | "lioness" | "wolf";
  /** Their fur's colour, painted over the hands (and whatever else of the body's skin shows). */
  fur?: string;
  /** A Vargr's or an Aslan's coat (VARGR_COATS, ASLAN_COATS): the head's fur recoloured, the hands to match. None: as modelled. */
  coat?: string;
  /** Their build (shapeOf): height, and how broad the torso, arms and legs are, each a scale on the model's own (1). */
  shape?: Shape;
}

export interface Shape { height: number; torso: number; shoulders: number; arms: number; legs: number }

/** A characteristic from a UPP (pseudo-hex: A is 10), 7 if it can't be read. */
function stat(upp: string, i: number): number {
  const v = parseInt(upp.charAt(i), 36);
  return Number.isFinite(v) ? v : 7;
}

/**
 * Height and build from STR and END (house rule: the books give neither). STR is muscle: broad shoulders and thick
 * arms, and some of the legs. END is the sturdy frame: a deep chest and solid waist, and the rest of the legs. Height
 * comes a little from both, but mostly from the person (on dice of their own, as people are tall or short whatever
 * their strength). Aslan stand a head taller than humans.
 *
 * The male model is built like a bodybuilder, its shoulders and trapezius above all: an average man (STR 7) is drawn
 * in a good deal there, and in the arms a little, so only the strong keep the model's bulk and the strongest go past
 * it. The female model is nearer the average as made.
 */
export function shapeOf(p: Person, body: "Male" | "Female" = "Male"): Shape {
  const str = stat(p.upp, 0) - 7, end = stat(p.upp, 2) - 7;
  const roll = picker(`${personKey(p)}|shape`);
  // About ±5%, the middle more often: the sum of two picks.
  const own = (roll(Array.from({ length: 101 }, (_, i) => i)) + roll(Array.from({ length: 101 }, (_, i) => i)) - 100) / 100 * 0.05;
  const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
  const species = /aslan/i.test(p.species) ? 1.08 : 1;
  const male = body === "Male";
  return {
    height: clamp(species * (1 + 0.006 * (str + end) + own), 0.86, 1.2),
    torso: clamp((male ? 0.95 : 1) + 0.035 * end + 0.015 * str, 0.75, 1.3),
    shoulders: clamp((male ? 0.74 : 0.9) + 0.05 * str + 0.012 * end, 0.6, 1.2),
    arms: clamp((male ? 0.88 : 0.97) + 0.045 * str + 0.01 * end, 0.72, 1.3),
    legs: clamp((male ? 0.96 : 1) + 0.03 * str + 0.022 * end, 0.78, 1.3),
  };
}

/** The person's key: the same as crew.ts's (name, UPP, age), or the one their looks were first picked by. */
export function personKey(p: Person): string {
  return p.lookKey ?? `${p.name}|${p.upp}|${p.age}`;
}

/** FNV-1a, then a small generator: the same picks for the same person. */
function picker(key: string): <T>(list: readonly T[]) => T {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  let s = h >>> 0;
  const next = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
  return (list) => list[Math.floor(next() * list.length)]!;
}

// Long hair is cut for the female head and sits badly on the male one.
const HAIR_MALE = ["Hair_SimpleParted", "Hair_Buzzed"];
const HAIR_FEMALE = ["Hair_Long", "Hair_Buns", "Hair_BuzzedFemale", "Hair_SimpleParted"];
/** Hair dye: vivid colours, and the bleached and silvered. */
const DYES = ["#2a5bd7", "#1e9a9a", "#1f8a4c", "#6a3bb5", "#c0307a", "#e27ab0", "#b0182e", "#e6e2d6", "#b8bcc4", "#d0642a", "#a68fd4", "#3fb8e0"];
const HAIR_COLOURS = ["#1b1410", "#2e1f16", "#4a2e1c", "#6b4226", "#8a5a2b", "#b88a4a", "#d2b06a", "#7a2e14"];
/**
 * Skin tones, very pale to very dark, as the texture's average skin should come out (the textures themselves are
 * a mid tan, about #aa7652). The middle of the range a little more often than either end.
 */
const SKIN_TONES: readonly { tone: string; weight: number }[] = [
  { tone: "#dcae94", weight: 2 }, { tone: "#d6a688", weight: 3 }, { tone: "#c49270", weight: 3 }, { tone: "#b6825e", weight: 3 },
  { tone: "#aa7652", weight: 3 }, { tone: "#966846", weight: 3 }, { tone: "#80563a", weight: 3 }, { tone: "#6a462e", weight: 3 },
  { tone: "#543624", weight: 3 }, { tone: "#40281c", weight: 2 }, { tone: "#301e16", weight: 2 },
];

/** Uniform colours by department. */
export const UNIFORM_BY_POST: Readonly<Record<string, string>> = {
  captain: "#1f2d4d", "captain-pilot": "#1f2d4d", officer: "#1f2d4d", administrator: "#2a3442",
  pilot: "#2f4a6e", "small-craft-pilot": "#2f4a6e", astrogator: "#2f4a6e", "pilot-astrogator": "#2f4a6e",
  engineer: "#6a4a2a", maintenance: "#6a4a2a", "astrogator-engineer": "#6a4a2a",
  gunner: "#6b2f35", marine: "#4d5b33",
  "sensor-operator": "#24585a",
  steward: "#3c3f46", medic: "#e4e6ea", scientist: "#5a4a6e", "small-craft-crew": "#3c3f46",
};

/** Hair colour with age: a little grey from 45, mostly grey from 60, white from 72. */
function aged(hex: string, age: number): string {
  const grey = age >= 72 ? 0.9 : age >= 60 ? 0.65 : age >= 45 ? 0.3 : 0;
  if (!grey) return hex;
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const target = age >= 72 ? 225 : 150;
  return `#${c.map((v) => Math.round(v + (target - v) * grey).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Aslan coats (the user's wish, 28 November 2026): the lion's and lioness's textures recoloured
 * (scripts/heads/aslan-coats.py, Aslan_<Lion|Lioness>_Coat_<key>.jpg; natural is the head's own), the hands the
 * coat's average colour (lion, lioness). Mostly the natural tawny, then golden, less often sandy, russet or dark.
 */
export const ASLAN_COATS: readonly { key: string; hand: readonly [string, string] }[] = [
  { key: "natural", hand: ["#b98a4e", "#c49558"] }, { key: "natural", hand: ["#a87a42", "#b98a4e"] }, { key: "natural", hand: ["#c49558", "#c49558"] },
  { key: "golden", hand: ["#bb9f5e", "#baa77c"] }, { key: "golden", hand: ["#bb9f5e", "#baa77c"] },
  { key: "sandy", hand: ["#cab592", "#c9bba3"] }, { key: "russet", hand: ["#8a4a2a", "#885e49"] }, { key: "dark", hand: ["#553c28", "#534336"] },
];
/**
 * Vargr coats (2026-11-21): the wolf head's texture recoloured (scripts/heads/coats.py, Vargr_Coat_<key>.jpg; natural
 * is the head's own), the hands the coat's average colour. More often the natural grey-and-tan and grey, then brown,
 * less often black, red or cream.
 */
export const VARGR_COATS: readonly { key: string; hand: string }[] = [
  { key: "natural", hand: "#817666" }, { key: "natural", hand: "#817666" }, { key: "natural", hand: "#817666" },
  { key: "grey", hand: "#878685" }, { key: "grey", hand: "#878685" }, { key: "grey", hand: "#878685" },
  { key: "brown", hand: "#765f48" }, { key: "brown", hand: "#765f48" },
  { key: "black", hand: "#393736" }, { key: "red", hand: "#996f50" }, { key: "cream", hand: "#cbc0b0" },
];

export function lookOf(p: Person): Look {
  const pick = picker(personKey(p));
  const body: Look["body"] = /^f/i.test(p.gender) ? "Female" : /^m/i.test(p.gender) ? "Male" : pick(["Male", "Female"] as const);
  // Aslan (a lion's head, a lioness's for a woman) and Vargr (a wolf's, in one of the coats): no hair or beard, fur on the hands.
  const kind = /aslan/i.test(p.species) ? "aslan" : /vargr/i.test(p.species) ? "vargr" : null;
  if (kind) {
    const vargr = kind === "vargr" ? pick(VARGR_COATS) : null, aslan = vargr ? null : pick(ASLAN_COATS);
    const coat = vargr ?? { key: aslan!.key, hand: aslan!.hand[body === "Female" ? 1 : 0] };
    return {
      body, skin: "Light", skinTint: "#ffffff", fur: coat.hand, hair: "", beard: false, hairColour: "#000000",
      uniform: UNIFORM_BY_POST[p.post] ?? "#3c3f46", head: kind === "vargr" ? "wolf" : body === "Female" ? "lioness" : "lion",
      ...(coat.key !== "natural" ? { coat: coat.key } : {}), shape: shapeOf(p, body),
    };
  }
  const skin = pick(["Dark", "Light"] as const);
  const hair = pick(body === "Male" ? HAIR_MALE : HAIR_FEMALE);
  const beard = body === "Male" && hair !== "Hair_Long" && pick([true, false, false]);
  const hairIndex = HAIR_COLOURS.indexOf(pick(HAIR_COLOURS));
  // The skin tone drawn last, so everything drawn before it stays as it was.
  const toneIndex = (() => { let x = pick(Array.from({ length: 1000 }, (_, i) => i)) / 1000 * SKIN_TONES.reduce((t, s) => t + s.weight, 0);
    for (const [i, s] of SKIN_TONES.entries()) if ((x -= s.weight) < 0) return i; return 4; })();
  // Darker skins have dark hair: black to dark brown.
  const natural = aged(HAIR_COLOURS[toneIndex >= 7 ? hairIndex % 3 : hairIndex]!, p.age);
  // Dyed hair, on dice of its own: a quarter of the young, fewer with age (no grey shows through it). The beard stays natural.
  const dyeChance = p.age < 30 ? 0.25 : p.age < 45 ? 0.15 : p.age < 60 ? 0.08 : 0.04;
  const dye = picker(`${personKey(p)}|dye`);
  const dyed = dye(Array.from({ length: 100 }, (_, i) => i)) < dyeChance * 100 ? dye(DYES) : null;
  return {
    body, skin, skinTint: SKIN_TONES[toneIndex]!.tone, hair, beard, hairColour: dyed ?? natural, ...(dyed && beard ? { beardColour: natural } : {}),
    uniform: UNIFORM_BY_POST[p.post] ?? "#3c3f46", shape: shapeOf(p, body),
  };
}

/**
 * Who works each console, best fit first. Each person takes one chair; a
 * chair nobody fits stays empty. The Admin desk takes whoever is
 * left from the ship's business: captain, purser, medic, steward.
 */
export const STATION_POSTS: Readonly<Record<StationId, readonly string[]>> = {
  piloting: ["pilot", "captain-pilot", "pilot-astrogator", "small-craft-pilot"],
  astrogation: ["astrogator", "pilot-astrogator", "astrogator-engineer"],
  engineering: ["engineer", "astrogator-engineer", "maintenance"],
  gunnery: ["sensor-operator", "gunner", "marine"],
  comms: ["steward", "administrator", "officer", "captain"],
  office: ["captain", "administrator", "officer", "medic", "steward", "scientist", "maintenance"],
};

/** Every role someone holds: their main one first, then the others; none if they hold none. */
export function rolesOf(p: { post: string; posts?: readonly string[] }): string[] {
  const rest = (p.posts ?? []).filter((x) => x && x !== p.post);
  return p.post ? [p.post, ...rest] : rest;
}

/** The order chairs are filled in, so the flight posts get their own people first. */
export const FILL_ORDER: StationId[] = ["piloting", "astrogation", "engineering", "gunnery", "comms", "office"];

/** The roll each console's work takes: its skill and the characteristic DMs that go with it (the best of them counts). */
const STATION_ROLL: Readonly<Record<StationId, { skill: string; spec?: string; stats: readonly Stat[] }>> = {
  piloting: { skill: "Pilot", spec: "spacecraft", stats: ["DEX"] },
  astrogation: { skill: "Astrogation", stats: ["EDU"] },
  engineering: { skill: "Engineer", spec: "j-drive", stats: ["EDU"] },
  gunnery: { skill: "Electronics", spec: "sensors", stats: ["INT"] },
  comms: { skill: "Broker", stats: ["EDU", "SOC"] },
  office: { skill: "Admin", stats: ["EDU"] },
};

/** How well someone does a console's work: skill (-3 untrained) plus the characteristic DM. */
export function rollFor(m: Person, st: StationId): number {
  const r = STATION_ROLL[st];
  const s = m.skills?.[r.skill];
  const level = !s ? -3 : r.spec !== undefined ? (s.specs[r.spec] ?? s.level) : Math.max(s.level, ...Object.values(s.specs));
  return level + Math.max(...checkStatsFor(r).map((k) => m.dm?.[k] ?? 0));
}

/** In a console's seat order: anyone trained in Electronics (sensors) with no console of their own to go to. */
const SENSORS_HAND = "*sensors";
/** In the Broker console's seat order: anyone trained in Broker with no console of their own to go to. */
const BROKER_HAND = "*broker";

/**
 * The Sensors console is also where the guns are worked (the user's, 28 November 2026): with no sensor operator, the
 * chair goes to someone who can work the sensors before a gunner or a marine, who have the turrets.
 */
const seatOrder = (st: StationId): readonly string[] =>
  st === "gunnery" ? ["sensor-operator", SENSORS_HAND, ...STATION_POSTS.gunnery.filter((x) => x !== "sensor-operator")]
  : st === "comms" ? [...STATION_POSTS.comms, BROKER_HAND]
  : STATION_POSTS[st];

/** Trained in Electronics (sensors), and holding no role whose own console they would leave empty (a gunner's is this one). */
/**
 * With nobody aboard in a Broker post (the user's, 1 December 2026): trained in Broker, holding no post of the Admin
 * console's (which comes after it), and no gunner or marine. Anyone free by then has no flight console to leave: those
 * are filled first.
 */
const brokerHand = (m: Person) => !!m.skills?.Broker && !rolesOf(m).some((r) => r === "gunner" || r === "marine" || STATION_POSTS.office.includes(r));
const sensorsHand = (m: Person) => !!m.skills?.Electronics && [null, "gunnery"].includes(roleStation(m)) && !rolesOf(m).some((r) => r === "gunner" || r === "marine");

/**
 * Which crew member (by index) sits at each console, if anyone. Anyone put at a
 * console by hand, a station's or a spare, sits there (the first, if two were);
 * every other station takes, of those in its first post that anyone free holds,
 * the best at its work (so a second, better engineer takes the engineering chair). Sensors goes to a sensor
 * operator, else the best free hand at Electronics (sensors) with no console of their own, else a gunner or marine.
 * Broker, with no steward, administrator, officer or captain free, goes to the best free hand trained in Broker.
 * Spare consoles are only ever filled by hand.
 */
export function seatsFor<P extends Person>(crew: readonly P[]): Partial<Record<SeatId, number>> {
  const taken = new Set<number>();
  const out: Partial<Record<SeatId, number>> = {};
  // Anyone away (a prize crew: marque.ts), refusing duty, dead (crew.ts) or out cold (skills.ts outCold), sits nowhere.
  for (const [k, m] of crew.entries()) {
    const x = m as { away?: string; refusing?: string; dead?: string; wounds?: { STR: number; DEX: number } };
    if (x.away || x.refusing || x.dead || outCold({ upp: m.upp, wounds: x.wounds })) taken.add(k);
  }
  for (const [k, m] of crew.entries()) {
    if (m.seat && out[m.seat] === undefined && !taken.has(k)) { out[m.seat] = k; taken.add(k); }
  }
  for (const st of FILL_ORDER) {
    if (out[st] !== undefined) continue;
    for (const post of seatOrder(st)) {
      const free = crew.map((m, k) => ({ m, k })).filter(({ m, k }) => !taken.has(k) && (post === SENSORS_HAND ? sensorsHand(m) : post === BROKER_HAND ? brokerHand(m) : rolesOf(m).includes(post)));
      if (!free.length) continue;
      const best = free.reduce((a, b) => (rollFor(b.m, st) > rollFor(a.m, st) ? b : a));
      out[st] = best.k;
      taken.add(best.k);
      break;
    }
  }
  return out;
}

/** The station someone's role belongs to (their main role first), whose console a spare becomes when they sit at it; null for none. */
export function roleStation(p: Person): StationId | null {
  for (const post of rolesOf(p)) {
    const st = FILL_ORDER.find((s) => STATION_POSTS[s].includes(post));
    if (st) return st;
  }
  return null;
}

/** The crew as stored for this game (crew.ts writes them), or none. */
/** The crew stored for this game who are alive (crew.ts dead): those who need life support. */
export const livingCrew = (seed: number): Person[] => storedCrew(seed).filter((m) => !(m as { dead?: string }).dead);

export function storedCrew(seed: number): Person[] {
  try {
    const held = JSON.parse(localStorage.getItem(CREW_KEY) ?? "null") as { seed: number; crew: Person[] } | null;
    return held && held.seed === seed ? held.crew : [];
  } catch {
    return [];
  }
}
