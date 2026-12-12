import * as B from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import type { ContactKind } from "../shared/traffic";

/**
 * Other ships' hulls (public/assets/ships). The Traveller classes are our own, built in Blender from each class's
 * published art and deck plans (scripts/ships/blender), one for every kind of traffic. Two have no published
 * exterior and are designed in the fleet's style: the CargoHauler and the Yacht. The WaspHeavyFighter is the user's
 * own design, laid out from its floor plan; the Rockhound and Lodestar are the user's too, designed from what they
 * carry (their floor plans are the long default). The RoamPod (a small yacht) and FOO3 (a rare ship running dark)
 * are the user's as well, and the Swan (an 800-ton merchant) and the Gremlin (a strike boat the law hires as a privateer,
 * law.ts LAW_TIERS, never in the traffic) are laid out from their floor plans. Fights still have three of Quaternius's Ultimate Spaceships (CC0, their
 * textures' detail brought down to the bridge's painted look, scripts/ships/convert.mjs) for what has no model of
 * its own: Executioner for the Gazelle, Spitfire for the other fighters and Striker for corsairs. Each model loads
 * once and is copied for every ship that wears it (the geometry and material shared).
 */
const DIR = "assets/ships/";
export const MODELS = [
  "Scout", "FreeTrader", "FarTrader", "SubsidisedMerchant", "PassengerLiner", "CargoHauler", "Shuttle", "PoliceCutter", "Pinnace",
  "XBoat", "LabShip", "MiningShip", "Rockhound", "Lodestar", "Yacht", "RoamPod", "FOO3", "Swan", "Gremlin", "SafariShip", "SystemDefenceBoat", "PatrolCorvette", "FuelTanker", "WaspHeavyFighter",
  "Executioner", "Spitfire", "Striker",
] as const;
export type Model = (typeof MODELS)[number];

/** Which hulls stand in for each kind of ship (one picked by the ship's own seed). */
const BY_KIND: Record<ContactKind, readonly Model[]> = {
  "Free Trader": ["FreeTrader"], "Far Trader": ["FarTrader"],
  "Subsidised Merchant": ["SubsidisedMerchant"], "Cargo Hauler": ["CargoHauler"], "Passenger Liner": ["PassengerLiner"], "Fuel Tanker": ["FuelTanker"],
  "Scout": ["Scout"], "X-boat": ["XBoat"],
  "Lab Ship": ["LabShip"], "Mining Ship": ["MiningShip"],
  "Yacht": ["Yacht"], "Safari Ship": ["SafariShip"],
  "Police Cutter": ["PoliceCutter"], "System Defence Boat": ["SystemDefenceBoat"], "Patrol Corvette": ["PatrolCorvette"],
  "Shuttle": ["Shuttle", "Pinnace"], "Swan": ["Swan"], "Unknown": ["Striker", "Spitfire"],
};

/** The hull for a ship of this kind (any, for a parked ship whose kind isn't known). Miners by their size: the
 * Seeker, the Rockhound Prospector at 200 tons, the Lodestar at 1,000. */
export function modelFor(kind: ContactKind | null, seed: number, tons = 0): Model {
  if (kind === "Mining Ship") return tons >= 1_000 ? "Lodestar" : tons >= 200 ? "Rockhound" : "MiningShip";
  if (kind === "Yacht" && tons > 0 && tons < 100) return "RoamPod";
  if (kind === "Unknown" && tons === 300) return "FOO3";  // the only 300-ton ship running dark (combat/targets.ts)
  const list = kind ? BY_KIND[kind] : (["FreeTrader", "FarTrader", "SubsidisedMerchant", "Scout", "Shuttle", "Pinnace", "Yacht", "SafariShip", "MiningShip"] as const);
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
