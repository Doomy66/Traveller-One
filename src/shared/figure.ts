import * as B from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import type { Look } from "./looks";

/**
 * Crew figures from Quaternius's Universal Base Characters and Universal
 * Animation Library (both CC0, public/assets/crew): one of the two bodies,
 * seated (the library's seated animations), in a uniform painted over the
 * body's texture, with hair. Used by the bridge (crew in their chairs) and
 * the terminal (portraits). The packs load once per scene and are shared by
 * every figure; painted textures are shared by figures that look the same.
 */

const DIR = "assets/crew/";
const BODY_FILE = { Male: "Superhero_Male_FullBody.gltf", Female: "Superhero_Female_FullBody.gltf" };
const SKIN_FILE = {
  Male: { Dark: "T_Superhero_Male_Dark.png", Light: "T_Superhero_Male_Light.png" },
  Female: { Dark: "T_Superhero_Female_Dark_BaseColor.png", Light: "T_Superhero_Female_Light_BaseColor.png" },
};
const HAIRS = ["Hair_SimpleParted", "Hair_Buzzed", "Hair_Long", "Hair_Buns", "Hair_BuzzedFemale", "Hair_Beard"];

export interface Figure {
  /** The figure's root: parent it where it should be. */
  root: B.TransformNode;
  meshes: B.AbstractMesh[];
  /** Bones by name (pelvis, Head...). */
  bones: Map<string, B.TransformNode>;
  pose: B.AnimationGroup;
  dispose(): void;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url; });
}

/** Which part of the body a vertex is, by the bone that moves it most. */
function partOf(bone: string): "skin" | "boots" | "uniform" {
  if (/^(Head|neck_01)$/.test(bone) || /hand|thumb|index|middle|ring|pinky/.test(bone)) return "skin";
  if (/foot|ball/.test(bone)) return "boots";
  return "uniform";
}

export class Figures {
  private bodies = new Map<string, B.AssetContainer>();
  private hairs = new Map<string, B.AssetContainer>();
  private anims: B.AssetContainer | null = null;
  private textures = new Map<string, { tex: Promise<B.Texture>; users: number }>();
  private images = new Map<string, Promise<HTMLImageElement>>();
  private loaded: Promise<void> | null = null;

  constructor(private scene: B.Scene) {}

  load(): Promise<void> {
    this.loaded ??= (async () => {
      const load = (f: string) => B.LoadAssetContainerAsync(DIR + f, this.scene);
      const [male, female, anims, ...hairs] = await Promise.all([
        load(BODY_FILE.Male), load(BODY_FILE.Female), load("Seated_Animations.glb"), ...HAIRS.map((h) => load(`${h}.gltf`)),
      ]);
      this.bodies.set("Male", male!);
      this.bodies.set("Female", female!);
      this.anims = anims!;
      HAIRS.forEach((h, i) => this.hairs.set(h, hairs[i]!));
    })();
    return this.loaded;
  }

  /**
   * The body texture with a uniform painted on: every triangle the torso,
   * arms or legs move takes the uniform's colour, the feet are boots; head,
   * neck and hands keep their skin, tinted.
   */
  private uniformTexture(look: Look, mesh: B.Mesh, skeleton: B.Skeleton): { key: string; tex: Promise<B.Texture> } {
    const key = `${look.body}|${look.skin}|${look.skinTint}|${look.uniform}`;
    const held = this.textures.get(key);
    if (held) { held.users++; return { key, tex: held.tex }; }
    const tex = (async () => {
      const size = 1024;
      const t = new B.DynamicTexture(`uniform-${key}`, { width: size, height: size }, this.scene, true);
      const ctx = t.getContext() as unknown as CanvasRenderingContext2D;
      const url = DIR + SKIN_FILE[look.body][look.skin];
      if (!this.images.has(url)) this.images.set(url, loadImage(url));
      ctx.drawImage(await this.images.get(url)!, 0, 0, size, size);
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = look.skinTint;
      ctx.fillRect(0, 0, size, size);
      ctx.globalCompositeOperation = "source-over";
      const uv = mesh.getVerticesData(B.VertexBuffer.UVKind)!;
      const bi = mesh.getVerticesData(B.VertexBuffer.MatricesIndicesKind)!;
      const bw = mesh.getVerticesData(B.VertexBuffer.MatricesWeightsKind)!;
      const idx = mesh.getIndices()!;
      const parts = new Map<number, string>();
      const part = (v: number) => {
        let x = parts.get(v);
        if (x) return x;
        let best = 0;
        for (let k = 1; k < 4; k++) if (bw[v * 4 + k]! > bw[v * 4 + best]!) best = k;
        x = partOf(skeleton.bones[bi[v * 4 + best]!]?.name ?? "");
        parts.set(v, x);
        return x;
      };
      // Painted on a layer of their own, then laid on slightly blurred so the edges (the collar, the cuffs) aren't jagged.
      const layer = document.createElement("canvas");
      layer.width = layer.height = size;
      const lc = layer.getContext("2d")!;
      for (const [what, fill] of [["uniform", look.uniform], ["boots", "#16181c"]] as const) {
        lc.fillStyle = fill;
        lc.strokeStyle = fill;
        lc.lineWidth = 2;
        lc.beginPath();
        for (let i = 0; i < idx.length; i += 3) {
          const a = idx[i]!, b = idx[i + 1]!, c = idx[i + 2]!;
          if ([a, b, c].filter((v) => part(v) === what).length < 2) continue;
          lc.moveTo(uv[a * 2]! * size, uv[a * 2 + 1]! * size);
          lc.lineTo(uv[b * 2]! * size, uv[b * 2 + 1]! * size);
          lc.lineTo(uv[c * 2]! * size, uv[c * 2 + 1]! * size);
          lc.closePath();
        }
        lc.fill();
        lc.stroke();
      }
      ctx.filter = "blur(1.2px)";
      ctx.drawImage(layer, 0, 0);
      ctx.filter = "none";
      t.update(false);
      t.wrapU = t.wrapV = B.Texture.CLAMP_ADDRESSMODE;
      return t as B.Texture;
    })();
    this.textures.set(key, { tex, users: 1 });
    return { key, tex };
  }

