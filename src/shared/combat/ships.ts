/**
 * The ships in a fight and the crews who fight them (docs/combat-research.md,
 * Core Rulebook 2022 pp164-177, High Guard 2022 pp26-44).
 *
 * Each side's ship comes from a Traveller-Ship-Design design: hull points,
 * armour, Thrust, sensors, its turrets and barbettes with their weapons, sand
 * canisters and missiles. The player's crew are the game's own, each duty
 * taken by whoever sits at its console or else the best aboard for it; the
 * pirates' are rolled for the fight at skill 1 or 2.
 *
 * Pirates fly armed free traders and scout/couriers, the Core Rulebook says
 * (p156), and some far traders and safari ships; now and then a corsair, a
 * proper raider. A design that carries an empty turret has a pulse laser and a
 * sandcaster fitted, as pirates would.
 */
import { parse } from "@shipdesign/io/save";
import { sheet } from "@shipdesign/engine/sheet";
import type { Design } from "@shipdesign/engine/design";
import { TURRET_WEAPONS, type TurretWeapon } from "@shipdesign/rules/weapons";
import { DESIGNS } from "../ship";
import { skillOf, type CrewMember } from "../crew";
import { seatsFor, roleStation } from "../looks";

/** Range bands, nearest first (Core p165). */
export const BANDS = ["adjacent", "close", "short", "medium", "long", "veryLong", "distant"] as const;
export type Band = (typeof BANDS)[number];
export const BAND_NAME: Readonly<Record<Band, string>> = {
  adjacent: "Adjacent", close: "Close", short: "Short", medium: "Medium", long: "Long", veryLong: "Very Long", distant: "Distant",
};

/** One kind of weapon in a mount (same-type weapons fire together: Core p168). */
export interface WeaponGroup {
  kind: TurretWeapon | "barbette";
  label: string;
  /** How many of it in the mount. */
  count: number;
  /** The furthest band it reaches; null for missiles and sand (special). */
  range: Band | null;
  /** Damage dice a hit rolls, before the extra +1 a die for each further weapon of the kind. */
  dice: number;
  /** DM to hit: pulse lasers +2, beam lasers +4 (Core p167). */
  hitDM: number;
  /** Armour it ignores (AP). */
  ap: number;
  /** Damage after armour is multiplied by this (barbettes ×3). */
  multiple: number;
  laser: boolean;
  missile: boolean;
  sand: boolean;
}

/** A turret, fixed mount or barbette: one gunner, one type firing a round. */
export interface Mount {
  id: string;
  label: string;
  groups: WeaponGroup[];
  /** Sand canisters and missiles held here. */
  sand: number;
  missiles: number;
  /** The round it can't fire or react in, being reloaded (reloaded in the Actions step before). */
  reloading?: number;
  /** Patched under fire: the state it was in, and when (the fight's minutes) the patch gives way (Core p172: 1D hours). */
  patchedFrom?: "damaged" | "disabled";
  patchUntil?: number;
  /** A fixed mount (pointed by the pilot), not a turret: no point defence from it (Core p171). */
  fixed?: boolean;
  /** Damaged by a critical hit: DM-1 (a Severity 1 weapon hit), out of action, or gone. */
  state: "ok" | "damaged" | "disabled" | "destroyed";
}

/** The crew member doing a duty: who, and their DM for it (skill plus characteristic DM). */
export interface Hand {
  name: string;
  dm: number;
  /** Their bare skill level (for evasive action, which takes the pilot's Pilot skill: Core p171). */
  skill: number;
}

export interface Crew {
  pilot: Hand;
  /** One a mount, in the mounts' order; null where nobody can be spared to man it. */
  gunners: (Hand | null)[];
  sensors: Hand;
  engineer: Hand;
  /** Tactics (naval) at the start, and Leadership during the fight. */
  tactics: Hand;
  leadership: Hand;
  /** Everyone aboard, and those who can fight off boarders (marines, or anyone with a gun skill). */
  aboard: number;
  fighters: number;
  /** Marines on duty (Core p175: a defender with none is at DM-2 in a boarding action). */
  marines?: number;
  /** The best at a boarding fight: Gun Combat or Melee and the characteristic. */
  boarders: Hand;
}

