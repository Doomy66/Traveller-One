import * as B from "@babylonjs/core";
import type { CombatState, LogLine } from "../shared/combat/engine";
import { LOCATIONS, LOCATION_NAME, type Band, type CombatShip, type Location } from "../shared/combat/ships";
import { buildBlasts } from "./blasts";
import { ShipModels, lengthFor, modelFor, type Model, type ShipBody } from "./shipmodels";

/**
 * Their ships in a fight, outside the windows (docs/design.md, Ship combat): every one of theirs still in it, each a
 * hull for her type (shipmodels.ts), as long as her tonnage makes her, off the bow on a bearing of her own, nearer
 * the further the band. With her running lights and strobe, the glow of her drive while she manoeuvres, and the
 * flash of her turret as she fires.
 *
 * House rule on looks: each is drawn much nearer than she really is (SEEN), so she can be made out at any range;
 * really, beyond Close a ship is a point of light at best. The bands still read: a ship at Adjacent fills a good part
 * of a window, one at Distant is a speck with her lamps.
 *
 * The fight is played out as its log comes in, a line at a time: our beams reaching out to her and bursting on her
 * hull when they hit, hers coming in at us and bursting on our own hull ahead of the bridge (and onHitUs, for the
 * sparks inside), point defence breaking up missiles between us, and a ship of theirs destroyed blowing apart.
 */
export interface PirateOut {
  /** The fight now (or none): shows, places and turns their ships, and plays what has happened since last time. */
  set(c: CombatState | null): void;
  /** As the traffic's, for outside.ts; their ships keep their bearings off our bow, however the ship turns (placeOf). */
  setAngle(radians: number): void;
  /** Told as a hit on our ship bursts outside: where a critical hit struck (null for the hull), and how hard (1 to 3). */
  onHitUs(cb: (loc: Location | null, strength: number) => void): void;
}

/** How far off each is drawn in each band (metres): nearer than she is (the house rule above), further for each band out. */
const SEEN: Readonly<Record<Band, number>> = {
  adjacent: 250, close: 700, short: 1_400, medium: 2_400, long: 3_800, veryLong: 5_500, distant: 7_500,
};
/** Alongside, docked: this far off, beam on. */
const ALONGSIDE = 90;
/** Between one line's fire and the next, as a round's log plays out (ms). */
const BEAT = 320;

/** Which hull stands in for a ship of a fight's type (shipmodels.ts has them by the traffic's kinds). */
function modelOfType(type: string, seed: number): Model {
  const t = type.toLowerCase();
  if (t.includes("wasp")) return "WaspHeavyFighter";
  if (t.includes("gremlin")) return "Gremlin";
  if (t.includes("swan")) return "Swan";
  if (t.includes("fighter")) return "Spitfire";
  if (t.includes("corsair")) return "Striker";
  if (t.includes("x-boat") || t.includes("express boat")) return "XBoat";
  if (t.includes("scout") || t.includes("courier")) return "Scout";
  if (t.includes("safari")) return "SafariShip";
  if (t.includes("yacht")) return "Yacht";
  if (t.includes("gazelle")) return "Executioner";
  if (t.includes("defence boat") || t.includes("defense boat")) return "SystemDefenceBoat";
  if (t.includes("corvette") || t.includes("patrol cruiser")) return "PatrolCorvette";
  if (t.includes("lodestar")) return "Lodestar";
  if (t.includes("foo3")) return "FOO3";
  if (t.includes("roam pod")) return "RoamPod";
  if (t.includes("rockhound")) return "Rockhound";
  if (t.includes("mining") || t.includes("seeker") || t.includes("prospector")) return "MiningShip";
  if (t.includes("cutter")) return "PoliceCutter";
  if (t.includes("pinnace")) return "Pinnace";
  if (t.includes("lab")) return "LabShip";
  if (t.includes("shuttle")) return "Shuttle";
  if (t.includes("subsidised merchant")) return "SubsidisedMerchant";
  if (t.includes("liner")) return "PassengerLiner";
  if (t.includes("hauler") || t.includes("freighter")) return "CargoHauler";
  if (t.includes("tanker")) return "FuelTanker";
  if (/subsidised|merchant/.test(t)) return "SubsidisedMerchant";
  if (t.includes("far trader")) return "FarTrader";
  if (t.includes("trader")) return "FreeTrader";
  return modelFor("Unknown", seed);
}

