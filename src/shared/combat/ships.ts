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
import { dieOf } from "../seeded";
import { possessive } from "../text";
import { CATCHERS, FOES, type Foe } from "./foes";
import { parse } from "@shipdesign/io/save";
import { sheet } from "@shipdesign/engine/sheet";
import { SOFTWARE } from "@shipdesign/rules/software";
import { CAPACITORS } from "@shipdesign/rules/screens";
import { STEALTH_TYPES } from "@shipdesign/rules/hull";
import type { Design, WeaponChoice } from "@shipdesign/engine/design";
import { BARBETTES, BAY_SIZES, BAY_WEAPONS, POINT_DEFENCE, SPINAL_WEAPONS, TURRET_WEAPONS, type TurretWeapon } from "@shipdesign/rules/weapons";
import { ordnanceKey } from "./ordnance";
import { DESIGNS, SENSOR_DM, countermeasuresOf, jumpOf, thrustOf } from "../ship";
import { pirateName, powerShipName } from "../shipnames";
import { DUTY_POSTS, ENGINEERS, PILOTS, sensorPost, type CrewMember } from "../crew";
import { rolesOf } from "../looks";
import { handOf as handAt, skillNow } from "../skills";
import { currentPhys, unconscious, type Hit, type Phys } from "../injury";
import { Band } from "../distance";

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
  /** What one costs new, MCr (a turret weapon's is in the table). */
  mcr?: number;
  /** Radiation (High Guard p31): the crew suffer, DM-1 to everything for every 10% of the hull it takes (40% shielded). */
  radiation?: boolean;
  /** A meson gun: armour and radiation shielding are nothing to it; meson screens are. */
  meson?: boolean;
  /** A fusion weapon: nuclear dampers work against it. */
  fusion?: boolean;
  /** Orbital Bombardment DM-12, Orbital Strike DM-8, against a ship that can manoeuvre (High Guard p30). */
  bombard?: number;
  /** A spinal particle (3) or railgun (2): damage less this % a point of armour, instead of the armour. */
  armourPct?: number;
  /** A torpedo launcher (missile is set too), and an orbital strike missile bay's kinetic missiles. */
  torpedo?: boolean;
  kinetic?: boolean;
  /** A repulsor bay (High Guard p34): deflects salvos (1D × Effect × mult missiles), or holds a ship up to `holds` tons. */
  repulsor?: { mult: number; holds: number };
}

/** A point defence battery (High Guard p41): Intercept dice against salvos, no gunner; gauss ones 12 rounds of fire. */
export interface Battery { label: string; dice: number; gauss: boolean; rounds?: number }

/** The magazine: sand canisters, standard missiles, and other missiles and torpedoes by type (ordnance.ts keys). */
export interface Stores { sand: number; missiles: number; ord?: Record<string, number> }

/** A turret, fixed mount or barbette: one gunner, one type firing a round. */
/** A mount and the weapons in it, for the screens: "Double turret 1 (pulse laser, sandcaster)". */
export const mountText = (m: Pick<Mount, "label" | "groups">): string => `${m.label} (${m.groups.map((x) => x.label).join(", ")})`;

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
  /** A spinal mount (High Guard p34). */
  spinal?: boolean;
  /** Missiles (or torpedoes) it holds full; what type is loaded (ordnance.ts; standard if not said). */
  cap?: number;
  warhead?: string;
  /** Attacks left, for a weapon with only so many rounds (railguns, mass drivers). */
  shots?: number;
  /** Damaged by a critical hit: DM-1 (a Severity 1 weapon hit), out of action, or gone. */
  state: "ok" | "damaged" | "disabled" | "destroyed";
}

/** The crew member doing a duty: who, and their DM for it (skill plus characteristic DM). */
export interface Hand {
  name: string;
  dm: number;
  /** Their bare skill level (for evasive action, which takes the pilot's Pilot skill: Core p171). */
  skill: number;
  /** The characteristic their DM is from (skills.ts handOf), for a check's working. */
  stat?: string;
}

/** A hand's DMs for a check's working, split as the ship's other checks are: the skill, then the characteristic and the rest. */
export const handWorking = (h: Hand, skill: string): { label: string; dm: number }[] =>
  [{ label: skill, dm: h.skill }, { label: h.stat ?? "characteristic", dm: h.dm - h.skill }];

/**
 * A ship as the log names her: "Corsair Crooked Claw"; an escort for the ship she guards, "Patrol Corvette escorting the
 * Dliazhdia" (N2's playtest, 18 December 2026); or a carried craft's own name, which says what she is already ("Crooked
 * Claw's pinnace").
 */
export const shipCalled = (sh: { type: string; name: string }): string => {
  const guards = /^(.*?)'s? escort(?: \d+)?$/.exec(sh.name)?.[1];
  return guards ? `${sh.type} escorting the ${guards}` : /'s? [a-z]/.test(sh.name) ? sh.name : `${sh.type} ${sh.name}`;
};

