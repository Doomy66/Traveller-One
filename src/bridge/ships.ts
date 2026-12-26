import * as B from "@babylonjs/core";
import { fillLight, glowMat } from "../ui/make";
import { merging } from "./merge";
import { ShipModels, hullOf, lengthFor, modelFor, type ShipBody } from "../ui/shipmodels";
import { plannedKind } from "../ui/planhull";
import type { ContactKind } from "../shared/traffic";
import { stepped, times31 } from "../shared/seeded";
import { outsideMs } from "./heldclock";

/**
 * Other ships outside the windows: the traffic within short range of the ship
 * (shared/traffic.ts), each a hull for its kind and size (shipmodels.ts) a kilometre or few away with its
 * navigation lights (red to port, green to starboard), a white strobe and,
 * under way, the glow of its drive. They drift slowly across the view; one
 * with its drive lit moves on faster.
 *
 * Built once, eight of them; set() says how many show and which are thrusting.
 *
 * The ship we have come alongside (a chase's target: a lost ship, a mission's target, anyone we've closed on) is kept
 * off the bow instead (`ahead`), as a fight's ships are (pirate.ts): the pilot points the ship at her, so she is in
 * the windows, not on a bearing of her own that might be astern (the user's, 6 December 2026).
 */
export interface Ships {
  /**
   * Show these ships (at most eight): for each, whether its drive is lit, and what she is (her hull and size). One
   * with `ahead` (only the first) is kept off the bow that far off (metres), beam on.
   */
  set(ships: readonly { thrusting: boolean; kind?: ContactKind; tons?: number; id?: string; design?: string; ahead?: number }[]): void;
  /** Turn them all round the ship as it turns (radians, as the world and highport turn), so they keep their place in space. */
  setAngle(radians: number): void;
}

/** The ship kept ahead (Ships.set's `ahead`): her bearing off the bow and her rise above it (radians). */
const AHEAD_BEARING = 0.1, AHEAD_RISE = 0.05;

