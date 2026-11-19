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
import { FOES, type Foe } from "./foes";
import { parse } from "@shipdesign/io/save";
import { sheet } from "@shipdesign/engine/sheet";
import type { Design } from "@shipdesign/engine/design";
import { TURRET_WEAPONS, type TurretWeapon } from "@shipdesign/rules/weapons";
import { DESIGNS } from "../ship";
import { skillOf, type CrewMember } from "../crew";
import { seatsFor, roleStation } from "../looks";
import { currentPhys, unconscious, type Phys } from "../injury";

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
  /** An ion weapon (High Guard p30): a hit ignores armour and drains the target's Power instead of its hull. */
  ion?: boolean;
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
  /** A weapon bay (High Guard p31): its magazine is its own, not shared out with the turrets'. */
  bay?: boolean;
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

/** For each duty, who aboard could take it, best first: whoever is next when the one doing it goes down. */
export interface Duties {
  pilot: Hand[];
  /** Those who man the mounts (the same pool playerCrew draws on): one to a mount. */
  gunners: Hand[];
  sensors: Hand[];
  engineer: Hand[];
  /** In command order, the same for both, so one captain takes over both. */
  tactics: Hand[];
  leadership: Hand[];
  boarders: Hand[];
}

/**
 * The player's crew as the fight began, for handing duties on when someone is knocked out (combat/engine.ts):
 * the engine stays pure and the state stays plain data, so all it needs is here.
 */