export interface Crew {
  pilot: Hand;
  /** One a mount, in the mounts' order; null where nobody can be spared to man it. */
  gunners: (Hand | null)[];
  sensors: Hand;
  /** Who calls for help, or jams another's call: Electronics (comms). None: the sensor operator, as good at it (their ships). */
  comms?: Hand;
  engineer: Hand;
  /** Tactics (naval) at the start, and Leadership during the fight. */
  tactics: Hand;
  leadership: Hand;
  /** Everyone aboard, and those who can fight off boarders (marines, or anyone with a gun skill). */
  aboard: number;
  fighters: number;
  /** Those of them our people have killed, in fights fought out on foot. */
  slain?: number;
  /** Marines on duty (Core p175: a defender with none is at DM-2 in a boarding action). */
  marines?: number;
  /** The best at a boarding fight: Gun Combat or Melee and the characteristic. */
  boarders: Hand;
  /** Who angles the screens (Gunner (screen), High Guard p41), if the ship has any. */
  screens?: Hand;
  /** Our best at Deception, to make pirates believe we are giving in (engine.ts playDead). */
  liar?: Hand;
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
  /** Her design, where her type is her kind in the traffic (targets.ts contactShip). */
  design?: string;
  tons: number;
  tl: number;
  hullMax: number;
  hull: number;
  armour: number;
  /** Armour as built (critical hits to the armour wear it down). */
  armourMax?: number;
  /** What a patch over the armour has put back, lost again when it gives way (engine.ts repair). */
  armourOff?: number;
  /** Thrust as built; what works now is thrustNow (combat/engine.ts). */
  thrust: number;
  /** Her jump drive's rating: 0 for none (a system defence boat, a fuel skimmer), and no prize court can be reached in her. */
  jump?: number;
  /** DM the sensor suite gives its checks (Core p181: Basic −4, Civilian −2, Military 0, Improved +1, Advanced +2). */
  sensorDM: number;
  /** A countermeasures suite's DM on all her jamming and electronic warfare (High Guard p54): +4, or +6 military. */
  countermeasures?: number;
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
  /** The Power drained by ion hits still in force: the sum of `ions` (one drain if from before they were kept apart). */
  ionDrain?: number;
  /** The last round any of them lasts to. */
  ionUntil?: number;
  /** Each ion hit's drain and the round it lasts to: each wears off on its own (High Guard p30). */
  ions?: { drain: number; until: number }[];
  /** Where her crew put the Power a drain leaves: the guns first while she fights, the drive first while she runs (decided as the hit lands). */
  ionKeep?: "guns" | "drive";
  /** Ion hits taken, and how many of them a merchant has decided whether to yield over (targets.ts). */
  ionHits?: number;
  ionAsked?: number;
  /** Ship software (Core p161): Fire Control/n, DM+n to the gunners' attacks each round; Evade/n, DM-n to every attack on the ship. */
  fireControl?: number;
  evade?: number;
  /**
   * High Guard's software (pp72-75), by level: Advanced Fire Control (DM to every attack, not with Fire Control's),
   * Launch Solution (DM to our salvoes), Electronic Warfare (DM to our electronic warfare), Broad Spectrum EW (jams
   * every salvo within Long range by itself), Battle System (DM to Tactics), Auto-Repair (DM to repairs; repair
   * drones aboard). Virtual Gunner and Virtual Crew take posts, so they show in the crew (playerShip).
   */
  soft?: { afc?: number; launch?: number; ew?: number; bsew?: boolean; battle?: number; autoRepair?: number };
  /** The computer's Processing, for what it still runs once damaged; and the last round of a reboot (computerRuns). */
  processing?: number;
  reboot?: number;
  /** Boarders of theirs beaten back: the law doesn't try again unless it still outnumbers us (pirates.ts). */
  repelled?: true;
  /** Reloads in the magazine: sand canisters and missiles beyond those in the turrets, and other ordnance by type. */
  stores?: Stores;
  /** Point defence batteries, and screens (High Guard pp40-43): meson screens and nuclear dampers. */
  batteries?: Battery[];
  screens?: { meson: number; damper: number };
  /** A black globe generator (High Guard p42): capacitors (points of damage), what they hold, and the flicker rate (0 off, 6 on). */
  globe?: { capacity: number; stored: number; flicker: number; discharge: number; offRound?: number };
  /** Radiation shielding (High Guard p31), and the hull lost to radiation weapons: unshielded (meson) and shielded. */
  shielded?: boolean;
  radLost?: number;
  /** Stealth (High Guard p15): DM against the enemy's sensor checks on the ship. */
  stealthDM?: number;
  /**
   * Boarding gear (High Guard, Breaching Tube and Armoury): a breaching tube (DM+1 on the Boarding Actions table, fixed only to a ship
   * that can't manoeuvre) and an armoury (rifles and armour for the marines: house reading, Superior Weaponry and
   * Superior Armour against a ship with none).
   */
  breachingTube?: boolean;
  armoury?: boolean;
  /** A forced linkage apparatus (High Guard p57): the DM its make gives the Pilot check to grapple a ship that won't be boarded. */
  grapple?: number;
  /** Hit by a shockwave missile: no sand until the end of this round. */
  noSandUntil?: number;
  /** Who is aboard (the player's ship), and the damage crew hits did to each of them (injury.ts lands it after the fight). */
  people?: string[];
  injuries?: Hit[];
  /** The player's crew as the fight began (playerShip). Fights saved before it was kept have none: nobody hands over. */
  roster?: Roster;
  /** Those out of the fight, unconscious or dead, in the order they fell: their duties gone to others. */
  down?: string[];
  /** Ours lost in a boarding fight (killed, or captured and gone with her): they leave the crew after the fight. */
  lost?: string[];
  /** Ours across with a boarding party that had no marines: their posts here passed to others until they're back. */
  away?: string[];
  /** Further results of hits, for after the fight: fuel and cargo lost (fractions), people hurt. */
  fuelLost: number;
  /** No power at all: the tanks were dry when the fight began (upkeep.ts unpowered), so no drive, guns or sensors (engine.ts powerDead). */
  dry?: true;
  /** Fuel aboard when the fight began, tons (the player's ship): leaks are counted in tons (Core p170). */
  fuelTons?: number;
  /** The damage it came into the fight with (the player's ship), so only what is new becomes faults afterwards. */
  atStart?: { crits: Partial<Record<Location, number>>; mounts: Record<string, Mount["state"]> };
  /** What its parts cost new, Cr (the player's ship): for replacing what is destroyed. */
  prices?: { jump: number; mounts: Record<string, number> };
  cargoLost: number;
  /** Her hull hit by a laser: what may be burning in the hold (trade/dangers.ts). */
  lasered?: true;
  hurt: number;
  /** What a ship out of the traffic carries (combat/targets.ts): her cargo by good, and the cash in her safe. */
  cargo?: { d66: number; name: string; tons: number }[];
  purse?: number;
}

function groupOf(kind: TurretWeapon, count: number): WeaponGroup {
  const r = TURRET_WEAPONS[kind];
  const dice = /^(\d+)D/.exec(r.damage)?.[1];
  const ap = r.traits.map((t) => /AP (\d+)/.exec(t)?.[1]).find(Boolean);
  const range = r.range === "special" ? null : (r.range as Band);
  return {
    kind, label: r.label, count, range, dice: dice ? Number(dice) : 0, mcr: r.cost,
    ...(r.traits.includes("Radiation") ? { radiation: true } : {}), ...(kind === "fusionGun" ? { fusion: true } : {}),
    hitDM: kind === "pulseLaser" ? 2 : kind === "beamLaser" ? 4 : kind === "laserDrill" ? -3 : 0,
    ap: ap ? Number(ap) : 0, multiple: 1,
    laser: kind === "pulseLaser" || kind === "beamLaser", missile: kind === "missileRack", sand: kind === "sandcaster",
  };
}

/** A weapon group for a turret weapon (pirates' own fittings). */
export const groupOfWeapon = (kind: TurretWeapon, count: number): WeaponGroup => groupOf(kind, count);

/** A heavy weapon's group (a barbette, bay or spinal mount): one weapon, its damage multiple and traits. */
function heavy(label: string, dice: number, range: Band, multiple: number, mcr: number, traits: Partial<WeaponGroup> = {}): WeaponGroup {
  return { kind: "barbette", label, count: 1, range, dice, hitDM: 0, ap: 0, multiple, laser: false, missile: false, sand: false, mcr, ...traits };
}

/** A launcher's group: `n` missiles (or torpedoes) a salvo. */
function launcher(label: string, n: number, mcr: number, torpedo = false, kinetic = false): WeaponGroup {
  return { ...groupOf("missileRack", n), label, count: n, mcr, ...(torpedo ? { torpedo: true, dice: 6 } : {}), ...(kinetic ? { kinetic: true, dice: 3 } : {}) };
}