/** The critical-hit locations (Core pp168-170) and their Severity so far, 0 to 6. */
export const LOCATIONS = ["sensors", "power", "fuel", "weapon", "armour", "hull", "mdrive", "cargo", "jdrive", "crew", "bridge"] as const;
export type Location = (typeof LOCATIONS)[number];
export const LOCATION_NAME: Readonly<Record<Location, string>> = {
  sensors: "Sensors", power: "Power plant", fuel: "Fuel", weapon: "Weapon", armour: "Armour", hull: "Hull",
  mdrive: "Manoeuvre drive", cargo: "Cargo", jdrive: "Jump drive", crew: "Crew", bridge: "Bridge",
};

export interface CombatShip {
  name: string;
  type: string;
  tons: number;
  tl: number;
  hullMax: number;
  hull: number;
  armour: number;
  /** Armour as built (critical hits to the armour wear it down). */
  armourMax?: number;
  /** Thrust as built; what works now is thrustNow (combat/engine.ts). */
  thrust: number;
  /** DM the sensor suite gives its checks (Core p181: Basic −4, Civilian −2, Military 0, Improved +1, Advanced +2). */
  sensorDM: number;
  mounts: Mount[];
  crew: Crew;
  /** Tons of cargo it can carry off (pirates), or carries. */
  hold: number;
  /** Critical hits taken: Severity by location. */
  crits: Partial<Record<Location, number>>;
  /** Critical hits patched in the fight (Core p172: they hold for 1D hours), at the Severity they were. */
  patched?: Partial<Record<Location, number>>;
  /** When each patch still holding gives way: the fight's minutes. */
  patchUntil?: Partial<Record<Location, number>>;
  /** Ship software (Core p161): Fire Control/n, DM+n to the gunners' attacks each round; Evade/n, DM-n to every attack on the ship. */
  fireControl?: number;
  evade?: number;
  /** Reloads in the magazine: sand canisters and missiles beyond those in the turrets. */
  stores?: { sand: number; missiles: number };
  /** Who is aboard (the player's ship), and the damage crew hits did to each of them (injury.ts lands it after the fight). */
  people?: string[];
  injuries?: { name: string; dmg: number }[];
  /** Further results of hits, for after the fight: fuel and cargo lost (fractions), people hurt. */
  fuelLost: number;
  /** Fuel aboard when the fight began, tons (the player's ship): leaks are counted in tons (Core p170). */
  fuelTons?: number;
  /** The damage it came into the fight with (the player's ship), so only what is new becomes faults afterwards. */
  atStart?: { crits: Partial<Record<Location, number>>; mounts: Record<string, Mount["state"]> };
  /** What its parts cost new, Cr (the player's ship): for replacing what is destroyed. */
  prices?: { jump: number; mounts: Record<string, number> };
  cargoLost: number;
  hurt: number;
}

const SENSOR_DM: Readonly<Record<string, number>> = { basic: -4, civilian: -2, military: 0, improved: 1, advanced: 2 };

function groupOf(kind: TurretWeapon, count: number): WeaponGroup {
  const r = TURRET_WEAPONS[kind];
  const dice = /^(\d+)D/.exec(r.damage)?.[1];
  const ap = r.traits.map((t) => /AP (\d+)/.exec(t)?.[1]).find(Boolean);
  const range = r.range === "special" ? null : (r.range as Band);
  return {
    kind, label: r.label, count, range, dice: dice ? Number(dice) : 0,
    hitDM: kind === "pulseLaser" ? 2 : kind === "beamLaser" ? 4 : kind === "laserDrill" ? -3 : 0,
    ap: ap ? Number(ap) : 0, multiple: 1,
    laser: kind === "pulseLaser" || kind === "beamLaser", missile: kind === "missileRack", sand: kind === "sandcaster",
  };
}

/** A weapon group for a turret weapon (pirates' own fittings). */
export const groupOfWeapon = (kind: TurretWeapon, count: number): WeaponGroup => groupOf(kind, count);