type FoeState = "fighting" | "disabled" | "destroyed" | "gone";
/** One of their ships as the fight has her now. */
interface Seen { key: string; ship: CombatShip; range: Band; docked: boolean; fleeing: boolean; moving: boolean; state: FoeState }

/** Every ship of theirs the fight knows of, in focus, waiting in the wing, or out of it and how. */
function shipsOf(c: CombatState): Seen[] {
  const out: Seen[] = [];
  const focusKey = c.focus ?? "e0";
  // The one in focus: her outcome is the fight's while she is the last of them.
  const focusState: FoeState = !c.outcome ? "fighting"
    : c.outcome === "pirates destroyed" ? "destroyed"
    : c.outcome === "pirates fled" || c.outcome === "escaped" || c.outcome === "jumped" ? "gone"
    : c.outcome === "pirates disabled" || c.outcome === "yielded" || c.outcome === "taken" || c.outcome === "boarders repelled" ? "disabled"
    : "fighting";
  out.push({ key: focusKey, ship: c.ships.pirate, range: c.range, docked: !!c.docked, fleeing: !!c.fleeing, moving: c.turns.pirate.intent.move !== "hold", state: focusState });
  for (const p of c.wing ?? []) {
    out.push({ key: p.key, ship: p.ship, range: p.range, docked: p.docked, fleeing: p.fleeing, moving: p.turn.intent.move !== "hold",
      // We got away from all of them, or jumped out: none of them is out there now.
      state: c.outcome === "escaped" || c.outcome === "jumped" ? "gone" : "fighting" });
  }
  for (const f of c.fallen ?? []) {
    out.push({ key: f.key, ship: f.ship, range: c.range, docked: false, fleeing: false, moving: false,
      state: f.outcome === "pirates destroyed" ? "destroyed" : f.outcome === "pirates fled" ? "gone" : "disabled" });
  }
  return out;
}

