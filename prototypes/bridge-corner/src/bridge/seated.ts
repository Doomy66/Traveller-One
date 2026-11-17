import * as B from "@babylonjs/core";

/**
 * Crew sitting at the consoles: a plain figure built in code (no art yet),
 * made once and instanced into each chair. Two meshes, the uniform and the
 * skin, so it costs two draw calls for the whole crew. A trial, to see what
 * figures in the chairs do to the frame rate.
 */
export interface Seated {
  /** The source meshes, for shadows. */
  meshes: B.Mesh[];
  setVisible(on: boolean): void;
}

/** Skin tones, picked per seat. */
const SKIN = ["#f1c7a8", "#d9a07b", "#a8714d", "#7a4a2e", "#e8b896", "#5c3a24"];

/**
 * Put a figure in each chair. `chairs` are the chair instances, each facing
 * +z in its own space (towards its desk), with `colour` its station's.
 */
export function seatCrew(scene: B.Scene, chairs: { chair: B.AbstractMesh; colour: string }[]): Seated {
  const uniform = new B.PBRMaterial("crewUniform", scene);
  uniform.albedoColor = B.Color3.White();
  uniform.metallic = 0;
  uniform.roughness = 0.75;
  const skin = new B.PBRMaterial("crewSkin", scene);
  skin.albedoColor = B.Color3.White();
  skin.metallic = 0;
  skin.roughness = 0.55;

  const body: B.Mesh[] = [], flesh: B.Mesh[] = [];
  const v = (x: number, y: number, z: number) => new B.Vector3(x, y, z);
  /** A limb: a capsule from a to b. */
  const limb = (into: B.Mesh[], a: B.Vector3, b: B.Vector3, r: number) => {
    const d = b.subtract(a);
    const m = B.MeshBuilder.CreateCapsule("crewPart", { radius: r, height: d.length() + 2 * r, tessellation: 10, subdivisions: 1, capSubdivisions: 3, orientation: d.normalize() }, scene);
    m.position = a.add(b).scale(0.5);
    into.push(m);
  };
  const ball = (into: B.Mesh[], c: B.Vector3, sx: number, sy: number, sz: number) => {
    const m = B.MeshBuilder.CreateSphere("crewPart", { diameter: 1, segments: 10 }, scene);
    m.position = c;
    m.scaling.set(sx, sy, sz);
    into.push(m);
  };
  const box = (into: B.Mesh[], c: B.Vector3, w: number, h: number, d: number) => {
    const m = B.MeshBuilder.CreateBox("crewPart", { width: w, height: h, depth: d }, scene);
    m.position = c;
    into.push(m);
  };

  // Chair space: the seat top is at 0.525 m, the backrest's face at z = -0.22; the desk edge about z = 0.48.
  // Torso, leaning back a little against the chair, and the hips.
  limb(body, v(0, 0.66, -0.12), v(0, 1.08, -0.17), 0.15);
  ball(body, v(0, 0.62, -0.08), 0.34, 0.2, 0.3);
  // Shoulders.
  limb(body, v(-0.17, 1.12, -0.16), v(0.17, 1.12, -0.16), 0.065);
  for (const s of [-1, 1]) {
    // Thigh forward along the seat, shin down, foot on the floor.
    limb(body, v(s * 0.1, 0.6, -0.06), v(s * 0.11, 0.6, 0.34), 0.075);
    limb(body, v(s * 0.11, 0.57, 0.36), v(s * 0.12, 0.1, 0.4), 0.06);
    box(body, v(s * 0.12, 0.045, 0.45), 0.1, 0.09, 0.24);
    // Upper arm down and forward to the elbow, forearm out to the desk.
    limb(body, v(s * 0.21, 1.1, -0.15), v(s * 0.23, 0.86, 0.02), 0.05);
    limb(body, v(s * 0.23, 0.86, 0.02), v(s * 0.17, 0.86, 0.34), 0.042);
    ball(flesh, v(s * 0.16, 0.86, 0.41), 0.08, 0.05, 0.11);
  }
  // Neck and head.
  limb(flesh, v(0, 1.18, -0.16), v(0, 1.27, -0.14), 0.05);
  ball(flesh, v(0, 1.37, -0.12), 0.19, 0.24, 0.22);
  // Hair, in the uniform's colour: a cap on the back and top of the head.
  ball(body, v(0, 1.41, -0.15), 0.2, 0.2, 0.2);

  const merge = (parts: B.Mesh[], name: string, mat: B.Material) => {
    const m = B.Mesh.MergeMeshes(parts, true, true)!;
    m.name = name;
    m.material = mat;
    m.receiveShadows = true;
    m.registerInstancedBuffer("color", 4);
    m.instancedBuffers.color = new B.Color4(1, 1, 1, 1);
    m.isPickable = false;
    return m;
  };
  const bodyMesh = merge(body, "crewBody", uniform);
  const skinMesh = merge(flesh, "crewSkin", skin);

  // The first chair has the source meshes themselves; the rest, instances of them.
  const placed: B.AbstractMesh[] = [];
  chairs.forEach(({ chair, colour }, i) => {
    const b = i === 0 ? bodyMesh : bodyMesh.createInstance(`crewBody-${i}`);
    const s = i === 0 ? skinMesh : skinMesh.createInstance(`crewSkin-${i}`);
    // A dark uniform with a hint of the station's colour.
    b.instancedBuffers.color = B.Color4.FromColor3(B.Color3.Lerp(new B.Color3(0.07, 0.08, 0.1), B.Color3.FromHexString(colour), 0.18).toLinearSpace(), 1);
    s.instancedBuffers.color = B.Color4.FromColor3(B.Color3.FromHexString(SKIN[i % SKIN.length]!).toLinearSpace(), 1);
    for (const m of [b, s]) { m.parent = chair; m.isPickable = false; placed.push(m); }
  });

  return {
    meshes: [bodyMesh, skinMesh],
    setVisible(on) { for (const m of placed) m.isVisible = on; },
  };
}
