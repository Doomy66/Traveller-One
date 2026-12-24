import * as B from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import { KIND, kindAt, type ContactKind } from "../shared/kinds";
import { PlanHulls, planned } from "./planhull";

/**
 * Other ships' hulls (public/assets/ships). The Traveller classes are our own, built in Blender from each class's
 * published art and deck plans (scripts/ships/blender), one for every kind of traffic. Two have no published
 * exterior and are designed in the fleet's style: the CargoHauler and the Yacht. The WaspHeavyFighter is the user's
 * own design, laid out from its floor plan; the Rockhound and Lodestar are the user's too, designed from what they
 * carry (their floor plans are the long default). The RoamPod (a small yacht) and FOO3 (a rare ship running dark)
 * are the user's as well, and the Swan (an 800-ton merchant) and the Gremlin (a strike boat the law hires as a privateer,
 * law.ts LAW_TIERS, never in the traffic) are laid out from their floor plans. The ships that fight us are ours too: the
 * Corsair, the Gazelle, the Kia and Rampart fighters, and the law's heavier ships (the Broadsword, the Destroyer
 * Escort, the Kinunir, the Musuna and the Shibash, the last three designed in the fleet's style, having no published
 * exterior). Two of Quaternius's Ultimate Spaceships (CC0, their textures' detail brought down to the bridge's painted
 * look, scripts/ships/convert.mjs) are left, for a design with no model of its own: Striker and Spitfire. A ship
 * running dark wears her real ship (traffic.ts shipBehind). Each model
 * loads once and is copied for every ship that wears it (the geometry and material shared).
 *
 * A design with a style chosen in the Ship Designer, or with no model here, wears a hull made from her floor plan
 * instead (planhull.ts).
 */
const DIR = "assets/ships/";
export const MODELS = [
  "Scout", "FreeTrader", "FarTrader", "SubsidisedMerchant", "PassengerLiner", "CargoHauler", "Shuttle", "PoliceCutter", "Pinnace",
  "XBoat", "LabShip", "MiningShip", "Rockhound", "Lodestar", "Yacht", "RoamPod", "FOO3", "Swan", "Gremlin", "SafariShip", "SystemDefenceBoat", "PatrolCorvette", "FuelTanker", "WaspHeavyFighter",
  "Corsair", "Gazelle", "Kia", "Rampart", "Broadsword", "DestroyerEscort", "Kinunir", "Musuna", "Shibash",
  "Spitfire", "Striker",
] as const;
export type Model = (typeof MODELS)[number];

const isModel = (m: string): m is Model => (MODELS as readonly string[]).includes(m);

/** The hull for a ship of this kind (any, for one whose kind isn't known): the kind's, by her size (kinds.ts). */
export function modelFor(kind: ContactKind | null, seed: number, tons = 0): Model {
  if (kind === "Unknown" && tons === 300) return "FOO3";  // the only 300-ton ship running dark (combat/targets.ts)
  const sized = kind ? kindAt(kind, tons).model : undefined;
  if (sized && isModel(sized)) return sized;
  const list = kind ? KIND[kind].models.filter(isModel) : (["FreeTrader", "FarTrader", "SubsidisedMerchant", "Scout", "Shuttle", "Pinnace", "Yacht", "SafariShip", "MiningShip"] as const);
  return list[Math.abs(Math.floor(seed)) % list.length]!;
}

/**
 * The hull for a design by its name, if one has a model of her own (a fight's ship, or ours in Admin's Accounts):
 * null for a design with none.
 */
export function modelOfDesign(type: string): Model | null {
  const t = type.toLowerCase();
  if (t.includes("wasp")) return "WaspHeavyFighter";
  if (t.includes("gremlin")) return "Gremlin";
  if (t.includes("swan")) return "Swan";
  if (t.includes("kia heavy")) return "Kia";
  if (t.includes("rampart")) return "Rampart";
  if (t.includes("fighter") && !t.includes("carrier")) return "Rampart"; // not the Tern-class Fighter Carrier, 5,000 tons
  if (t.includes("corsair")) return "Corsair";
  if (t.includes("broadsword") || t.includes("mercenary cruiser")) return "Broadsword";
  if (t.includes("destroyer escort")) return "DestroyerEscort";
  if (t.includes("kinunir")) return "Kinunir";
  if (t.includes("musuna")) return "Musuna";
  if (t.includes("shibash")) return "Shibash";
  if (t.includes("x-boat") || t.includes("express boat")) return "XBoat";
  if (t.includes("farstrider")) return null; // 400 tons, and no Scout/Courier: her floor plan makes her hull (planhull.ts)
  if (t.includes("mithgiladan")) return null; // 200 tons with slanted sides, and no Free Trader: her floor plan makes her hull too
  if (t.includes("scout") || t.includes("courier")) return "Scout";
  if (t.includes("safari")) return "SafariShip";
  if (t.includes("yacht")) return "Yacht";
  if (t.includes("gazelle")) return "Gazelle";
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
  if (t.includes("hauler") || t.includes("freighter") || t.includes("cargo carrier")) return "CargoHauler";
  if (t.includes("tanker") || t.includes("skimmer")) return "FuelTanker";
  if (/subsidised|merchant/.test(t)) return "SubsidisedMerchant";
  if (t.includes("far trader")) return "FarTrader";
  if (t.includes("trader")) return "FreeTrader";
  return null;
}

/** What a ship of this design wears: her own model, if she has one, and the design whose floor plan makes her hull instead (planhull.ts), or neither. `text`: her design where it is to hand. */
export function hullOf(type: string, text?: string): { model: Model | null; plan: string | null } {
  const model = modelOfDesign(type);
  return { model, plan: planned(type, !!model, text) };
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
  private plans: PlanHulls;
  constructor(private scene: B.Scene) { this.plans = new PlanHulls(scene); }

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

  /**
   * A ship of this hull, `len` metres long; or, given a design (planhull.ts planned), the hull her floor plan makes, as
   * big as it is drawn. The model is her fallback if that can't be made; with none (null) it rejects.
   */
  async make(model: Model | null, len: number, name: string, plan: string | null = null): Promise<ShipBody> {
    if (plan) {
      try { return this.body(await this.plans.make(plan, name), null, name); } catch (err) { console.warn("[ships] hull from her floor plan", err); }
    }
    if (!model) throw new Error("no hull for her");
    const c = await this.load(model);
    const inst = c.instantiateModelsToScene((n) => `${n}-${name}`, false, { doNotInstantiate: true });
    return this.body(inst.rootNodes[0] as B.TransformNode, len, name);
  }

  /** The hull under a node of its own, scaled to `len` metres (null: as it is) and set down on it. */
  private body(inner: B.TransformNode, len: number | null, name: string): ShipBody {
    const root = new B.TransformNode(name, this.scene);
    inner.parent = root;
    inner.computeWorldMatrix(true);
    let { min, max } = inner.getHierarchyBoundingVectors(true);
    const s = len === null ? 1 : len / Math.max(1e-3, max.z - min.z);
    inner.scaling.scaleInPlace(s);
    inner.computeWorldMatrix(true);
    ({ min, max } = inner.getHierarchyBoundingVectors(true));
    inner.position.set(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2);
    const meshes = inner.getChildMeshes(false);
    for (const m of meshes) { m.isPickable = false; m.receiveShadows = true; }
    return { root, meshes, size: max.subtract(min), dispose: () => root.dispose(false, false) };
  }
}