/** Traits as High Guard prints them, for a heavy weapon's group. */
function traitsOf(traits: readonly string[]): Partial<WeaponGroup> {
  const ap = traits.map((t) => /AP (\d+)/.exec(t)?.[1]).find(Boolean);
  return {
    ...(ap ? { ap: Number(ap) } : {}),
    ...(traits.includes("AP ∞") || traits.includes("AP") ? { meson: true } : {}),
    ...(traits.includes("Radiation") ? { radiation: true } : {}),
    ...(traits.includes("Ion") ? { ion: true } : {}),
    ...(traits.includes("Orbital Bombardment") ? { bombard: -12 } : traits.includes("Orbital Strike") ? { bombard: -8 } : {}),
  };
}

/**
 * The mounts a design carries (High Guard pp27-41): turrets and fixed mounts (each weapon type a group), barbettes,
 * bays of every size and weapon, spinal mounts; and apart from the mounts, point defence batteries and screens.
 */
function mountsOf(design: Pick<Design, "weapons" | "ordnance">, armEmpty: boolean): { mounts: Mount[]; stores: Stores; batteries: Battery[]; screens: { meson: number; damper: number } } {
  const out: Mount[] = [], batteries: Battery[] = [], screens = { meson: 0, damper: 0 };
  const sandHeld = (design.ordnance ?? []).reduce((t, o) => t + ("canister" in o ? o.count : 0), 0);
  // Ordnance bought beyond the launchers' own loads: standard missiles, and every other type by its key (ordnance.ts).
  const ord: Record<string, number> = {};
  for (const o of design.ordnance ?? []) if (!("canister" in o)) { const k = ordnanceKey(o); ord[k] = (ord[k] ?? 0) + o.count; }
  const missilesHeld = ord.standard ?? 0;
  delete ord.standard;
  const add = (m: Omit<Mount, "id" | "sand" | "missiles" | "state"> & Partial<Pick<Mount, "missiles">>) =>
    out.push({ id: `m${out.length}`, sand: 0, missiles: 0, state: "ok", ...m });
  for (const w of design.weapons ?? []) {
    const n = "quantity" in w && w.quantity ? w.quantity : 1;
    for (let k = 0; k < n; k++) {
      const no = out.length + 1;
      if (w.kind === "turret") {
        let weapons = [...(w.weapons ?? [])];
        if (!weapons.length && armEmpty) weapons = ["pulseLaser", "sandcaster"];
        if (!weapons.length) continue;
        const counts = new Map<TurretWeapon, number>();
        for (const x of weapons) counts.set(x, (counts.get(x) ?? 0) + 1);
        const groups = [...counts].map(([kind, c]) => groupOf(kind, c));
        const label = `${w.mount === "fixed" ? "Fixed mount" : `${w.mount[0]!.toUpperCase()}${w.mount.slice(1)} turret`} ${no}`;
        add({ label, groups, ...(w.mount === "fixed" ? { fixed: true } : {}), ...(groups.some((g) => g.missile) ? { cap: 12 * groups.filter((g) => g.missile).reduce((t, g) => t + g.count, 0) } : {}) });
      } else if (w.kind === "barbette") {
        // Barbettes (High Guard pp29-31): damage after armour ×3. Lasers keep their DM to hit; missiles five a salvo
        // (25 held), torpedoes one (3 held); a railgun has 12 attacks.
        const r = BARBETTES[w.weapon], dice = Number(/^(\d+)D/.exec(r.damage)?.[1] ?? 0), label = `Barbette ${no}`;
        if (w.weapon === "missile") add({ label, groups: [launcher("Missile barbette", 5, r.cost)], cap: 25, missiles: 25 });
        else if (w.weapon === "torpedo") add({ label, groups: [launcher("Torpedo barbette", 1, r.cost, true)], cap: 3, missiles: 3, warhead: "t:standard" });
        else {
          const laser = w.weapon === "pulseLaser" || w.weapon === "beamLaser";
          add({ label, groups: [heavy(r.label, dice, r.range as Band, 3, r.cost, {
            ...traitsOf(r.traits), ...(laser ? { laser: true, hitDM: w.weapon === "pulseLaser" ? 2 : 4 } : {}), ...(w.weapon === "fusion" ? { fusion: true } : {}) })],
            ...(w.weapon === "railgun" ? { shots: 12 } : {}) });
        }
      } else if (w.kind === "bay") {
        // Weapon bays (High Guard pp31-34): ×10, ×20, ×100. Missile bays 12, 24 or 120 a salvo, torpedo bays 3, 6
        // or 30, each with 12 salvos; railgun bays 12 attacks, mass drivers 6. A repulsor deflects salvos or holds a ship.
        const r = BAY_WEAPONS[w.size][w.weapon], mult = BAY_SIZES[w.size].damageMultiple, size = w.size;
        const label = `${size[0]!.toUpperCase()}${size.slice(1)} bay ${no}`, dice = Number(/^(\d+)D/.exec(r.damage)?.[1] ?? 0);
        const salvo = (a: number, b: number, c: number) => (size === "small" ? a : size === "medium" ? b : c);
        if (w.weapon === "missile" || w.weapon === "orbitalStrikeMissile") {
          const per = salvo(12, 24, 120), kinetic = w.weapon === "orbitalStrikeMissile";
          add({ label, bay: true, groups: [launcher(kinetic ? "Orbital strike missile bay" : "Missile bay", per, r.cost, false, kinetic)], cap: per * 12, missiles: per * 12, ...(kinetic ? { warhead: "kinetic" } : {}) });
        } else if (w.weapon === "torpedo") {
          const per = salvo(3, 6, 30);
          add({ label, bay: true, groups: [launcher("Torpedo bay", per, r.cost, true)], cap: per * 12, missiles: per * 12, warhead: "t:standard" });
        } else if (w.weapon === "repulsor") {
          add({ label, bay: true, groups: [heavy("Repulsor bay", 0, "short", 1, r.cost, { repulsor: { mult: salvo(1, 2, 5), holds: salvo(100, 200, 800) } })] });
        } else {
          add({ label, bay: true, groups: [heavy(r.label, dice, r.range as Band, mult, r.cost, { ...traitsOf(r.traits), ...(w.weapon === "fusionGun" ? { fusion: true } : {}) })],
            ...(w.weapon === "railgun" ? { shots: 12 } : w.weapon === "massDriver" || w.weapon === "orbitalStrikeMassDriver" ? { shots: 6 } : {}) });
        }
      } else if (w.kind === "spinal") {
        // A spinal mount (High Guard pp34-36): its damage per multiple of its base size, ×1,000. A particle spinal
        // loses 3% a point of armour instead of the armour itself, a railgun 2%; a railgun has 5 rounds.
        const r = SPINAL_WEAPONS[w.weapon], mult = Math.max(1, w.multiple);
        add({ label: `Spinal mount ${no}`, spinal: true, groups: [heavy(`${r.label}${mult > 1 ? ` (${mult}×)` : ""}`, r.damageDice * mult, r.range as Band, 1000, r.cost * mult, {
          ...traitsOf(r.traits), ...(w.weapon === "particle" ? { armourPct: 3 } : w.weapon === "railgun" ? { armourPct: 2, ap: 0 } : {}) })],
          ...(w.weapon === "railgun" ? { shots: 5 } : {}) });
      } else if (w.kind === "pointDefence") {
        // Point defence batteries (p41): no gunner, they thin every salvo that reaches the ship by their Intercept.
        const r = POINT_DEFENCE[w.battery][w.type], dice = Number(/(\d+)D/.exec(r.intercept)?.[1] ?? 2);
        batteries.push({ label: `${r.label.replace("Point Defence ", "Point defence ").replace(" Battery", " battery")}${n > 1 ? ` ${k + 1}` : ""}`, dice, gauss: w.battery === "gauss", ...(w.battery === "gauss" ? { rounds: 12 } : {}) });
      } else if (w.kind === "screen") {
        if (w.screen === "mesonScreen") screens.meson++; else screens.damper++;
      }
    }
  }
  // Sand and missiles shared out among the turrets that use them: 20 canisters and 12 missiles a rack at most.
  // (Barbettes and bays come loaded with their own.)
  const sanders = out.filter((m) => m.groups.some((g) => g.sand)), turretRacks = out.filter((m) => !m.bay && !m.spinal && !/^Barbette/.test(m.label) && m.groups.some((g) => g.missile));
  for (const m of sanders) m.sand = Math.min(20, Math.ceil((sandHeld || 20 * sanders.length) / sanders.length));
  for (const m of turretRacks) m.missiles = Math.min(m.cap ?? 12, Math.ceil((missilesHeld || (m.cap ?? 12) * turretRacks.length) / turretRacks.length));
  // Whatever the design carries beyond that is in the magazine, for reloading (Core p172).
  // House rule (docs/design.md, Ammunition is free): every fight starts full, nothing used is carried over or bought
  // back. Revocable: the book's rule (High Guard, Cr25,000 a ton of 20 canisters) may replace it.
  const loadedSand = out.reduce((t, m) => t + m.sand, 0), loadedMissiles = turretRacks.reduce((t, m) => t + m.missiles, 0);
  return { mounts: out, batteries, screens,
    stores: { sand: Math.max(0, sandHeld - loadedSand), missiles: Math.max(0, missilesHeld - loadedMissiles), ...(Object.keys(ord).length ? { ord } : {}) } };
}