/** The mounts a design carries: turrets and fixed mounts (each weapon type a group), and barbettes. */
function mountsOf(design: Design, armEmpty: boolean): { mounts: Mount[]; stores: { sand: number; missiles: number } } {
  const out: Mount[] = [];
  const sandHeld = (design.ordnance ?? []).reduce((t, o) => t + ("canister" in o ? o.count : 0), 0);
  const missilesHeld = (design.ordnance ?? []).reduce((t, o) => t + ("missile" in o ? o.count : 0), 0);
  for (const w of design.weapons ?? []) {
    const n = "quantity" in w && w.quantity ? w.quantity : 1;
    for (let k = 0; k < n; k++) {
      if (w.kind === "turret") {
        let weapons = [...(w.weapons ?? [])];
        if (!weapons.length && armEmpty) weapons = ["pulseLaser", "sandcaster"];
        if (!weapons.length) continue;
        const counts = new Map<TurretWeapon, number>();
        for (const x of weapons) counts.set(x, (counts.get(x) ?? 0) + 1);
        const groups = [...counts].map(([kind, c]) => groupOf(kind, c));
        const label = `${w.mount === "fixed" ? "Fixed mount" : `${w.mount[0]!.toUpperCase()}${w.mount.slice(1)} turret`} ${out.length + 1}`;
        out.push({ id: `m${out.length}`, label, groups, sand: 0, missiles: 0, state: "ok", ...(w.mount === "fixed" ? { fixed: true } : {}) });
      } else if (w.kind === "barbette" && (w.weapon === "pulseLaser" || w.weapon === "beamLaser" || w.weapon === "particle")) {
        // The direct-fire barbettes; damage after armour ×3 (High Guard p29).
        const base = groupOf(w.weapon === "particle" ? "particleBeam" : w.weapon, 1);
        const dice = w.weapon === "pulseLaser" ? 3 : w.weapon === "beamLaser" ? 2 : 4;
        out.push({ id: `m${out.length}`, label: `Barbette ${out.length + 1}`, groups: [{ ...base, kind: "barbette", label: `${base.label} barbette`, dice, multiple: 3 }], sand: 0, missiles: 0, state: "ok" });
      }
    }
  }
  // Sand and missiles shared out among the mounts that use them: 20 canisters and 12 missiles a turret at most.
  const sanders = out.filter((m) => m.groups.some((g) => g.sand)), racks = out.filter((m) => m.groups.some((g) => g.missile));
  for (const m of sanders) m.sand = Math.min(20, Math.ceil((sandHeld || 20 * sanders.length) / sanders.length));
  for (const m of racks) m.missiles = Math.min(12, Math.ceil((missilesHeld || 12 * racks.length) / racks.length));
  // Whatever the design carries beyond that is in the magazine, for reloading (Core p172).
  const loaded = (k: "sand" | "missiles") => out.reduce((t, m) => t + m[k], 0);
  return { mounts: out, stores: { sand: Math.max(0, sandHeld - loaded("sand")), missiles: Math.max(0, missilesHeld - loaded("missiles")) } };
}

function shipOfDesign(design: Design, name: string, armEmpty: boolean): Omit<CombatShip, "crew"> {
  const s = sheet(design);
  const m = design.manoeuvre;
  const thrust = (m === undefined ? 0 : typeof m === "number" ? m : m.thrust) + (design.highBurnThruster?.thrust ?? 0);
  return {
    name, type: s.name, tons: s.hullTons, tl: s.tl, hullMax: s.hullPoints, hull: s.hullPoints,
    armour: s.armourProtection, armourMax: s.armourProtection, thrust, sensorDM: SENSOR_DM[design.sensors ?? "basic"] ?? -4,
    ...(() => { const m = mountsOf(design, armEmpty); return { mounts: m.mounts, stores: m.stores }; })(), hold: s.cargoTons, crits: {}, fuelLost: 0, cargoLost: 0, hurt: 0,
    fireControl: design.software?.find((x) => x.software === "fireControl")?.level ?? 0,
    evade: design.software?.find((x) => x.software === "evade")?.level ?? 0,
  };
}

/** A crew member's DM for a skill: their level (−3 untrained) plus the best of these characteristics' DMs. */
function handOf(m: CrewMember | undefined, skill: string, spec: string | undefined, stats: (keyof CrewMember["dm"])[]): Hand {
  if (!m) return { name: "nobody", dm: -3, skill: -3 };
  const level = skillOf(m, skill, spec);
  return { name: m.name, dm: level + Math.max(...stats.map((k) => m.dm[k] ?? 0)), skill: level };
}

/** The best aboard for a skill. */
function bestHand(crew: readonly CrewMember[], skill: string, spec: string | undefined, stats: (keyof CrewMember["dm"])[]): Hand {
  return crew.map((m) => handOf(m, skill, spec, stats)).reduce((a, b) => (b.dm > a.dm ? b : a), { name: "nobody", dm: -3, skill: -3 });
}