export interface Roster {
  /** Each person's STR, DEX and END when the fight began (wounds they came in with taken off). */
  phys: Record<string, Record<Phys, number>>;
  duties: Duties;
  /** Who is counted among the crew's fighters, and its marines. */
  fighters: string[];
  marines: string[];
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
  /**
   * Power (High Guard p30, for Ion weapons): the plant's output, and what the basic systems (20% of the hull), each
   * point of Thrust (10% of the hull) and the rest (weapons, sensors and the like) need. An ion hit drains it for a
   * round or so (`ionDrain` until the end of round `ionUntil`).
   */
  power?: { available: number; basic: number; perThrust: number; rest: number };
  ionDrain?: number;
  ionUntil?: number;
  /** Ship software (Core p161): Fire Control/n, DM+n to the gunners' attacks each round; Evade/n, DM-n to every attack on the ship. */
  fireControl?: number;
  evade?: number;
  /** Reloads in the magazine: sand canisters and missiles beyond those in the turrets. */
  stores?: { sand: number; missiles: number };
  /** Who is aboard (the player's ship), and the damage crew hits did to each of them (injury.ts lands it after the fight). */
  people?: string[];
  injuries?: { name: string; dmg: number }[];
  /** The player's crew as the fight began (playerShip). Fights saved before it was kept have none: nobody hands over. */
  roster?: Roster;
  /** Those out of the fight, unconscious or dead, in the order they fell: their duties gone to others. */
  down?: string[];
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
  /** What a ship out of the traffic carries (combat/targets.ts): her cargo by good, and the cash in her safe. */
  cargo?: { d66: number; name: string; tons: number }[];
  purse?: number;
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
      } else if (w.kind === "barbette" && (w.weapon === "plasma" || w.weapon === "fusion" || w.weapon === "railgun")) {
        // More barbettes (High Guard p29), Medium range, ×3: plasma 4D AP 2, fusion 5D AP 3, railgun 3D AP 5.
        const [label, dice, ap] = w.weapon === "plasma" ? ["Plasma barbette", 4, 2] as const : w.weapon === "fusion" ? ["Fusion barbette", 5, 3] as const : ["Railgun barbette", 3, 5] as const;
        out.push({ id: `m${out.length}`, label: `Barbette ${out.length + 1}`, groups: [{ kind: "barbette", label, count: 1, range: "medium", dice, hitDM: 0, ap, multiple: 3,
          laser: false, missile: false, sand: false }], sand: 0, missiles: 0, state: "ok" });
      } else if (w.kind === "bay" && (w.size === "small" || w.size === "medium")) {
        // Weapon bays (High Guard p31): damage ×10 for a small bay, ×20 for a medium; a missile bay launches
        // 12 or 24 missiles at a time (missiles take no multiple), with enough for six salvos.
        const small = w.size === "small", mult = small ? 10 : 20, label = `${small ? "Small" : "Medium"} bay ${out.length + 1}`;
        const direct = (name: string, dice: number, range: Band, ap: number, ion = false) => out.push({ id: `m${out.length}`, label, bay: true,
          groups: [{ kind: "barbette", label: name, count: 1, range, dice, hitDM: 0, ap, multiple: mult, laser: false, missile: false, sand: false, ...(ion ? { ion: true } : {}) }],
          sand: 0, missiles: 0, state: "ok" });
        if (w.weapon === "particleBeam") direct("Particle beam bay", 6, "veryLong", 0);
        else if (w.weapon === "ionCannon") direct("Ion cannon bay", small ? 6 : 8, "medium", 0, true);
        else if (w.weapon === "fusionGun") direct("Fusion gun bay", small ? 6 : 7, "medium", 6);
        else if (w.weapon === "missile") {
          const n = small ? 12 : 24;
          out.push({ id: `m${out.length}`, label, bay: true, groups: [{ ...groupOf("missileRack", n), label: "Missile bay" }], sand: 0, missiles: n * 6, state: "ok" });
        }
      } else if (w.kind === "barbette" && w.weapon === "ionCannon") {
        // The ion cannon barbette (High Guard p29): Medium range, 7D, ×3, and the Ion trait.
        out.push({ id: `m${out.length}`, label: `Barbette ${out.length + 1}`, groups: [{
          kind: "barbette", label: "Ion cannon barbette", count: 1, range: "medium", dice: 7, hitDM: 0, ap: 0, multiple: 3,
          laser: false, missile: false, sand: false, ion: true }], sand: 0, missiles: 0, state: "ok" });
      } else if (w.kind === "barbette" && (w.weapon === "pulseLaser" || w.weapon === "beamLaser" || w.weapon === "particle")) {
        // The direct-fire barbettes; damage after armour ×3 (High Guard p29).
        const base = groupOf(w.weapon === "particle" ? "particleBeam" : w.weapon, 1);
        const dice = w.weapon === "pulseLaser" ? 3 : w.weapon === "beamLaser" ? 2 : 4;
        out.push({ id: `m${out.length}`, label: `Barbette ${out.length + 1}`, groups: [{ ...base, kind: "barbette", label: `${base.label} barbette`, dice, multiple: 3 }], sand: 0, missiles: 0, state: "ok" });
      }
    }
  }
  // Sand and missiles shared out among the mounts that use them: 20 canisters and 12 missiles a turret at most.
  const sanders = out.filter((m) => m.groups.some((g) => g.sand)), racks = out.filter((m) => !m.bay && m.groups.some((g) => g.missile));
  for (const m of sanders) m.sand = Math.min(20, Math.ceil((sandHeld || 20 * sanders.length) / sanders.length));
  for (const m of racks) m.missiles = Math.min(12, Math.ceil((missilesHeld || 12 * racks.length) / racks.length));
  // Whatever the design carries beyond that is in the magazine, for reloading (Core p172).
  const loaded = (k: "sand" | "missiles") => out.reduce((t, m) => t + m[k], 0);
  return { mounts: out, stores: { sand: Math.max(0, sandHeld - loaded("sand")), missiles: Math.max(0, missilesHeld - loaded("missiles")) } };
}

