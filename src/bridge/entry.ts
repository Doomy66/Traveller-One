import * as B from "@babylonjs/core";

/**
 * Coming down into a world's air (the user's design, 13 December 2026: heat glow and buffeting): the air piling up
 * ahead of her glows, orange at its edge and yellow-white where it is hottest, ahead and below, streaming past the
 * windows and flickering; and she shakes as she goes through it. Both follow `heat` (0 to 1, set each frame by
 * outside.ts from how far down she is and how much air the world has).
 *
 * The glow is a shell round the eye, larger than any bridge, drawn on its inside and added to whatever is behind it:
 * the bridge, nearer, hides it except through the windows.
 */
export interface Entry {
  set(heat: number): void;
}

/** The shell's radius, m: outside every bridge's hull. */
const SHELL_M = 60;
/** The way the air comes at her, in the bridge's frame: ahead and a little below, just under the windows' lower edge. */
const LEAD = new B.Vector3(0, -0.3, 0.95).normalize();
/** How far the eye is shaken at the worst of it, m. */
const BUFFET_M = 0.022;

B.Effect.ShadersStore["t1EntryVertexShader"] = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}`;
B.Effect.ShadersStore["t1EntryFragmentShader"] = `
precision highp float;
varying vec3 vDir;
uniform vec3 lead;
// how hot, and the time (s)
uniform vec2 heat;
void main() {
  vec3 d = normalize(vDir);
  float f = dot(d, lead);
  // Round the way she is going: how far off it, and which way round.
  vec3 u = normalize(abs(lead.y) < 0.9 ? cross(lead, vec3(0.0, 1.0, 0.0)) : cross(lead, vec3(1.0, 0.0, 0.0)));
  vec3 v = cross(lead, u);
  float around = atan(dot(d, v), dot(d, u));
  float off = acos(clamp(f, -1.0, 1.0));
  float t = heat.y;
  // Hottest straight ahead of her, below the windows; ragged tongues of it licking up their lower edge, and only a
  // faint flicker of it higher up, where the world must still show through.
  float core = pow(max(f, 0.0), 40.0);
  float nearLead = 1.0 - smoothstep(0.1, 0.75, off);
  float sheath = nearLead * nearLead + 0.08;
  float tongues = 0.55 + 0.45 * sin(around * 19.0 + t * 2.3 + 2.5 * sin(off * 7.0 - t * 9.0));
  tongues *= 0.7 + 0.3 * sin(around * 7.0 - t * 1.7 + off * 13.0 - t * 15.0);
  float flicker = 0.85 + 0.1 * sin(t * 31.0) + 0.05 * sin(t * 53.0 + 1.3);
  vec3 hot = mix(vec3(1.0, 0.3, 0.06), vec3(1.0, 0.62, 0.28), core);
  vec3 col = hot * (core * 1.2 + sheath * tongues * 0.45) * flicker * heat.x;
  gl_FragColor = vec4(col, 1.0);
}`;

export function buildEntry(scene: B.Scene, camera: B.Camera): Entry {
  const shell = B.MeshBuilder.CreateSphere("entryGlow", { diameter: SHELL_M * 2, segments: 24, sideOrientation: B.Mesh.BACKSIDE }, scene);
  const mat = new B.ShaderMaterial("entryGlowMat", scene, { vertex: "t1Entry", fragment: "t1Entry" }, {
    attributes: ["position"], uniforms: ["worldViewProjection", "lead", "heat"], needAlphaBlending: true,
  });
  mat.alphaMode = B.Constants.ALPHA_ADD;
  mat.disableDepthWrite = true;
  mat.backFaceCulling = false;
  mat.setVector3("lead", LEAD);
  shell.material = mat;
  shell.isPickable = false;
  shell.alphaIndex = 10;
  shell.setEnabled(false);
  // Made now, not in the frame it first shows.
  void mat.forceCompilationAsync(shell).catch(() => {});
  // Lit by nothing but itself: kept out of the glow layer, which would bloom the whole window.
  for (const l of scene.effectLayers) if (l instanceof B.GlowLayer) l.addExcludedMesh(shell);

  let heat = 0, shaken = new B.Vector3();
  const began = performance.now(), heatV = new B.Vector2();
  scene.onBeforeRenderObservable.add(() => {
    const t = (performance.now() - began) / 1000;
    // The shake taken off again before the next is put on, so the eye always comes back to where it was.
    camera.position.subtractInPlace(shaken);
    if (heat <= 0.001) {
      shaken.setAll(0);
      return;
    }
    shell.position.copyFrom(camera.position);
    heatV.set(heat, t);
    mat.setVector2("heat", heatV);
    // Smooth, not a jitter: a few rates at once, the quickest the smallest.
    const k = BUFFET_M * heat;
    shaken.set(
      k * (0.6 * Math.sin(t * 13.1) + 0.3 * Math.sin(t * 29.7 + 1.1) + 0.1 * Math.sin(t * 61.3)),
      k * (0.6 * Math.sin(t * 17.3 + 0.7) + 0.3 * Math.sin(t * 37.1 + 2.3) + 0.1 * Math.sin(t * 71.9)),
      k * 0.3 * Math.sin(t * 11.7 + 0.4),
    );
    camera.position.addInPlace(shaken);
  });

  return {
    set(h) {
      heat = Math.max(0, Math.min(1.2, h));
      shell.setEnabled(heat > 0.001);
    },
  };
}