export function buildPirate(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void): PirateOut {
  const models = ShipModels.of(scene);
  const blasts = buildBlasts(scene, addOutside);
  const glowMat = (name: string, c: B.Color3) => {
    const m = new B.StandardMaterial(name, scene);
    m.disableLighting = true;
    m.diffuseColor = B.Color3.Black();
    m.emissiveColor = c;
    return m;
  };
  const redMat = glowMat("foePortLamp", new B.Color3(1, 0.12, 0.08)), greenMat = glowMat("foeStbdLamp", new B.Color3(0.15, 1, 0.3));
  const whiteMat = glowMat("foeStrobe", new B.Color3(1, 1, 1)), driveMat = glowMat("foeDrive", new B.Color3(0.45, 0.65, 1));
  const flashMat = glowMat("foeFlash", new B.Color3(1, 0.45, 0.25));
  const OUR_BEAM = new B.Color3(0.55, 0.8, 1), THEIR_BEAM = new B.Color3(1, 0.3, 0.15);
  // A little light on their hulls from our side, so a ship with the sun behind her isn't a black shape on black
  // (our own glare, the planet's shine): theirs alone, nothing else outside.
  const fill = new B.DirectionalLight("foeFill", new B.Vector3(0.15, -0.35, 1), scene);
  fill.intensity = 1.4;
  fill.diffuse = new B.Color3(0.85, 0.9, 1);
  fill.specular = new B.Color3(0.3, 0.3, 0.3);
  const lit: B.AbstractMesh[] = [];
  fill.includedOnlyMeshes = lit;
  fill.setEnabled(false);

  /** A ship of theirs outside: her hull once loaded, her lamps, where she is and where she is going. */
  interface Foe {
    key: string; root: B.TransformNode; body: ShipBody | null; asked: string; len: number;
    lamps: { port: B.Mesh; stbd: B.Mesh; strobe: B.Mesh; plume: B.Mesh; flash: B.Mesh };
    bearing: number; rise: number; dist: number; target: number;
    flee: boolean; moving: boolean; alongside: boolean; state: FoeState; hideAt: number; flashUntil: number; phase: number;
  }
  const foes = new Map<string, Foe>();
  let fightSeed = -1, seenLog = 0, hitUs: (loc: Location | null, strength: number) => void = () => {};
  let last = performance.now();
  /** Effects waiting their turn as a round's log plays out. */
  let queue: { at: number; run: () => void }[] = [];

  const sphere = (name: string, mat: B.Material, root: B.TransformNode) => {
    const m = B.MeshBuilder.CreateSphere(name, { diameter: 1, segments: 6 }, scene);
    m.material = mat;
    m.isPickable = false;
    m.parent = root;
    addOutside(m);
    return m;
  };
  const foeFor = (s: Seen, k: number): Foe => {
    let f = foes.get(s.key);
    if (!f) {
      const root = new B.TransformNode(`foe-${s.key}`, scene);
      const lamps = {
        port: sphere(`foePort-${s.key}`, redMat, root), stbd: sphere(`foeStbd-${s.key}`, greenMat, root),
        strobe: sphere(`foeStrobe-${s.key}`, whiteMat, root), plume: sphere(`foeDrive-${s.key}`, driveMat, root),
        flash: sphere(`foeFlash-${s.key}`, flashMat, root),
      };
      // A bearing off the bow of her own, from the fight's dice and her place among them: the first 10 to 25 degrees
      // to one side, the others spread either side of her; a little above the line of the consoles, in the windows.
      const r = (fightSeed % 1000) / 1000, side = r < 0.5 ? -1 : 1;
      const spread = k === 0 ? 0 : (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.17;
      const bearing = Math.max(-0.6, Math.min(0.6, side * (0.17 + (r % 0.5) * 0.5) + spread * side));
      const rise = 0.05 + (((fightSeed >>> 10) + k * 37) % 100) / 100 * 0.1;
      f = { key: s.key, root, body: null, asked: "", len: lengthFor(s.ship.tons), lamps, bearing, rise,
        dist: SEEN[s.range], target: SEEN[s.range], flee: false, moving: false, alongside: false, state: "fighting",
        hideAt: 0, flashUntil: 0, phase: k * 1.7 };
      foes.set(s.key, f);
    }
    // Her hull, for her type and tonnage.
    const asked = `${s.ship.type}|${s.ship.tons}`;
    if (f.asked !== asked) {
      f.asked = asked;
      f.len = lengthFor(s.ship.tons);
      const foe = f;
      void models.make(modelOfType(s.ship.type, fightSeed + k), f.len, `foeBody-${s.key}`).then((b) => {
        if (foe.asked !== asked || foes.get(foe.key) !== foe) { b.dispose(); return; }
        foe.body?.dispose();
        foe.body = b;
        b.root.parent = foe.root;
        b.root.position.y = -b.size.y / 2;
        for (const m of b.meshes) { addOutside(m); lit.push(m); }
        fill.setEnabled(true);
        const w = b.size.x, ht = b.size.y, l = b.size.z;
        foe.lamps.port.position.set(-w * 0.5, 0, 0);
        foe.lamps.stbd.position.set(w * 0.5, 0, 0);
        foe.lamps.strobe.position.set(0, ht * 0.55, -l * 0.2);
        foe.lamps.plume.position.set(0, 0, -l * 0.55);
        foe.lamps.flash.position.set(0, ht * 0.5, l * 0.1);
      }).catch((err) => console.warn("[pirate] hull", err));
    }
    return f;
  };
  const clear = () => {
    for (const f of foes.values()) { f.body?.dispose(); f.root.dispose(); }
    foes.clear();
    lit.length = 0;
    fill.setEnabled(false);
    queue = [];
  };

  /**
   * Where a ship of theirs is now, in the scene: on her bearing off our bow. Not turned as the ship turns on her
   * trip (as the traffic is): in a fight the pilot keeps the enemy ahead, and turned with a trip's heading she sat
   * astern, out of sight.
   */
  const placeOf = (f: Foe) =>
    new B.Vector3(Math.sin(f.bearing) * Math.cos(f.rise), Math.sin(f.rise), Math.cos(f.bearing) * Math.cos(f.rise)).scale(f.dist);
  /** Somewhere on her hull, for a hit to burst. */
  const onHull = (f: Foe) => placeOf(f).add(new B.Vector3((Math.random() - 0.5) * f.len * 0.5, (Math.random() - 0.5) * f.len * 0.15, (Math.random() - 0.5) * f.len * 0.5));
  /** Somewhere on our own hull ahead of the bridge, in sight through the windows, for a hit on us to burst. */
  const onUs = () => new B.Vector3((Math.random() - 0.5) * 40, -1 + Math.random() * 7, 30 + Math.random() * 20);
  /** One of our turrets, above and behind the bridge, port or starboard. */
  const ourGun = () => new B.Vector3(Math.random() < 0.5 ? -6 : 6, 9, -10);
  /** A beam's width at its far end: about a pixel and a half wide however far it reaches. */
  const beamWidth = (far: number) => 0.4 + far * 0.0016;

  /** What a line of the log shows outside, if anything; played `delay` ms from now. Whether it showed anything. */
  const play = (l: LogLine, delay: number): boolean => {
    const f = foes.get(l.foe ?? "e0") ?? [...foes.values()][0];
    if (!f || !l.fx) return false;
    const at = performance.now() + delay, later = (ms: number, run: () => void) => queue.push({ at: at + ms, run });
    const text = l.text;
    const gun = /\b(hits|misses)\b/.test(text) && !/missile|torpedo|warhead|tractor/i.test(text);
    const struck = (l.fx === "hit") && !/tractor/i.test(text);
    const dmg = Number(/(\d+) damage/.exec(text)?.[1] ?? 0), size = 0.25 + Math.min(1, dmg / 20) * 0.35;
    if (l.side === "player" && (l.fx === "hit" || l.fx === "miss") && (gun || struck)) {
      // Our fire at her: a beam out (wide of her for a miss), and a burst on her hull for a hit.
      const to = struck ? onHull(f) : placeOf(f).add(new B.Vector3(f.len * (Math.random() < 0.5 ? -1.5 : 1.5), f.len * 0.4, 0)).scale(1.3);
      if (gun) later(0, () => blasts.beam(ourGun(), to, OUR_BEAM, beamWidth(to.length())));
      if (struck) later(gun ? 120 : 0, () => blasts.blast(onHull(f), f.len * size));
      return true;
    }
    if (l.side === "pirate" && (l.fx === "hit" || l.fx === "miss") && (gun || struck)) {
      // Her fire at us: her turret flashes, a beam comes in (past us for a miss), and a hit bursts on our hull.
      later(0, () => { f.flashUntil = performance.now() + 500; });
      const to = struck ? onUs() : new B.Vector3((Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 60), 10 + Math.random() * 30, -40);
      if (gun) later(0, () => blasts.beam(placeOf(f), to, THEIR_BEAM, beamWidth(placeOf(f).length())));
      if (struck) later(gun ? 120 : 0, () => { blasts.blast(to, 6 + 10 * size); hitUs(null, 1); });
      return true;
    }
    if (l.fx === "crit" && /^Critical hit!|already wrecked/.test(text)) {
      // A critical hit: on us, a burst nearer the bridge and the console for it showers sparks; on her, a second burst.
      if (l.side === "player") {
        const loc = LOCATIONS.find((k) => text.toLowerCase().includes(LOCATION_NAME[k].toLowerCase())) ?? null;
        later(0, () => { blasts.blast(onUs(), 10); hitUs(loc, 2); });
      } else later(0, () => blasts.blast(onHull(f), f.len * 0.5));
      return true;
    }
    if (l.fx === "pd" && /break up|shoot down|flings/.test(text)) {
      // Point defence: missiles bursting between the ships, nearer whoever they were coming at.
      const target = l.side === "player" ? 0.25 : 0.75;
      for (let k = 0; k < 3; k++) later(k * 90, () => blasts.blast(placeOf(f).scale(target + (Math.random() - 0.5) * 0.1).add(new B.Vector3((Math.random() - 0.5) * 60, (Math.random() - 0.5) * 30, 0)), 8));
      return true;
    }
    if (l.fx === "end" && l.side === "player" && /hull is gone|blows apart|breaks up/.test(text)) {
      // Our own ship a wreck: the worst of it inside.
      later(0, () => { blasts.blast(onUs(), 25, true); hitUs(null, 3); });
      return true;
    }
    return false;
  };

  scene.onBeforeRenderObservable.add(() => {
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    if (queue.length) {
      const due = queue.filter((q) => q.at <= now);
      queue = queue.filter((q) => q.at > now);
      for (const q of due) q.run();
    }
    for (const f of foes.values()) {
      if (f.state === "gone" || (f.state === "destroyed" && now >= f.hideAt)) { f.root.setEnabled(false); continue; }
      f.root.setEnabled(true);
      // Eased in log distance: a band change plays out over a few seconds, however few frames are drawn.
      f.dist *= Math.pow(f.target / f.dist, 1 - Math.exp(-dt * 1.2));
      const at = placeOf(f);
      f.root.position.copyFrom(at);
      // Nose towards us closing in, across our bow holding the range, away running; alongside, parallel to us; a
      // disabled ship drifts, turning slowly.
      const toUs = Math.atan2(-at.x, -at.z), across = f.bearing < 0 ? -1 : 1;
      f.root.rotation.y = f.alongside ? 0
        : f.state === "disabled" ? toUs + 1.2 + now / 40_000
        : f.flee ? toUs + Math.PI : f.moving ? toUs + 0.35 * across : toUs + 1.1 * across;
      const live = f.state === "fighting";
      // Her lamps at least a pixel or two across however far off she is, so she can be found by them.
      const lamp = Math.max(f.len * 0.035, f.dist * 0.0022);
      f.lamps.port.scaling.setAll(lamp); f.lamps.stbd.scaling.setAll(lamp); f.lamps.strobe.scaling.setAll(lamp * 1.2);
      f.lamps.plume.scaling.set(lamp * 2.5, lamp * 1.6, lamp * 4);
      f.lamps.port.setEnabled(live); f.lamps.stbd.setEnabled(live);
      f.lamps.strobe.setEnabled(live && Math.floor((now / 1000 + f.phase) * 1.1) % 2 === 0);
      f.lamps.plume.setEnabled(live && !f.alongside && (f.moving || f.flee));
      f.lamps.flash.scaling.setAll(Math.max(f.len * 0.12, f.dist * 0.004));
      f.lamps.flash.setEnabled(now < f.flashUntil && Math.floor(now / 45) % 2 === 0);
    }
  });

  return {
    set(fight) {
      if (!fight) { if (foes.size) clear(); fightSeed = -1; return; }
      const fresh = fight.seed !== fightSeed;
      if (fresh) { clear(); fightSeed = fight.seed; seenLog = fight.log.length; }
      const seen = shipsOf(fight);
      const keys = [...new Set(seen.map((s) => s.key))].sort();
      const blownUp: Foe[] = [];
      for (const s of seen) {
        const f = foeFor(s, keys.indexOf(s.key));
        // Destroyed since last time: she blows apart once the hits that did it have played (below). Seen first
        // already destroyed (the bridge opened on a fight over): simply gone.
        if (s.state === "destroyed" && f.state !== "destroyed") {
          if (fresh) f.hideAt = 0;
          else { f.hideAt = Infinity; blownUp.push(f); }
        }
        f.state = s.state;
        f.alongside = s.docked;
        f.target = s.docked ? ALONGSIDE : SEEN[s.range];
        if (fresh) f.dist = f.target;
        f.flee = s.fleeing;
        f.moving = s.moving;
      }
      // What has happened since last time, a line at a time.
      const lines = fight.log.slice(seenLog);
      seenLog = fight.log.length;
      let beat = 0;
      for (const l of lines) if (play(l, beat * BEAT)) beat++;
      // A ship of theirs destroyed: she blows apart, and is gone once the fireball hides her.
      const end = performance.now() + beat * BEAT;
      for (const f of blownUp) queue.push({ at: end, run: () => { blasts.blast(placeOf(f), f.len * 1.6, true); f.hideAt = performance.now() + 180; } });
    },
    setAngle() { /* their bearings are off our bow (placeOf) */ },
    onHitUs(cb) { hitUs = cb; },
  };
}
