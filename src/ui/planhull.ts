import * as B from "@babylonjs/core";
import { parse } from "@shipdesign/io/save";
import { readPlan } from "@shipdesign/floorplan/plan";
import { drawPanels, PANEL_PIXELS } from "@shipdesign/floorplan/panels";
import type { ShipMesh, ShipPart } from "@shipdesign/floorplan/shipmesh";
import type { HullDone, HullJob } from "./planhull.worker";
import { DESIGNS } from "../shared/ship";
import { kindAt, type ContactKind } from "../shared/kinds";

/**
 * Hulls made from floor plans (the user's, 22 December 2026): the exterior the Ship Designer's 3D button shows, with
 * the style, wings and colours chosen there, made here from the design itself, so a ship drawn in the designer looks in
 * the game as she does there, with no model to build. planned() says which designs wear one; the rest keep the
 * models made for them (shipmodels.ts).
 */

/** What a design's floor plan says of her outside: nothing laid out, laid out, or laid out
 * with a style chosen (left at "From the design" she keeps the game's own model, whatever her colours). */
type Laid = "none" | "laid" | "chosen";
const read = new Map<string, Laid>();
function laidOut(text: string): Laid {
  let l = read.get(text);
  if (l === undefined) {
    const plan = readPlan(parse(text)?.floorPlan);
    l = !plan || !plan.decks.some((d) => Object.keys(d.cells).length > 0) ? "none" : plan.exterior?.style ? "chosen" : "laid";
    read.set(text, l);
  }
  return l;
}

/**
 * The design whose floor plan a ship of this type wears, or null for a model. One with a style chosen in the designer
 * always does. So does a design with no model of her own, and one the game doesn't know, whose name may only
 * happen to hold another's ("Gremlin Strike Boat (Winged)"). `text`: her design where it is to hand, else the known one.
 */
export function planned(type: string, hasModel: boolean, text?: string): string | null {
  const known = DESIGNS.find((d) => d.name === type), design = text ?? known?.text;
  if (!design) return null;
  const laid = laidOut(design);
  return laid === "chosen" || (laid === "laid" && (!hasModel || !known)) ? design : null;
}

/** As planned(), for traffic known only by its kind: the design she flies, if a style has been chosen for it. */
export function plannedKind(kind: ContactKind, tons: number): string | null {
  if (kind === "Unknown") return null;
  const want = kindAt(kind, tons).design.toLowerCase(), design = DESIGNS.find((d) => d.name.toLowerCase().includes(want))?.text;
  return design && laidOut(design) === "chosen" ? design : null;
}

let worker: Worker | null = null, jobs = 0;
const waiting = new Map<number, { done: (m: ShipMesh) => void; fail: (e: Error) => void }>();
/** Each hull worked out once for the page, whichever scenes show it. */
const meshes = new Map<string, Promise<ShipMesh>>();

function start(): Worker {
  const w = new Worker(new URL("./planhull.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (e: MessageEvent<HullDone>) => {
    const { id, mesh, error } = e.data, job = waiting.get(id);
    waiting.delete(id);
    if (mesh) job?.done(mesh); else job?.fail(new Error(error));
  };
  w.onerror = (e) => {
    for (const j of waiting.values()) j.fail(new Error(e.message || "the hull worker stopped"));
    waiting.clear();
    w.terminate();
    worker = null;
  };
  return w;
}

function meshFor(text: string): Promise<ShipMesh> {
  let p = meshes.get(text);
  if (!p) {
    p = new Promise<ShipMesh>((done, fail) => {
      const id = ++jobs;
      waiting.set(id, { done, fail });
      (worker ??= start()).postMessage({ id, text } satisfies HullJob);
    });
    meshes.set(text, p);
  }
  return p;
}

interface Paints { plates: B.PBRMaterial; fittings: B.PBRMaterial; lights: B.PBRMaterial }
const paints = new WeakMap<B.Scene, Paints>();
/** The scene's three materials, shared by every such hull: each corner carries its own colour. */
function paintsOf(scene: B.Scene): Paints {
  let p = paints.get(scene);
  if (p) return p;
  const make = (name: string) => {
    const m = new B.PBRMaterial(name, scene);
    m.metallic = 0;
    m.roughness = 0.7;
    return m;
  };
  const seams = new B.DynamicTexture("planHullPanels", PANEL_PIXELS, scene, true);
  drawPanels(seams.getContext() as unknown as CanvasRenderingContext2D);
  seams.update();
  seams.wrapU = seams.wrapV = B.Texture.WRAP_ADDRESSMODE;
  seams.anisotropicFilteringLevel = 8;
  p = { plates: make("planHullPlates"), fittings: make("planHullFittings"), lights: make("planHullLights") };
  p.plates.albedoTexture = seams;
  p.lights.unlit = true;
  paints.set(scene, p);
  return p;
}

/** Hulls from floor plans in one scene, copied for every ship that wears one (geometry and materials shared). */
export class PlanHulls {
  private made = new Map<string, Promise<B.Mesh[]>>();
  constructor(private scene: B.Scene) {}

  private async build(text: string): Promise<B.Mesh[]> {
    const mesh = await meshFor(text), paint = paintsOf(this.scene);
    return (["plates", "fittings", "lights"] as const).flatMap((k) => {
      const part: ShipPart | undefined = mesh[k];
      if (!part) return [];
      const m = new B.Mesh(`planHull-${k}`, this.scene), v = new B.VertexData();
      v.positions = part.positions;
      v.normals = part.normals;
      v.colors = part.colours;
      v.uvs = part.uvs;
      // Babylon takes a face's front from the other way round.
      v.indices = part.indices.map((_, i, all) => all[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]!);
      v.applyToMesh(m);
      m.material = paint[k];
      m.setEnabled(false);
      return [m];
    });
  }

  /** Her hull, full size (m), its nose along +Z, under a node of its own; rejects if it can't be made. */
  async make(text: string, name: string): Promise<B.TransformNode> {
    let p = this.made.get(text);
    if (!p) { p = this.build(text); this.made.set(text, p); }
    const parts = await p, root = new B.TransformNode(`${name}-hull`, this.scene);
    for (const m of parts) m.clone(`${m.name}-${name}`, root).setEnabled(true);
    return root;
  }
}