export function shipOfDesign(design: Design, name: string, armEmpty: boolean): Omit<CombatShip, "crew"> {
  const s = sheet(design);
  const thrust = thrustOf(design), drive = design.manoeuvre;
  return {
    name, type: s.name, tons: s.hullTons, tl: s.tl, hullMax: s.hullPoints, hull: s.hullPoints,
    jump: jumpOf(design),
    power: (() => {
      const basic = s.hullTons * 0.2;
      // A concealed drive draws the power of its whole rating for half the Thrust.
      const perThrust = s.hullTons * 0.1 * (typeof drive === "object" && drive.concealed ? drive.thrust / Math.max(1, thrust) : 1);
      const all = s.powerRequirements.filter((e) => !e.whenJumping).reduce((t, e) => t + e.power, 0);
      return { available: s.powerAvailable, basic, perThrust, rest: Math.max(0, all - basic - perThrust * thrust) };
    })(),
    armour: s.armourProtection, armourMax: s.armourProtection, thrust, sensorDM: SENSOR_DM[design.sensors ?? "basic"] ?? -4,
    ...(() => {
      const m = mountsOf(design, armEmpty);
      return { mounts: m.mounts, stores: m.stores, ...(m.batteries.length ? { batteries: m.batteries } : {}), ...(m.screens.meson || m.screens.damper ? { screens: m.screens } : {}) };
    })(),
    ...(design.hull.options?.includes("radiationShielding") ? { shielded: true } : {}),
    ...(design.hull.stealth ? { stealthDM: STEALTH_TYPES[design.hull.stealth].dm } : {}),
    ...((design.systems ?? []).some((x) => "flat" in x && x.flat === "breachingTube") ? { breachingTube: true } : {}),
    ...((design.systems ?? []).some((x) => "flat" in x && x.flat === "armoury") ? { armoury: true } : {}),
    ...(countermeasuresOf(design) ? { countermeasures: countermeasuresOf(design) } : {}),
    ...(design.weapons?.some((w) => w.kind === "blackGlobe") ? { globe: globeOf(design, s) } : {}),
    hold: s.cargoTons, crits: {}, fuelLost: 0, cargoLost: 0, hurt: 0,
    processing: s.software.processing,
    fireControl: design.software?.find((x) => x.software === "fireControl")?.level ?? 0,
    evade: design.software?.find((x) => x.software === "evade")?.level ?? 0,
    ...softOf((p) => { const x = design.software?.find((y) => y.software === p); return x ? x.level ?? 0 : undefined; },
      (design.systems ?? []).some((x) => "perTon" in x && x.perTon === "repairDrones")),
  };
}

/** A ship's software in a fight, in the order her computer loads it, by its name in the rules. */
const LOADED = [["fireControl", "fireControl"], ["evade", "evade"], ["afc", "advancedFireControl"], ["launch", "launchSolution"], ["ew", "electronicWarfare"],
  ["bsew", "broadSpectrumEw"], ["battle", "battleSystem"], ["autoRepair", "autoRepair"]] as const;

/** No power for the drive, the guns, the sensors, the computer or a jump: the plant wrecked (Severity 4 or more, Core p170), or nothing in the tanks to run it. */
export const powerDead = (sh: CombatShip): boolean => !!sh.dry || (sh.crits.power ?? 0) >= 4;

/**
 * What a ship's computer runs in a round of a fight (Core p170, Bridge hits): all of her software; none of it while the
 * computer reboots (Severity 2, this round and the next), once it is destroyed (5), or with no power to run it (the
 * pirate run: Evade went on working with the plant wrecked); from Severity 3, what half its bandwidth has room for, in
 * the order it loads, each at the best level that fits.
 */
export function computerRuns(sh: CombatShip, round: number): NonNullable<CombatShip["soft"]> & { fireControl: number; evade: number } {
  const sev = sh.crits.bridge ?? 0, all = { fireControl: sh.fireControl ?? 0, evade: sh.evade ?? 0, ...sh.soft };
  if (sev >= 5 || (sh.reboot ?? -1) >= round || powerDead(sh)) return { fireControl: 0, evade: 0 };
  if (sev < 3 || sh.processing === undefined) return all;
  let room = Math.floor(sh.processing / 2);
  const out: Record<string, number | boolean> = { fireControl: 0, evade: 0 };
  for (const [key, name] of LOADED) {
    const has = all[key], f = SOFTWARE[name];
    if (!has) continue;
    for (let n = has === true ? f.firstLevel : has; n >= f.firstLevel; n--) {
      const bw = f.levels[n - f.firstLevel]?.bandwidth ?? Infinity;
      if (bw <= room) { room -= bw; out[key] = has === true ? true : n; break; }
    }
  }
  return out as ReturnType<typeof computerRuns>;
}