  private release(key: string): void {
    const held = this.textures.get(key);
    if (!held || --held.users > 0) return;
    this.textures.delete(key);
    void held.tex.then((t) => t.dispose());
  }

  /**
   * A figure with this look, seated in `animation` at frame `offset` (looping).
   * `still` holds it at that frame for good, and fixes the pose into its meshes: they are then
   * plain meshes, not skinned ones, so the GPU no longer bends every vertex to the bones in
   * every pass of every frame for a figure that never moves. It looks the same.
   * `adjust` may move the bones once the pose is set (and before it is fixed); it is given the bones' turns at rest.
   */
  async build(
    look: Look, name: string, animation = "Driving_Loop", offset = 0, still = false,
    adjust?: (bones: Map<string, B.TransformNode>, root: B.TransformNode, rest: Map<string, B.Quaternion>) => void,
  ): Promise<Figure> {
    await this.load();
    const src = this.bodies.get(look.body)!;
    const inst = src.instantiateModelsToScene((n) => n, true);
    const root = inst.rootNodes[0] as B.TransformNode;
    root.name = name;
    const bones = new Map(root.getDescendants(false).map((n) => [n.name, n as B.TransformNode]));
    const skeleton = inst.skeletons[0]!;
    const meshes: B.AbstractMesh[] = [];
    const hairColour = B.Color3.FromHexString(look.hairColour).toLinearSpace();
    let texKey = "";
    for (const m of root.getChildMeshes(false)) {
      meshes.push(m);
      m.isPickable = false;
      m.receiveShadows = true;
      const mat = m.material as B.PBRMaterial | null;
      if (!mat) continue;
      if (/Hair/.test(mat.name)) {
        mat.albedoTexture = null;
        mat.albedoColor = hairColour;
      } else if (/Superhero/.test(mat.name)) {
        const u = this.uniformTexture(look, m as B.Mesh, skeleton);
        texKey = u.key;
        mat.albedoTexture = await u.tex;
      }
    }
    // Hair, in the rest pose, then fixed to the head so it moves with it.
    const head = bones.get("Head")!;
    for (const h of [look.hair, ...(look.beard ? ["Hair_Beard"] : [])]) {
      const hi = this.hairs.get(h)!.instantiateModelsToScene((n) => `${n}-${name}`, true);
      const hroot = hi.rootNodes[0] as B.TransformNode;
      hroot.parent = root.parent;
      for (const n of [root, ...root.getDescendants(false)]) (n as B.TransformNode).computeWorldMatrix?.(true);
      for (const m of hroot.getChildMeshes(false)) {
        m.computeWorldMatrix(true);
        m.setParent(head);
        m.isPickable = false;
        const mat = m.material as B.PBRMaterial | null;
        if (mat) { mat.albedoTexture = null; mat.albedoColor = hairColour; }
        meshes.push(m);
      }
      hroot.dispose(true);
    }
    // How each bone is turned before any pose: the hands' are open.
    const rest = new Map<string, B.Quaternion>();
    for (const [n, b] of bones) if (b.rotationQuaternion) rest.set(n, b.rotationQuaternion.clone());
    const pose = this.anims!.animationGroups.find((a) => a.name === animation)!
      .clone(`${animation}-${name}`, (t) => bones.get((t as B.Node).name) ?? null);
    pose.start(true, 1, pose.from, pose.to);
    pose.goToFrame(pose.from + (offset % Math.max(1, pose.to - pose.from)));
    if (adjust) {
      // Held from here on: a running pose would put the bones back.
      pose.pause();
      adjust(bones, root, rest);
    }
    if (still) {
      pose.pause();
      // The bones as posed, then each skinned mesh's vertices moved to where the bones put them
      // (on a copy of the geometry: the packs' own is shared by every figure).
      for (const n of [root, ...root.getDescendants(false)]) (n as B.TransformNode).computeWorldMatrix?.(true);
      skeleton.prepare(true);
      for (const m of meshes) {
        if (!(m instanceof B.Mesh) || m.skeleton !== skeleton) continue;
        m.makeGeometryUnique();
        m.applySkeleton(skeleton);
        m.skeleton = null;
        m.refreshBoundingInfo();
      }
    }
    return {
      root, meshes, bones, pose,
      dispose: () => {
        pose.stop(); pose.dispose();
        // The cloned materials go with the meshes; the painted texture only when no one else wears it.
        for (const m of meshes) m.material?.dispose(false, false);
        root.dispose(false);
        skeleton.dispose();
        for (const m of meshes) if (!m.isDisposed()) m.dispose();
        if (texKey) this.release(texKey);
      },
    };
  }
}