export function buildShips(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void): Ships {
  const MAX = 8;
  const models = ShipModels.of(scene);
  const glow = (name: string, c: B.Color3) => glowMat(scene, name, c);
  const red = glow("trafficRed", new B.Color3(1, 0.15, 0.1)), green = glow("trafficGreen", new B.Color3(0.15, 1, 0.3));
  const white = glow("trafficWhite", new B.Color3(1, 1, 1)), drive = glow("trafficDrive", new B.Color3(0.5, 0.75, 1));

  // Every ship's lamps of one colour are copies of one small sphere (instances), so however many
  // ships show, their port lamps are a single draw call, and likewise the starboard lamps, the
  // strobes and the drive glows. The spheres themselves are not shown.
  const lampOf = (name: string, mat: B.Material) => {
    const s = B.MeshBuilder.CreateSphere(name, { diameter: 1, segments: 4 }, scene);
    s.material = mat;
    s.isPickable = false;
    s.isVisible = false;
    addOutside(s);
    return s;
  };
  const portLamp = lampOf("trafficPortLamp", red), stbdLamp = lampOf("trafficStbdLamp", green);
  const strobeLamp = lampOf("trafficStrobeLamp", white), driveLamp = lampOf("trafficDriveLamp", drive);

  // A seeded scatter: where each ship sits, which way it heads, how big it is.
  const r = stepped(1105);
  const ships = Array.from({ length: MAX }, (_, i) => {
    const root = new B.TransformNode(`trafficShip${i}`, scene);
    root.setEnabled(false);
    const lamp = (name: string, of: B.Mesh, x: number, y: number, z: number, d: number) => {
      // (Developing, unmerged: a sphere of its own, as each lamp used to be.)
      const s: B.AbstractMesh = merging.off ? of.clone(name) : of.createInstance(name);
      s.isVisible = true;
      s.position.set(x, y, z);
      s.scaling.setAll(d);
      return s;
    };
    // The lamps, placed once the hull is known (fit()).
    const port = lamp(`trafficPort${i}`, portLamp, 0, 0, 0, 1);
    const stbd = lamp(`trafficStbd${i}`, stbdLamp, 0, 0, 0, 1);
    const strobe = lamp(`trafficStrobe${i}`, strobeLamp, 0, 0, 0, 1);
    const plume = lamp(`trafficDrive${i}`, driveLamp, 0, 0, 0, 1);
    for (const m of [port, stbd, strobe, plume]) { m.parent = root; m.isPickable = false; addOutside(m); }
    // Ahead and to the sides, about eye level, half a kilometre to two away (near enough to make out the hull).
    const a = (r() - 0.5) * Math.PI * 1.4, d = 400 + r() * 1600;
    root.position.set(Math.sin(a) * d, 20 + (r() - 0.4) * 200, Math.cos(a) * d);
    root.rotation.y = r() * Math.PI * 2;
    return { root, port, stbd, strobe, plume, base: root.position.clone(), heading: root.rotation.y, phase: r() * 10, thrusting: false,
      body: null as ShipBody | null, wears: "", asked: "", ahead: 0, dist: 0, on: false, id: "" };
  });

  /** A slot's hull for the ship in it: the model for her kind, as long as her tonnage makes her, the lamps set round it. */
  const dress = (i: number, kind: ContactKind | undefined, tons: number, id: string, design?: string) => {
    const s = ships[i]!, key = `${kind ?? "?"}|${Math.round(tons)}|${id}|${design ?? ""}`;
    if (s.asked === key) return;
    s.asked = key;
    const h = times31(id);
    const len = lengthFor(tons), own = design ? hullOf(design) : null, model = own?.model ?? modelFor(kind ?? null, h, tons);
    const plan = own ? own.plan : kind ? plannedKind(kind, tons) : null;
    void models.make(model, len, `trafficBody${i}`, plan).then((b) => {
      if (s.asked !== key) { b.dispose(); return; }
      s.body?.dispose();
      s.body = b;
      b.root.parent = s.root;
      // Centred on the ship's place: half its height down.
      b.root.position.y = -b.size.y / 2;
      for (const m of b.meshes) addOutside(m);
      const w = b.size.x, ht = b.size.y, l = b.size.z;
      s.port.position.set(-w * 0.5, 0, 0); s.port.scaling.setAll(Math.max(0.6, l * 0.025));
      s.stbd.position.set(w * 0.5, 0, 0); s.stbd.scaling.setAll(Math.max(0.6, l * 0.025));
      s.strobe.position.set(0, ht * 0.55, -l * 0.2); s.strobe.scaling.setAll(Math.max(0.6, l * 0.03));
      s.plume.position.set(0, 0, -l * 0.55); s.plume.scaling.setAll(Math.max(2, Math.min(w, ht) * 0.6));
    }).catch((err: unknown) => { if (s.asked === key) s.asked = ""; console.warn("[bridge] a ship's model", err); });
  };

  // A little light on the ship kept ahead from our side, as on a fight's ships (pirate.ts), so with the sun behind her
  // she isn't a black shape on black: hers alone, nothing else outside.
  const fill = fillLight(scene, "aheadFill");
  let filled: ShipBody | null = null;

  let shown = false, angle = 0, lastMs = outsideMs();
  const start = lastMs;
  scene.onBeforeRenderObservable.add(() => {
    const nowMs = outsideMs(), dt = Math.min(0.25, (nowMs - lastMs) / 1000);
    lastMs = nowMs;
    const lead = ships[0]!, lit = lead.on && lead.ahead > 0 ? lead.body : null;
    if (lit !== filled) { filled = lit; fill.includedOnlyMeshes = lit ? [...lit.meshes] : []; fill.setEnabled(!!lit); }
    if (!shown) return;
    const t = (nowMs - start) / 1000;
    for (const s of ships) {
      if (!s.on) continue;
      if (s.ahead > 0) {
        // Off the bow, a little to starboard and above the consoles, closing (or opening) smoothly to her range.
        s.dist = s.dist > 0 ? s.dist * Math.pow(s.ahead / s.dist, 1 - Math.exp(-dt * 1.2)) : s.ahead;
        s.root.position.set(Math.sin(AHEAD_BEARING) * Math.cos(AHEAD_RISE) * s.dist, Math.sin(AHEAD_RISE) * s.dist,
          Math.cos(AHEAD_BEARING) * Math.cos(AHEAD_RISE) * s.dist);
        s.root.rotation.y = AHEAD_BEARING + Math.PI / 2 + 0.35;
        s.strobe.setEnabled(Math.floor((t + s.phase) * 1.1) % 2 === 0);
        continue;
      }
      // Drift along the heading, faster with the drive lit; wrap round after a while so they stay in view.
      const speed = s.thrusting ? 12 : 1.6, run = ((t + s.phase * 30) * speed) % 1500 - 750;
      // Where it is in space, then turned round the ship by however far the ship has turned.
      const x = s.base.x + Math.sin(s.heading) * run, z = s.base.z + Math.cos(s.heading) * run;
      const c = Math.cos(angle), sn = Math.sin(angle);
      s.root.position.set(x * c + z * sn, s.base.y, -x * sn + z * c);
      s.root.rotation.y = s.heading + angle;
      s.strobe.setEnabled(Math.floor((t + s.phase) * 1.1) % 2 === 0);
    }
  });

  return {
    set(list) {
      const want = list.slice(0, MAX).map((it, i) => ({ ...it, id: it.id ?? String(i) })), lead = want[0]?.ahead ? want[0] : undefined;
      // Each keeps the place she was first shown in, so one leaving doesn't move the rest about the sky; one kept ahead has the first.
      const place = new Map<string, number>(), free = new Set(ships.keys());
      const put = (id: string, i: number) => { place.set(id, i); free.delete(i); };
      if (lead) put(lead.id, 0);
      for (const it of want) { const i = ships.findIndex((s) => s.on && s.id === it.id); if (!place.has(it.id) && free.has(i)) put(it.id, i); }
      for (const it of want) if (!place.has(it.id)) { const [i] = free; if (i !== undefined) put(it.id, i); }
      for (const i of free) { const s = ships[i]!; s.on = false; s.id = ""; s.dist = 0; s.root.setEnabled(false); }
      for (const it of want) {
        const i = place.get(it.id);
        if (i === undefined) continue;
        const s = ships[i]!;
        s.on = true; s.id = it.id; s.root.setEnabled(true);
        s.thrusting = it.thrusting; s.plume.setEnabled(s.thrusting);
        // Kept ahead: first shown where she is, then easing as the range changes (not snapping round from astern).
        const ahead = it === lead ? it.ahead! : 0;
        if (!ahead) s.dist = 0;
        s.ahead = ahead;
        dress(i, it.kind, it.tons ?? 200, it.id, it.design);
      }
      shown = want.length > 0;
    },
    setAngle(radians) { angle = radians; },
  };
}