/** Electronic Warfare software (High Guard p74): its level as a DM to every electronic warfare check made from the ship. */
/** Her countermeasures' DM on jamming and electronic warfare, if she has a suite. */
export const counterDM = (sh: CombatShip): { label: string; dm: number }[] => (sh.countermeasures ? [{ label: sh.countermeasures >= 6 ? "military countermeasures" : "countermeasures", dm: sh.countermeasures }] : []);
export const ewDM = (sh: CombatShip, round: number): { label: string; dm: number } => { const ew = computerRuns(sh, round).ew ?? 0; return { label: `Electronic Warfare/${ew}`, dm: ew }; };

/** Sensors hit (Core p170): DM-2 to every check that uses them. */
export const sensorsHit = (sh: CombatShip): { label: string; dm: number } => ({ label: "sensors damaged", dm: (sh.crits.sensors ?? 0) >= 1 ? -2 : 0 });

/**
 * The marines aboard a warship, the law's or a navy's (the user's, 17 December 2026: a battle cruiser boarded with five):
 * those the book gives her class, her design's own, or else two for each 100 tons.
 */
export function marinesOf(design: Design): number {
  return BOOK_MARINES[design.name] ?? design.marines ?? Math.max(2, Math.round(design.hull.tons / 50));
}
/** Core p208, High Guard p223. */
const BOOK_MARINES: Record<string, number> = { "Patrol Corvette": 8, "Kinunir Battle Cruiser": 35 };

/** High Guard's software in a fight, from the levels a ship runs (undefined: not run). */
function softOf(level: (p: string) => number | undefined, drones: boolean): { soft?: NonNullable<CombatShip["soft"]> } {
  const soft: NonNullable<CombatShip["soft"]> = {};
  const n = (p: string) => level(p);
  if (n("advancedFireControl")) soft.afc = n("advancedFireControl");
  if (n("launchSolution")) soft.launch = n("launchSolution");
  if (n("electronicWarfare")) soft.ew = n("electronicWarfare");
  if (n("broadSpectrumEw") !== undefined) soft.bsew = true;
  if (n("battleSystem")) soft.battle = n("battleSystem");
  if (n("autoRepair") && drones) soft.autoRepair = n("autoRepair");
  return Object.keys(soft).length ? { soft } : {};
}

/**
 * A black globe's capacitors (High Guard pp42-43): a fifth of the jump drive's tons and any bought, 50 points of
 * damage a ton; switched off, they discharge 1% of the ship's tons × 10% of the power plant's tons a round.
 */
function globeOf(design: Design, s: ReturnType<typeof sheet>): NonNullable<CombatShip["globe"]> {
  const tonsOf = (key: string) => s.lines.filter((l) => l.key === key).reduce((t, l) => t + (l.tons ?? 0), 0);
  const capacitorTons = tonsOf("jump") * CAPACITORS.fromJumpDrive + (design.extraCapacitorTons ?? 0);
  return { capacity: Math.round(capacitorTons * CAPACITORS.absorbsPerTon), stored: 0, flicker: 0, discharge: Math.max(1, Math.round(s.hullTons * 0.01 * tonsOf("powerPlant") * 0.1)) };
}

/** A crew member's hand at a duty, as the fight keeps it (skills.ts handOf): their level (−3 untrained) and the best of these characteristics' DMs. */
function handOf(m: CrewMember | undefined, skill: string, spec: string | undefined, stats: (keyof CrewMember["dm"])[]): Hand {
  if (!m) return { name: "nobody", dm: -3, skill: -3 };
  const h = handAt(m, { skill, stats, ...(spec !== undefined ? { spec } : {}) });
  return { name: h.name, dm: h.dm, skill: h.level, ...(h.stat ? { stat: h.stat } : {}) };
}

/** The best aboard for a skill (nobody, at -3, if nobody does better than that). */
function bestHand(crew: readonly CrewMember[], skill: string, spec: string | undefined, stats: (keyof CrewMember["dm"])[]): Hand {
  // On a tie, the higher skill (skills.ts byHand).
  return crew.map((m) => handOf(m, skill, spec, stats)).reduce((a, b) => (b.dm > a.dm || (b.dm === a.dm && b.skill > a.skill) ? b : a), { name: "nobody", dm: -3, skill: -3 });
}

/** Those holding these posts, or, with nobody holding any, the whole crew. */
const posted = (crew: readonly CrewMember[], posts: readonly string[]) => {
  const at = crew.filter((m) => rolesOf(m).some((p) => posts.includes(p)));
  return at.length ? at : crew;
};

/** Everyone's hand at the sensors, or at the radio (comms), best first; of two as good, whose post it is (crew.ts sensorPost), then the higher skill. */
const atSensors = (crew: readonly CrewMember[], spec: "sensors" | "comms" = "sensors"): Hand[] =>
  crew.map((m) => ({ h: handOf(m, "Electronics", spec, ["INT", "EDU"]), post: sensorPost(m) }))
    .sort((a, b) => b.h.dm - a.h.dm || a.post - b.post || b.h.skill - a.h.skill).map((x) => x.h);

/**
 * Those who man the mounts, in order (the user's, 11 December 2026; Core p164, anyone aboard can take a turret): the
 * gunners, best first; then the marines and the crew with no duty of their own in a fight who have Gunner, best first;
 * then the rest of those, untrained. The pilots, engineers, captain and sensor operator stay at their posts. Who sits
 * at which console is for show (a ship may have several of a kind): it doesn't decide who mans the guns.
 */
function gunnerOrder(crew: readonly CrewMember[]): CrewMember[] {
  const gun = (m: CrewMember) => handOf(m, "Gunner", "turret", ["DEX"]);
  const best = (list: readonly CrewMember[]) => [...list].sort((a, b) => gun(b).dm - gun(a).dm || gun(b).skill - gun(a).skill);
  const gunners = crew.filter((m) => rolesOf(m).includes("gunner"));
  const free = crew.filter((m) => !gunners.includes(m) && !rolesOf(m).some((p) => DUTY_POSTS.includes(p)));
  return [...best(gunners), ...best(free.filter((m) => gun(m).skill >= 0)), ...best(free.filter((m) => gun(m).skill < 0))];
}

/**
 * The marines on duty (Core p164: ready to board or repel boarders), not at a gun: `atGuns`, the names on the mounts.
 * With none on duty, a defender takes DM-2 (Core p175).
 */
export function marinesOnDuty(crew: readonly CrewMember[], atGuns: readonly string[]): CrewMember[] {
  return crew.filter((m) => rolesOf(m).includes("marine") && !atGuns.includes(m.name));
}

/**
 * Who is on each mount, in order (playerCrew's gunners, before any Virtual Gunner): those aboard and fit for duty. The
 * weapons table on Sensors shows them; a drill turret's gunner works its drill (prospect.ts drillHands).
 */
export function mountGunners(crew: readonly CrewMember[]): CrewMember[] {
  return gunnerOrder(crew.filter((m) => !m.away && !unconscious(m) && !m.refusing));
}

