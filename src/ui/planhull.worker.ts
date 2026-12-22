/**
 * Works out a ship's hull from her floor plan off the main thread: the Ship Designer's own exterior (its
 * floorplan/shipmesh.ts, the hull its 3D button shows), as bare numbers. Up to a second or so for a big ship.
 */
import { parse } from "@shipdesign/io/save";
import { manifest } from "@shipdesign/floorplan/manifest";
import { readPlan } from "@shipdesign/floorplan/plan";
import { shipMesh, type ShipMesh } from "@shipdesign/floorplan/shipmesh";

/** A design (a .ship file's text) to make a hull for; back comes the hull, or why there is none. */
export interface HullJob { id: number; text: string }
export interface HullDone { id: number; mesh?: ShipMesh; error?: string }

self.onmessage = (e: MessageEvent<HullJob>) => {
  const { id, text } = e.data;
  try {
    const design = parse(text), plan = design && readPlan(design.floorPlan);
    const mesh = design && plan ? shipMesh(plan, manifest(design)) : undefined;
    if (!mesh) throw new Error("nothing is laid out on her floor plan");
    const parts = [mesh.plates, mesh.fittings, mesh.lights].flatMap((p) => (p ? [p.positions, p.normals, p.colours, p.uvs, p.indices] : []));
    postMessage({ id, mesh } satisfies HullDone, { transfer: parts.map((a) => a.buffer as ArrayBuffer) });
  } catch (err) {
    postMessage({ id, error: err instanceof Error ? err.message : String(err) } satisfies HullDone);
  }
};
