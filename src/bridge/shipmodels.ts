import * as B from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import type { ContactKind } from "../shared/traffic";

/**
 * Other ships' hulls: Quaternius's Ultimate Spaceships (CC0, public/assets/ships), their textures' detail brought
 * down to the bridge's painted look (scripts/ships/convert.mjs). There are no free Traveller ships; each kind of
 * ship in the traffic is shown as whichever of these reads most like it. Each model loads once and is copied for
 * every ship that wears it (the geometry and material shared).
 */
const DIR = "assets/ships/";
export const MODELS = ["Bob", "Challenger", "Dispatcher", "Executioner", "Imperial", "Insurgent", "Omen", "Pancake", "Spitfire", "Striker", "Zenith"] as const;
export type Model = (typeof MODELS)[number];

/** Which hulls stand in for each kind of ship (one picked by the ship's own seed). */
const BY_KIND: Record<ContactKind, readonly Model[]> = {
  "Free Trader": ["Insurgent"], "Far Trader": ["Insurgent"],
  "Subsidised Merchant": ["Imperial"], "Cargo Hauler": ["Imperial"], "Passenger Liner": ["Imperial"], "Fuel Tanker": ["Imperial"],
  "Scout": ["Omen"], "X-boat": ["Omen"],
  "Lab Ship": ["Zenith"], "Mining Ship": ["Challenger"],
  "Yacht": ["Pancake"], "Safari Ship": ["Pancake"],
  "Police Cutter": ["Dispatcher"], "System Defence Boat": ["Executioner"], "Patrol Corvette": ["Challenger"],
  "Shuttle": ["Bob"], "Unknown": ["Striker", "Spitfire"],
};

/** The hull for a ship of this kind (any, for a parked ship whose kind isn't known). */
export function modelFor(kind: ContactKind | null, seed: number): Model {
  const list = kind ? BY_KIND[kind] : (["Insurgent", "Imperial", "Omen", "Pancake", "Zenith", "Bob"] as const);
  return list[Math.abs(Math.floor(seed)) % list.length]!;
}

/** A ship's length (m) for its tonnage: roughly what the deck plans give (100 t about 30 m, 200 t about 38 m). */
export const lengthFor = (tons: number) => 6.5 * Math.cbrt(Math.max(10, tons));

export interface ShipBody {
  /** Parent it where the ship is: its nose along +Z, centred on the origin, its lowest point at y 0. */
  root: B.TransformNode;
  meshes: B.AbstractMesh[];
  /** Its size once scaled (m): width, height, length. */
  size: B.Vector3;
  dispose(): void;
}

export class ShipModels {
  private loads = new Map<Model, Promise<B.AssetContainer>>();
  constructor(private scene: B.Scene) {}

  /** The scene's one set: the traffic and the ships in a fight share each model's load. */
  private static shared = new WeakMap<B.Scene, ShipModels>();
  static of(scene: B.Scene): ShipModels {
    let m = ShipModels.shared.get(scene);
    if (!m) { m = new ShipModels(scene); ShipModels.shared.set(scene, m); }
    return m;
  }

  private load(m: Model): Promise<B.AssetContainer> {
    let p = this.loads.get(m);
    if (!p) { p = B.LoadAssetContainerAsync(`${DIR}Ship_${m}.glb`, this.scene); this.loads.set(m, p); }
    return p;
  }

  /** A ship of this hull, `len` metres long. */
  async make(model: Model, len: number, name: string): Promise<ShipBody> {
    const c = await this.load(model);
    const inst = c.instantiateModelsToScene((n) => `${n}-${name}`, false, { doNotInstantiate: true });
    const inner = inst.rootNodes[0] as B.TransformNode;
    const root = new B.TransformNode(name, this.scene);
    inner.parent = root;
    inner.computeWorldMatrix(true);
    let { min, max } = inner.getHierarchyBoundingVectors(true);
    const s = len / Math.max(1e-3, max.z - min.z);
    inner.scaling.scaleInPlace(s);
    inner.computeWorldMatrix(true);
    ({ min, max } = inner.getHierarchyBoundingVectors(true));
    inner.position.set(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2);
    const meshes = inner.getChildMeshes(false);
    for (const m of meshes) { m.isPickable = false; m.receiveShadows = true; }
    return { root, meshes, size: max.subtract(min), dispose: () => root.dispose(false, false) };
  }
}