/** One captain (Core p164): the crew's captain if there is one, else the best at Tactics and Leadership together; the rest after, best first. */
function commandOrder(crew: readonly CrewMember[]): CrewMember[] {
  const command = (m: CrewMember) => Math.max(-3, skillNow(m, "Tactics", "naval")) + Math.max(-3, skillNow(m, "Leadership"));
  const captain = crew.find((m) => rolesOf(m).includes("captain"));
  return [...(captain ? [captain] : []), ...[...crew].filter((m) => m !== captain).sort((a, b) => command(b) - command(a))];
}

/** Someone's hand in a boarding fight: Gun Combat and DEX, or Melee and STR or DEX (the Core Rulebook's melee attack, the user's, 20 December 2026), whichever is better. */
function boarderHand(m: CrewMember): Hand {
  const g = handOf(m, "Gun Combat", undefined, ["DEX"]), me = handOf(m, "Melee", undefined, ["STR", "DEX"]);
  return g.dm >= me.dm ? g : me;
}

const canFight = (m: CrewMember) => skillNow(m, "Gun Combat") >= 0 || skillNow(m, "Melee") >= 0;

/**
 * The player's crew at their duties: the best of a duty's post holders does it (else the best aboard); who sits at
 * which console is for show.
 */
export function playerCrew(crew: readonly CrewMember[], mounts: number): Crew {
  // Gunners: one to a mount.
  const order = gunnerOrder(crew);
  const gunners = Array.from({ length: mounts }, (_, i) => (order[i] ? handOf(order[i], "Gunner", "turret", ["DEX"]) : null));
  const captain = commandOrder(crew)[0];
  return {
    pilot: bestHand(posted(crew, PILOTS), "Pilot", "spacecraft", ["DEX"]),
    gunners,
    sensors: atSensors(crew)[0] ?? handOf(undefined, "Electronics", "sensors", []),
    comms: atSensors(crew, "comms")[0] ?? handOf(undefined, "Electronics", "comms", []),
    engineer: bestHand(posted(crew, ENGINEERS), "Engineer", undefined, ["INT", "EDU"]),
    tactics: handOf(captain, "Tactics", "naval", ["INT"]),
    leadership: handOf(captain, "Leadership", undefined, ["SOC"]),
    aboard: crew.length, fighters: crew.filter(canFight).length, marines: crew.filter((m) => rolesOf(m).includes("marine")).length,
    boarders: crew.map(boarderHand).reduce((a, b) => (b.dm > a.dm ? b : a), { name: "nobody", dm: -3, skill: -3 }),
    screens: bestHand(crew, "Gunner", "screen", ["DEX"]),
    liar: bestHand(crew, "Deception", undefined, ["INT", "SOC"]),
  };
}

/**
 * Who could take each duty, best first, and who fights (Roster). Duties are not shared out here: the engine
 * gives a fallen person's duty to the first in its list still standing (and, for a mount, not on another).
 */
function rosterOf(all: readonly CrewMember[], standing: readonly CrewMember[]): Roster {
  const best = (skill: string, spec: string | undefined, stats: (keyof CrewMember["dm"])[]) =>
    standing.map((m) => handOf(m, skill, spec, stats)).sort((a, b) => b.dm - a.dm || b.skill - a.skill);
  const command = commandOrder(standing);
  return {
    phys: Object.fromEntries(all.map((m) => [m.name, currentPhys(m)])),
    duties: {
      pilot: best("Pilot", "spacecraft", ["DEX"]),
      gunners: gunnerOrder(standing).map((m) => handOf(m, "Gunner", "turret", ["DEX"])),
      sensors: atSensors(standing),
      engineer: best("Engineer", undefined, ["INT", "EDU"]),
      tactics: command.map((m) => handOf(m, "Tactics", "naval", ["INT"])),
      leadership: command.map((m) => handOf(m, "Leadership", undefined, ["SOC"])),
      boarders: standing.map(boarderHand).sort((a, b) => b.dm - a.dm),
    },
    fighters: standing.filter(canFight).map((m) => m.name),
    marines: standing.filter((m) => rolesOf(m).includes("marine")).map((m) => m.name),
  };
}

/** The player's ship for a fight: its design, with the damage it already carries (hull lost, faults). */
export function playerShip(designText: string, name: string, crew: readonly CrewMember[],
  wear: { hullLost: number; faults: readonly (string | { kind: string; mount?: string; destroyed?: boolean; severity?: number })[]; software?: Partial<Record<string, number>> }): CombatShip {
  const design = parse(designText)!;
  const base = shipOfDesign(design, name, false);
  // Anyone already out cold from old wounds takes no duty; they are still aboard, and can be hurt again.
  // Anyone away aboard a prize (marque.ts) is not in the fight.
  const here = crew.filter((m) => !m.away && !m.dead);
  // Anyone refusing duty (crew.ts refusing) is aboard, and can be hurt, but takes no part.
  const standing = here.filter((m) => !unconscious(m) && !m.refusing), out = here.filter((m) => unconscious(m)).map((m) => m.name);
  const ship: CombatShip = {
    ...base, crew: { ...playerCrew(standing, base.mounts.length), aboard: here.length }, people: here.map((m) => m.name), injuries: [],
    roster: rosterOf(here, standing), ...(out.length ? { down: out } : {}),
  };
  // The software the computer runs now (software.ts runningSoftware: the design's and what was bought, as far as the
  // bandwidth goes, less what is switched off), in place of the design's own.
  if (wear.software) {
    const run = wear.software;
    ship.fireControl = run.fireControl ?? 0;
    ship.evade = run.evade ?? 0;
    const soft = softOf((p) => run[p], (design.systems ?? []).some((x) => "perTon" in x && x.perTon === "repairDrones")).soft;
    if (soft) ship.soft = soft; else delete ship.soft;
    // Virtual Gunner (any number of turrets) and Virtual Crew (up to five posts): they take a post where nobody aboard
    // is better at it, at the package's level as skill and DM (High Guard p75).
    const virtual = (name: string, n: number) => ({ name, dm: n, skill: n });
    const better = (h: { skill: number; dm: number } | null, n: number) => !h || h.dm < n;
    const vg = run.virtualGunner, vc = run.virtualCrew;
    if (vg !== undefined) ship.crew.gunners = ship.crew.gunners.map((h) => (better(h, vg) ? virtual(`Virtual Gunner/${vg}`, vg) : h));
    if (vc !== undefined) {
      let left = 5;
      if (better(ship.crew.pilot, vc)) { ship.crew.pilot = virtual(`Virtual Crew/${vc}`, vc); left--; }
      // The radio is the sensor operator's work too: no post of its own.
      if (better(ship.crew.comms ?? null, vc)) ship.crew.comms = virtual(`Virtual Crew/${vc}`, vc);
      if (left && better(ship.crew.sensors, vc)) { ship.crew.sensors = virtual(`Virtual Crew/${vc}`, vc); left--; }
      ship.crew.gunners = ship.crew.gunners.map((h) => (left > 0 && better(h, vc) ? (left--, virtual(`Virtual Crew/${vc}`, vc)) : h));
    }
  }
  ship.hull = Math.max(1, ship.hullMax - wear.hullLost);
  // Faults stand for critical hits already taken (upkeep.ts; combat/game.ts): each drive fault a point of Thrust
  // (Severity 2 for one, up to 5 for none left), the jump drive disabled (or destroyed), a turret damaged or gone.
  const faults = wear.faults.map((f) => (typeof f === "string" ? { kind: f } : f));
  const drive = faults.filter((f) => f.kind === "mdrive").length;
  // Severity 5 is no Thrust at all: past Severity 4 (three off), a drive with Thrust left loses the rest from its rating.
  if (drive) { const most = drive >= ship.thrust; ship.crits.mdrive = most ? 5 : Math.min(4, drive + 1); if (!most && drive > 3) ship.thrust -= drive - 3; }
  const jd = faults.find((f) => f.kind === "jdrive");
  if (jd) ship.crits.jdrive = jd.destroyed ? 3 : 2;
  // The plant and turrets at the Severity their faults keep (docs/design.md: "faults keep their Severity").
  const plant = Math.max(0, ...faults.filter((f) => f.kind === "power").map((f) => ("severity" in f ? f.severity : undefined) ?? 1));
  if (plant) ship.crits.power = plant;
  for (const f of faults.filter((x) => x.kind === "weapon")) {
    const m = ship.mounts.find((x) => x.label === f.mount) ?? ship.mounts.find((x) => x.state === "ok");
    if (m) m.state = f.destroyed ? "destroyed" : (("severity" in f ? f.severity : undefined) ?? 1) >= 2 ? "disabled" : "damaged";
  }
  ship.atStart = { crits: { ...ship.crits }, mounts: Object.fromEntries(ship.mounts.map((m) => [m.label, m.state])) };
  const lines = sheet(design).lines;
  const mcr = (key: string) => lines.filter((l) => l.key === key).reduce((t, l) => t + (l.cost ?? 0), 0);
  ship.prices = { jump: Math.round(mcr("jump") * 1_000_000), mounts: Object.fromEntries(ship.mounts.map((m) => [m.label, mountPrice(m)])) };
  return ship;
}