/**
 * The player's crew at their duties: whoever sits at a duty's console does it (looks.ts seatsFor,
 * spare consoles included, which work for their sitter's role), else the best aboard for it.
 */
export function playerCrew(crew: readonly CrewMember[], mounts: number): Crew {
  const seats = seatsFor(crew);
  const at = (st: "piloting" | "astrogation" | "engineering" | "gunnery" | "comms" | "office") => {
    const k = seats[st];
    return k === undefined ? undefined : crew[k];
  };
  const pick = (who: CrewMember | undefined, skill: string, spec: string | undefined, stats: (keyof CrewMember["dm"])[]) =>
    who ? handOf(who, skill, spec, stats) : bestHand(crew, skill, spec, stats);
  // Gunners: whoever sits at Weapons, then anyone at a spare console working as Weapons, then the other
  // gunners and marines aboard, best first; one to a mount.
  const spareGunners = Object.entries(seats).filter(([seat, k]) => seat.startsWith("spare") && k !== undefined && roleStation(crew[k]!) === "gunnery").map(([, k]) => crew[k!]!);
  const order = [at("gunnery"), ...spareGunners, ...crew.filter((m) => [m.post, ...(m.posts ?? [])].some((p) => p === "gunner" || p === "marine"))]
    .filter((m, i, a): m is CrewMember => !!m && a.indexOf(m) === i)
    .sort((a, b) => (a === at("gunnery") ? -1 : b === at("gunnery") ? 1 : handOf(b, "Gunner", "turret", ["DEX"]).dm - handOf(a, "Gunner", "turret", ["DEX"]).dm));
  const gunners = Array.from({ length: mounts }, (_, i) => (order[i] ? handOf(order[i], "Gunner", "turret", ["DEX"]) : null));
  const fighters = crew.filter((m) => skillOf(m, "Gun Combat") >= 0 || skillOf(m, "Melee") >= 0).length;
  const command = (m: CrewMember) => Math.max(-3, skillOf(m, "Tactics", "naval")) + Math.max(-3, skillOf(m, "Leadership"));
  const captain = crew.find((m) => [m.post, ...(m.posts ?? [])].includes("captain")) ?? [...crew].sort((a, b) => command(b) - command(a))[0];
  return {
    pilot: pick(at("piloting"), "Pilot", "spacecraft", ["DEX"]),
    gunners,
    sensors: bestHand(crew, "Electronics", "sensors", ["INT", "EDU"]),
    engineer: pick(at("engineering"), "Engineer", undefined, ["INT", "EDU"]),
    // One captain (Core p164): the crew's captain if there is one, else whoever is best at Tactics and Leadership together.
    tactics: handOf(captain, "Tactics", "naval", ["INT"]),
    leadership: handOf(captain, "Leadership", undefined, ["SOC"]),
    aboard: crew.length, fighters, marines: crew.filter((m) => [m.post, ...(m.posts ?? [])].includes("marine")).length,
    boarders: crew.map((m) => { const g = handOf(m, "Gun Combat", undefined, ["DEX"]), me = handOf(m, "Melee", undefined, ["STR"]); return g.dm >= me.dm ? g : me; })
      .reduce((a, b) => (b.dm > a.dm ? b : a), { name: "nobody", dm: -3, skill: -3 }),
  };
}

/** The player's ship for a fight: its design, with the damage it already carries (hull lost, faults). */
export function playerShip(designText: string, name: string, crew: readonly CrewMember[],
  wear: { hullLost: number; faults: readonly (string | { kind: string; mount?: string; destroyed?: boolean })[]; software?: { fireControl?: number; evade?: number } }): CombatShip {
  const design = parse(designText)!;
  const base = shipOfDesign(design, name, false);
  const ship: CombatShip = { ...base, crew: playerCrew(crew, base.mounts.length), people: crew.map((m) => m.name), injuries: [] };
  // Software bought since the ship was built (software.ts).
  ship.fireControl = Math.max(ship.fireControl ?? 0, wear.software?.fireControl ?? 0);
  ship.evade = Math.max(ship.evade ?? 0, wear.software?.evade ?? 0);
  ship.hull = Math.max(1, ship.hullMax - wear.hullLost);
  // Faults stand for critical hits already taken (upkeep.ts; combat/game.ts): each drive fault a point of Thrust
  // (Severity 2 for one, up to 5 for none left), the jump drive disabled (or destroyed), a turret damaged or gone.
  const faults = wear.faults.map((f) => (typeof f === "string" ? { kind: f } : f));
  const drive = faults.filter((f) => f.kind === "mdrive").length;
  if (drive) ship.crits.mdrive = drive >= ship.thrust ? 5 : drive + 1;
  const jd = faults.find((f) => f.kind === "jdrive");
  if (jd) ship.crits.jdrive = jd.destroyed ? 3 : 2;
  if (faults.some((f) => f.kind === "power")) ship.crits.power = 1;
  for (const f of faults.filter((x) => x.kind === "weapon")) {
    const m = ship.mounts.find((x) => x.label === f.mount) ?? ship.mounts.find((x) => x.state === "ok");
    if (m) m.state = f.destroyed ? "destroyed" : "damaged";
  }
  ship.atStart = { crits: { ...ship.crits }, mounts: Object.fromEntries(ship.mounts.map((m) => [m.label, m.state])) };
  const lines = sheet(design).lines;
  const mcr = (key: string) => lines.filter((l) => l.key === key).reduce((t, l) => t + (l.cost ?? 0), 0);
  ship.prices = { jump: Math.round(mcr("jump") * 1_000_000), mounts: Object.fromEntries(ship.mounts.map((m) => [m.label, mountPrice(m)])) };
  return ship;
}