export function shipOfDesign(design: Design, name: string, armEmpty: boolean): Omit<CombatShip, "crew"> {
  const s = sheet(design);
  const m = design.manoeuvre;
  const thrust = (m === undefined ? 0 : typeof m === "number" ? m : m.thrust) + (design.highBurnThruster?.thrust ?? 0);
  return {
    name, type: s.name, tons: s.hullTons, tl: s.tl, hullMax: s.hullPoints, hull: s.hullPoints,
    power: (() => {
      const basic = s.hullTons * 0.2, perThrust = s.hullTons * 0.1;
      const all = s.powerRequirements.filter((e) => !e.whenJumping).reduce((t, e) => t + e.power, 0);
      return { available: s.powerAvailable, basic, perThrust, rest: Math.max(0, all - basic - perThrust * thrust) };
    })(),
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

const postsOf = (m: CrewMember) => [m.post, ...(m.posts ?? [])];

/**
 * Those who man the mounts, in order: whoever sits at Weapons, then anyone at a spare console working as
 * Weapons, then the other gunners and marines aboard, best first.
 */
function gunnerOrder(crew: readonly CrewMember[], seats: ReturnType<typeof seatsFor>): CrewMember[] {
  const atGuns = seats.gunnery === undefined ? undefined : crew[seats.gunnery];
  const spareGunners = Object.entries(seats).filter(([seat, k]) => seat.startsWith("spare") && k !== undefined && roleStation(crew[k]!) === "gunnery").map(([, k]) => crew[k!]!);
  return [atGuns, ...spareGunners, ...crew.filter((m) => postsOf(m).some((p) => p === "gunner" || p === "marine"))]
    .filter((m, i, a): m is CrewMember => !!m && a.indexOf(m) === i)
    .sort((a, b) => (a === atGuns ? -1 : b === atGuns ? 1 : handOf(b, "Gunner", "turret", ["DEX"]).dm - handOf(a, "Gunner", "turret", ["DEX"]).dm));
}

/** One captain (Core p164): the crew's captain if there is one, else the best at Tactics and Leadership together; the rest after, best first. */
function commandOrder(crew: readonly CrewMember[]): CrewMember[] {
  const command = (m: CrewMember) => Math.max(-3, skillOf(m, "Tactics", "naval")) + Math.max(-3, skillOf(m, "Leadership"));
  const captain = crew.find((m) => postsOf(m).includes("captain"));
  return [...(captain ? [captain] : []), ...[...crew].filter((m) => m !== captain).sort((a, b) => command(b) - command(a))];
}

/** Someone's hand in a boarding fight: Gun Combat and DEX, or Melee and STR, whichever is better. */
function boarderHand(m: CrewMember): Hand {
  const g = handOf(m, "Gun Combat", undefined, ["DEX"]), me = handOf(m, "Melee", undefined, ["STR"]);
  return g.dm >= me.dm ? g : me;
}

const canFight = (m: CrewMember) => skillOf(m, "Gun Combat") >= 0 || skillOf(m, "Melee") >= 0;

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
  // Gunners: one to a mount.
  const order = gunnerOrder(crew, seats);
  const gunners = Array.from({ length: mounts }, (_, i) => (order[i] ? handOf(order[i], "Gunner", "turret", ["DEX"]) : null));
  const captain = commandOrder(crew)[0];
  return {
    pilot: pick(at("piloting"), "Pilot", "spacecraft", ["DEX"]),
    gunners,
    sensors: bestHand(crew, "Electronics", "sensors", ["INT", "EDU"]),
    engineer: pick(at("engineering"), "Engineer", undefined, ["INT", "EDU"]),
    tactics: handOf(captain, "Tactics", "naval", ["INT"]),
    leadership: handOf(captain, "Leadership", undefined, ["SOC"]),
    aboard: crew.length, fighters: crew.filter(canFight).length, marines: crew.filter((m) => postsOf(m).includes("marine")).length,
    boarders: crew.map(boarderHand).reduce((a, b) => (b.dm > a.dm ? b : a), { name: "nobody", dm: -3, skill: -3 }),
  };
}

/**
 * Who could take each duty, best first, and who fights (Roster). Duties are not shared out here: the engine
 * gives a fallen person's duty to the first in its list still standing (and, for a mount, not on another).
 */
function rosterOf(all: readonly CrewMember[], standing: readonly CrewMember[]): Roster {
  const best = (skill: string, spec: string | undefined, stats: (keyof CrewMember["dm"])[]) =>
    standing.map((m) => handOf(m, skill, spec, stats)).sort((a, b) => b.dm - a.dm);
  const command = commandOrder(standing);
  return {
    phys: Object.fromEntries(all.map((m) => [m.name, currentPhys(m)])),
    duties: {
      pilot: best("Pilot", "spacecraft", ["DEX"]),
      gunners: gunnerOrder(standing, seatsFor(standing)).map((m) => handOf(m, "Gunner", "turret", ["DEX"])),
      sensors: best("Electronics", "sensors", ["INT", "EDU"]),
      engineer: best("Engineer", undefined, ["INT", "EDU"]),
      tactics: command.map((m) => handOf(m, "Tactics", "naval", ["INT"])),
      leadership: command.map((m) => handOf(m, "Leadership", undefined, ["SOC"])),
      boarders: standing.map(boarderHand).sort((a, b) => b.dm - a.dm),
    },
    fighters: standing.filter(canFight).map((m) => m.name),
    marines: standing.filter((m) => postsOf(m).includes("marine")).map((m) => m.name),
  };
}

/** The player's ship for a fight: its design, with the damage it already carries (hull lost, faults). */
export function playerShip(designText: string, name: string, crew: readonly CrewMember[],
  wear: { hullLost: number; faults: readonly (string | { kind: string; mount?: string; destroyed?: boolean })[]; software?: { fireControl?: number; evade?: number } }): CombatShip {
  const design = parse(designText)!;
  const base = shipOfDesign(design, name, false);
  // Anyone already out cold from old wounds takes no duty; they are still aboard, and can be hurt again.
  const standing = crew.filter((m) => !unconscious(m)), out = crew.filter((m) => unconscious(m)).map((m) => m.name);
  const ship: CombatShip = {
    ...base, crew: { ...playerCrew(standing, base.mounts.length), aboard: crew.length }, people: crew.map((m) => m.name), injuries: [],
    roster: rosterOf(crew, standing), ...(out.length ? { down: out } : {}),
  };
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
// The ships each foe flies and their names: foes.ts.

/** A pirate ship and its crew for a fight, rolled from a source of random numbers. */
export function pirateShip(r: () => number, foe: Foe = FOES.pirates): CombatShip {
  const ships = foe.ships;
  const total = ships.reduce((t, p) => t + p.weight, 0);
  let x = r() * total, pick = ships[0]!;
  for (const p of ships) { if ((x -= p.weight) < 0) { pick = p; break; } }
  const entry = DESIGNS.find((d) => d.name.toLowerCase().includes(pick.name.toLowerCase())) ?? DESIGNS.find((d) => /free trader/i.test(d.name))!;
  const design = parse(entry.text)!;
  const base = shipOfDesign(design, foe.names[Math.floor(r() * foe.names.length)]!, true);
  // An unarmed design is armed by its pirates: a double turret, a pulse laser and a sandcaster.
  if (!base.mounts.length) base.mounts.push({ id: "m0", label: "Double turret 1", groups: [groupOfWeapon("pulseLaser", 1), groupOfWeapon("sandcaster", 1)], sand: 20, missiles: 0, state: "ok" });
  // A crew at skill 1 or 2, with a characteristic DM of 0 or +1; raiders aboard to board and to crew a prize.
  const hand = (name: string): Hand => { const skill = foe.skill + (r() < foe.better ? 1 : 0), dm = skill + (r() < 0.4 ? 1 : 0); return { name, dm, skill }; };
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