/** What a mount and its weapons cost new, Cr (High Guard pp28-36: the turret, or a barbette's, bay's or spinal's own price). */
export function mountPrice(m: Mount): number {
  const heavy = m.bay || m.spinal || m.groups.some((x) => x.kind === "barbette" || x.torpedo || x.label.includes("barbette"));
  if (heavy) return Math.round(m.groups.reduce((t, x) => t + (x.mcr ?? 5), 0) * 1_000_000);
  const weapons = m.groups.reduce((t, x) => t + x.count, 0);
  const mount = m.fixed ? 0.1 : weapons >= 3 ? 1 : weapons === 2 ? 0.5 : 0.2;
  const mcr = m.groups.reduce((t, x) => t + (x.mcr ?? (x.kind === "barbette" ? 5 : TURRET_WEAPONS[x.kind].cost)) * x.count, 0) + mount;
  return Math.round(mcr * 1_000_000);
}

/**
 * What a ship after our goods carries to take us with (the user's, 28 December 2026: "Could pirates make more effort to board
 * rather than disable?"): grapples, better on a ship built for it; on some, an ion cannon in a barbette, to stop us dead without
 * a mark on the cargo, where a hardpoint is free or in place of a turret; and on some of the biggest, a medium repulsor bay to
 * hold a ship of up to 200 tons (High Guard pp30, 34, 57). How many have them is a house rule.
 */
function fitToBoard(base: { tons: number; thrust: number; mounts: Mount[]; grapple?: number }, r: () => number): void {
  if (base.tons < 100) return;
  const warlike = base.tons >= 400 && base.thrust > 1, fit = (weapon: WeaponChoice) => {
    const free = base.mounts.length < Math.floor(base.tons / 100), k = free ? base.mounts.length : base.mounts.length - 1;
    const m = mountsOf({ weapons: [weapon] }, false).mounts[0]!;
    base.mounts[k] = { ...m, id: `m${k}`, label: m.label.replace(/\d+$/, String(k + 1)) };
  };
  base.grapple = warlike ? 0 : -1;
  if (base.tons >= 800 && r() < 1 / 4) fit({ kind: "bay", size: "medium", weapon: "repulsor" });
  else if (base.tons >= 200 && r() < (warlike ? 1 / 3 : 1 / 6)) fit({ kind: "barbette", weapon: "ionCannon" });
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
  // One pirate crew in five are veterans (foes.ts), one in three where it is dangerous.
  const crew = foe.veterans && r() < foe.veterans ? { ...foe, skill: 2, better: 0 } : foe;
  return crewedShip(entry.text, foeShipName(foe, r), crew, r, true);
}

/** A ship of theirs quicker than `quick`, with every bunk she has to spare full of boarders; null if they have none. */
function pickCatcher(r: () => number, foe: Foe, quick: number): CombatShip | null {
  const ships = CATCHERS.ships.filter((x) => { const d = DESIGNS.find((y) => y.name === x.name); return !!d && thrustOf(parse(d.text)!) > quick; });
  if (!ships.length) return null;
  const sh = pirateShip(r, { ...foe, ships }), rooms = parse(DESIGNS.find((d) => d.name === sh.type)!.text)!.staterooms ?? 0;
  const n = Math.max(sh.crew.fighters, rooms * 2 - Math.min(rooms, 2) - 3 - sh.mounts.length);
  return { ...sh, crew: { ...sh.crew, aboard: n + 3 + sh.mounts.length, fighters: n, marines: n } };
}

/**
 * A name for one of a foe's ships: their own power's where it has its own, or that of the space they are met in. Pirates mostly from the generator's 600-odd (shipnames.ts pirateName), now and then
 * one of foes.ts's own: from those ten alone the same pirate came back twice in a hundred days, once after we'd
 * surrendered to her and once to be destroyed (the user's playtest, 14 December 2026).
 */
export function foeShipName(foe: Foe, r: () => number): string {
  const theirs = powerShipName(r, foe.space);
  if (theirs) return theirs;
  if (foe.id === "pirates" && r() < 0.8) return pirateName(r);
  return foe.names[Math.floor(r() * foe.names.length)] ?? "";
}

/** Rolls a hand of theirs: at the foe's skill or one better, with a characteristic DM of 0 or +1. */
export const handsOf = (foe: Foe, r: () => number) => (name: string): Hand => {
  const skill = foe.skill + (r() < foe.better ? 1 : 0), dm = skill + (r() < 0.4 ? 1 : 0);
  return { name, dm, skill };
};

/** Her people at a fight's posts, all but those aboard to board: "their pilot", or "her pilot" for a ship on our side. */
export const theirPosts = (base: { mounts: readonly unknown[] }, hand: (name: string) => Hand, whose: "their" | "her" = "their") => ({
  pilot: hand(`${whose} pilot`), gunners: base.mounts.map((_, i) => hand(`${whose} gunner${base.mounts.length > 1 ? ` ${i + 1}` : ""}`)),
  sensors: hand(`${whose} sensor operator`), engineer: hand(`${whose} engineer`), tactics: hand(`${whose} captain`), leadership: hand(`${whose} captain`),
});