/** What a mount and its weapons cost new, Cr (High Guard p28; a barbette about MCr5). */
export function mountPrice(m: Mount): number {
  const weapons = m.groups.reduce((t, x) => t + x.count, 0);
  const mount = m.fixed ? 0.1 : weapons >= 3 ? 1 : weapons === 2 ? 0.5 : 0.2;
  const mcr = m.groups.reduce((t, x) => t + (x.kind === "barbette" ? 5 : TURRET_WEAPONS[x.kind].cost) * x.count, 0) + mount;
  return Math.round(mcr * 1_000_000);
}

/** The pirate designs, and how often each turns up (out of the total). */
const PIRATE_SHIPS: readonly { name: string; weight: number }[] = [
  { name: "Free Trader", weight: 4 }, { name: "Scout/Courier", weight: 3 }, { name: "Far Trader", weight: 2 },
  { name: "Safari Ship", weight: 1 }, { name: "Corsair", weight: 1 },
];
const PIRATE_NAMES = ["Black Margin", "Lucky Strike", "Fair Wind", "Quiet Profit", "Red Ledger", "Last Chance", "Rimward Wolf", "Silent Partner", "Cutthroat Bargain", "Night Errand"];

/** A pirate ship and its crew for a fight, rolled from a source of random numbers. */
export function pirateShip(r: () => number): CombatShip {
  const total = PIRATE_SHIPS.reduce((t, p) => t + p.weight, 0);
  let x = r() * total, pick = PIRATE_SHIPS[0]!;
  for (const p of PIRATE_SHIPS) { if ((x -= p.weight) < 0) { pick = p; break; } }
  const entry = DESIGNS.find((d) => d.name.toLowerCase().includes(pick.name.toLowerCase())) ?? DESIGNS.find((d) => /free trader/i.test(d.name))!;
  const design = parse(entry.text)!;
  const base = shipOfDesign(design, PIRATE_NAMES[Math.floor(r() * PIRATE_NAMES.length)]!, true);
  // An unarmed design is armed by its pirates: a double turret, a pulse laser and a sandcaster.
  if (!base.mounts.length) base.mounts.push({ id: "m0", label: "Double turret 1", groups: [groupOfWeapon("pulseLaser", 1), groupOfWeapon("sandcaster", 1)], sand: 20, missiles: 0, state: "ok" });
  // A crew at skill 1 or 2, with a characteristic DM of 0 or +1; raiders aboard to board and to crew a prize.
  const hand = (name: string): Hand => { const skill = 1 + (r() < 0.4 ? 1 : 0), dm = skill + (r() < 0.4 ? 1 : 0); return { name, dm, skill }; };
  const raiders = 4 + Math.floor(r() * 6);
  return {
    ...base,
    crew: {
      pilot: hand("their pilot"), gunners: base.mounts.map((_, i) => hand(`their gunner${base.mounts.length > 1 ? ` ${i + 1}` : ""}`)),
      sensors: hand("their sensor operator"), engineer: hand("their engineer"), tactics: hand("their captain"), leadership: hand("their captain"),
      aboard: raiders + 3 + base.mounts.length, fighters: raiders, marines: raiders, boarders: hand("their boarders"),
    },
  };
}
