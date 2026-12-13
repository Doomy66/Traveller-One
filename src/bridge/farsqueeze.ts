import * as B from "@babylonjs/core";

/**
 * Far ground drawn pulled in towards the eye, along its own line of sight, so it keeps how it looks and what hides
 * what but stays inside the camera's reach (20 km) with depth left to tell things apart. Done in the vertex shader
 * from wherever the eye is, so it holds for an eye 100 km up coming in to land as well as one on the pad (the
 * squeeze used to be baked into the ground round the pad, which only held near it).
 *
 * Distances past FAR are squeezed smoothly into the band FAR to FAR + BAND; SOFT sets how gently.
 */
export const SQUEEZE_FAR = 15_000, SQUEEZE_BAND = 3_500, SQUEEZE_SOFT = 25_000;

class FarSqueeze extends B.MaterialPluginBase {
  private eye = new B.Vector3();
  constructor(material: B.Material) {
    super(material, "FarSqueeze", 300, { FARSQUEEZE: false }, true, true);
  }
  override getClassName() { return "FarSqueeze"; }
  override prepareDefines(defines: B.MaterialDefines) { defines["FARSQUEEZE"] = true; }
  override getUniforms() {
    return {
      ubo: [{ name: "squeezeEye", size: 3, type: "vec3" }],
      vertex: "#ifdef FARSQUEEZE\nuniform vec3 squeezeEye;\n#endif\n",
    };
  }
  override bindForSubMesh(ubo: B.UniformBuffer, scene: B.Scene) {
    const cam = scene.activeCamera;
    if (cam) this.eye.copyFrom(cam.globalPosition);
    ubo.updateVector3("squeezeEye", this.eye);
  }
  override getCustomCode(shaderType: string) {
    if (shaderType !== "vertex") return null;
    return {
      CUSTOM_VERTEX_UPDATE_WORLDPOS: `
#ifdef FARSQUEEZE
{
  vec3 sqD = worldPos.xyz - squeezeEye;
  float sqL = length(sqD);
  if (sqL > ${SQUEEZE_FAR.toFixed(1)}) {
    float sqK = (${SQUEEZE_FAR.toFixed(1)} + ${SQUEEZE_BAND.toFixed(1)} * (1.0 - exp(-(sqL - ${SQUEEZE_FAR.toFixed(1)}) / ${SQUEEZE_SOFT.toFixed(1)}))) / sqL;
    worldPos.xyz = squeezeEye + sqD * sqK;
  }
}
#endif
`,
    };
  }
}

/** Squeeze this material's far geometry towards the eye (see above). Once per material. */
export function farSqueeze(material: B.Material): void {
  if (material.pluginManager?.getPlugin("FarSqueeze")) return;
  new FarSqueeze(material);
}