/**
 * A ship of a design, crewed for their side: a crew at the foe's skill (and one better at its odds), a
 * characteristic DM of 0 or +1, and raiders aboard to board and to crew a prize (on the law's ships, marines: marinesOf), no
 * more in all than two to a stateroom, two staterooms kept to one (her officers').
 * `armEmpty`: an unarmed design armed as pirates arm her, with a double turret (a pulse laser and a sandcaster).
 */
export function crewedShip(text: string, name: string, foe: Foe, r: () => number, armEmpty: boolean): CombatShip {
  const design = parse(text)!;
  const base = shipOfDesign(design, name, armEmpty);
  // An unarmed design is armed by its pirates: a double turret, a pulse laser and a sandcaster.
  if (armEmpty && !base.mounts.length) base.mounts.push({ id: "m0", label: "Double turret 1", groups: [groupOfWeapon("pulseLaser", 1), groupOfWeapon("sandcaster", 1)], sand: 20, missiles: 0, state: "ok" });
  if (armEmpty && foe.take.cargo) fitToBoard(base, r);
  // A crew at skill 1 or 2, with a characteristic DM of 0 or +1; raiders aboard to board and to crew a prize.
  const hand = handsOf(foe, r);
  // No more aboard than she can house, two to a stateroom (the user's, 14 December 2026, design question 7: a 100 t
  // Scout/Courier, four staterooms, came with 13; double occupancy, High Guard 2022), but two staterooms kept to one,
  // for her captain and an officer, whatever her size. A design with no staterooms (a cutter) keeps the roll.
  const rooms = design.staterooms ?? 0, single = Math.min(rooms, 2);
  const rolled = 3 + dieOf(r), room = rooms ? single + (rooms - single) * 2 : 0;
  const raiders = foe.take.arrest ? marinesOf(design) : room > 0 ? Math.max(1, Math.min(rolled, room - 3 - base.mounts.length)) : rolled;
  return {
    ...base,
    crew: {
      ...theirPosts(base, hand),
      aboard: raiders + 3 + base.mounts.length, fighters: raiders, marines: raiders, boarders: hand("their boarders"),
    },
  };
}

/**
 * A rough measure of a ship's fighting strength (house rule, for sizing a group: foes.ts): her firepower (dice of
 * damage a round, a missile rack counted as 4; each further weapon of a kind in a turret adds a point a die to the one
 * attack, Core p169, not an attack of its own) and one, times what it takes to stop her (her hull, and ten for each
 * point of armour, which turns light weapons away).
 */
export function strengthOf(sh: Pick<CombatShip, "mounts" | "hullMax" | "armour">): number {
  const fp = sh.mounts.reduce((t, m) => t + m.groups.reduce((u, g) => u + (g.sand ? 0 : g.missile ? 4 * g.count : g.dice * (1 + (g.count - 1) / 3.5) * g.multiple), 0), 0);
  return (fp + 1) * (sh.hullMax + 10 * sh.armour);
}

/** A small craft (a fighter, an armed pinnace) on their side: a pilot and a gunner a mount, nobody to board with. Null if she is unarmed. */
export function craftShip(text: string, name: string, foe: Foe, r: () => number): CombatShip | null {
  const design = parse(text);
  if (!design) return null;
  const base = shipOfDesign(design, name, false);
  if (!base.mounts.length) return null;
  const hand = handsOf(foe, r);
  const pilot = hand("her pilot");
  return {
    ...base,
    crew: { pilot, gunners: base.mounts.map((_, i) => (i === 0 && base.tons <= 20 ? pilot : hand(`her gunner${base.mounts.length > 1 ? ` ${i + 1}` : ""}`))),
      sensors: pilot, engineer: pilot, tactics: pilot, leadership: pilot, aboard: 1 + base.mounts.length, fighters: 0, marines: 0, boarders: pilot },
  };
}

/** The design a carried craft's label names (a small craft), if the designer has her. */
function craftDesign(label: string): { name: string; text: string } | undefined {
  const l = label.toLowerCase();
  return DESIGNS.filter((d) => d.tons < 100).sort((a, b) => b.name.length - a.name.length).find((d) => l.includes(d.name.toLowerCase()) || d.name.toLowerCase() === l);
}

/**
 * The rest of a group (foes.ts `group`), after the first ship: more ships of the band, then the armed small craft
 * the first carries (up to four, launched as fighters), then a flight of fighters. Each only while the group's
 * strength stays within its budget of ours (`force`: one more at least and every small craft, no budget).
 */
export function wingOf(r: () => number, foe: Foe, lead: CombatShip, ours: number, force = false, quick = 0): CombatShip[] {
  const g = foe.group;
  if (!g) return [];
  const budget = force ? Infinity : g.budget * Math.max(1, ours);
  let total = strengthOf(lead);
  const out: CombatShip[] = [], names = new Set([lead.name]);
  const fits = (sh: CombatShip) => { const x = strengthOf(sh); if (total + x > budget) return false; total += x; return true; };
  const named = (sh: CombatShip) => { let n = sh.name, k = 2; while (names.has(n)) n = `${sh.name} ${["II", "III", "IV", "V"][k++ - 2] ?? k}`; names.add(n); return { ...sh, name: n }; };
  // Where we could outrun the rest, one who can catch us, with as many boarders as she can house.
  const chase = foe.take.cargo && quick >= CATCHERS.from && lead.thrust <= quick && r() < CATCHERS.chance ? pickCatcher(r, foe, quick) : null;
  if (chase) { const sh = named(chase); if (fits(sh)) out.push(sh); }
  for (const [i, p] of (g.more ?? []).entries()) {
    if (!(force && i === 0) && r() >= p) break;
    const sh = named(pirateShip(r, foe));
    if (!fits(sh)) break;
    out.push(sh);
  }
  if (g.craft) {
    const design = parse(DESIGNS.find((d) => d.name === lead.type)?.text ?? "");
    for (const c of design?.craft ?? []) {
      if (c.kind !== "smallCraft") continue;
      const d = craftDesign(c.label);
      if (!d) continue;
      for (let k = 0; k < Math.min(c.quantity ?? 1, 4); k++) {
        const sh = craftShip(d.text, `${possessive(lead.name)} ${c.label.toLowerCase()}${(c.quantity ?? 1) > 1 ? ` ${k + 1}` : ""}`, foe, r);
        if (!sh || !fits(sh)) break;
        out.push(sh);
      }
    }
  }
  if (g.flight && (force || r() < g.flight.chance)) {
    const f = g.flight, d = DESIGNS.find((x) => x.name === f.name);
    const n = f.min + Math.floor(r() * (f.max - f.min + 1));
    for (let k = 0; d && k < n; k++) {
      const sh = craftShip(d.text, `${f.callsign} ${k + 1}`, foe, r);
      if (!sh || !fits(sh)) break;
      out.push(sh);
    }
  }
  return out;
}
