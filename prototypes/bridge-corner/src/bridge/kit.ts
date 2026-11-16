import * as B from "@babylonjs/core";
import "@babylonjs/loaders/glTF";

/**
 * Loads pieces of Quaternius's Modular Sci-Fi MegaKit (CC0) once each and
 * places copies of them. Kit units: a floor tile is 4 x 4 and a wall 3 high.
 */
export class Kit {
  private containers = new Map<string, B.AssetContainer>();
  /** Every mesh placed from the kit, for shadows and picking. */
  readonly meshes: B.AbstractMesh[] = [];

  constructor(private scene: B.Scene, private root: B.TransformNode) {}

  async load(names: string[]): Promise<void> {
    await Promise.all(
      names.map(async (name) => {
        const c = await B.LoadAssetContainerAsync(`assets/megakit/${name}.gltf`, this.scene);
        for (const m of c.materials) patchMaterial(m, this.scene);
        for (const m of c.meshes) m.receiveShadows = true;
        this.containers.set(name, c);
      }),
    );
  }

  /**
   * Place a piece. Positions are in kit units within the bridge root.
   * rotY is in radians, Babylon's convention: +90 deg turns +x towards -z.
   */
  place(name: string, x: number, z: number, rotY = 0, y = 0, opts: { flip?: boolean; clone?: boolean } = {}): B.TransformNode {
    const c = this.containers.get(name);
    if (!c) throw new Error(`Kit piece not loaded: ${name}`);
    const holder = new B.TransformNode(`${name}@${x},${z}`, this.scene);
    holder.parent = this.root;
    holder.position.set(x, y, z);
    holder.rotation.y = rotY;
    if (opts.flip) holder.rotation.z = Math.PI;
    const inst = c.instantiateModelsToScene((n) => n, false, { doNotInstantiate: opts.clone ?? false });
    for (const n of inst.rootNodes) n.parent = holder;
    for (const m of holder.getChildMeshes()) {
      if (!(m instanceof B.InstancedMesh)) m.receiveShadows = true;
      this.meshes.push(m);
    }
    return holder;
  }
}

const emissiveMaps: Record<string, { file: string; colour: B.Color3 }> = {
  MI_Trim_01: { file: "T_Trim_01_Emissive.png", colour: new B.Color3(0.55, 0.85, 1.0) },
  MI_PaddedWall: { file: "T_PaddingWall_Emissive.png", colour: new B.Color3(0.55, 0.85, 1.0) },
};

/** Make the kit's glTF materials look as intended in Babylon. */
function patchMaterial(m: B.Material, scene: B.Scene): void {
  if (!(m instanceof B.PBRMaterial)) return;
  if (m.name === "M_Glass") {
    // The kit's glass is opaque grey; make it clear with a faint reflection.
    m.albedoColor = new B.Color3(0.02, 0.03, 0.04);
    m.metallic = 0;
    m.roughness = 0.04;
    m.alpha = 0.08;
    m.transparencyMode = B.PBRMaterial.PBRMATERIAL_ALPHABLEND;
    // Without these the reflection ignores alpha and the glass reads as white.
    m.useRadianceOverAlpha = false;
    m.useSpecularOverAlpha = false;
    m.environmentIntensity = 0.3;
    m.backFaceCulling = false;
    m.metadata = { glass: true };
    return;
  }
  // The ORM textures carry ambient occlusion in red; glTF only reads G and B.
  if (m.metallicTexture) m.useAmbientOcclusionFromMetallicTextureRed = true;
  const e = emissiveMaps[m.name];
  if (e) {
    m.emissiveTexture = new B.Texture(`assets/megakit/${e.file}`, scene, false, false);
    m.emissiveColor = e.colour;
    m.emissiveIntensity = 2.2;
  }
}
