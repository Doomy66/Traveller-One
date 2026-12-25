/**
 * The plain things several of the bridge's builders make: self-lit and metal materials, a mesh that never moves, a soft
 * dot of light, and a scene set up as every scene here is.
 */
import * as B from "@babylonjs/core";

export type Rgb = readonly [number, number, number];

/** A scene as the bridge and the observation port both have it: no picking of Babylon's own (the bridge does its own, setupStations), black behind, a trace of ambient light. */
export function newScene(engine: B.Engine): B.Scene {
  const scene = new B.Scene(engine);
  // Babylon's own pick of the whole scene on every move, press and release of the mouse found nothing anyone used.
  scene.skipPointerMovePicking = true;
  scene.skipPointerDownPicking = true;
  scene.skipPointerUpPicking = true;
  scene.clearColor = new B.Color4(0, 0, 0, 1);
  scene.ambientColor = new B.Color3(0.02, 0.02, 0.03);
  return scene;
}

/** A material that is its own light, in one colour: lamps, drives, flashes. */
export function glowMat(scene: B.Scene, name: string, colour: B.Color3 | Rgb): B.StandardMaterial {
  const m = new B.StandardMaterial(name, scene);
  m.disableLighting = true;
  m.diffuseColor = B.Color3.Black();
  m.emissiveColor = colour instanceof B.Color3 ? colour.clone() : new B.Color3(...colour);
  return m;
}

/** A plain painted or metal surface; `env` is how much of the surroundings it reflects. */
export function pbrMat(scene: B.Scene, name: string, rgb: Rgb, metal: number, rough: number, env: number): B.PBRMaterial {
  const m = new B.PBRMaterial(name, scene);
  m.albedoColor = new B.Color3(...rgb);
  m.metallic = metal;
  m.roughness = rough;
  m.environmentIntensity = env;
  return m;
}

/** A mesh from its corners. */
export interface MeshParts { positions: number[]; normals: number[]; uvs: number[]; indices: number[] }
export function meshFrom(scene: B.Scene, name: string, parts: MeshParts): B.Mesh {
  const mesh = new B.Mesh(name, scene);
  Object.assign(new B.VertexData(), parts).applyToMesh(mesh);
  return mesh;
}

/** The same, for one that never moves and is never clicked. */
export function stillMesh(scene: B.Scene, name: string, parts: MeshParts, mat: B.Material): B.Mesh {
  const mesh = meshFrom(scene, name, parts);
  mesh.material = mat;
  mesh.isPickable = false;
  mesh.freezeWorldMatrix();
  mesh.doNotSyncBoundingInfo = true;
  return mesh;
}

/** A soft round white dot `size` pixels across, for particles to tint: how solid it is at each distance out (0 the middle, 1 the edge). */
export function softDot(scene: B.Scene, name: string, size: number, stops: readonly (readonly [number, number])[]): B.DynamicTexture {
  const t = new B.DynamicTexture(name, { width: size, height: size }, scene, true);
  const c = t.getContext() as unknown as CanvasRenderingContext2D, r = size / 2;
  const g = c.createRadialGradient(r, r, 0, r, r, r);
  for (const [at, a] of stops) g.addColorStop(at, `rgba(255,255,255,${a})`);
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  t.hasAlpha = true;
  t.update();
  return t;
}

/**
 * A little light on a ship from our side (our own glare, the planet's shine), so with the sun behind her she isn't a
 * black shape on black: only on the meshes in its list (`includedOnlyMeshes`), nothing else outside. Off to begin with.
 */
export function fillLight(scene: B.Scene, name: string): B.DirectionalLight {
  const fill = new B.DirectionalLight(name, new B.Vector3(0.15, -0.35, 1), scene);
  fill.intensity = 1.4;
  fill.diffuse = new B.Color3(0.85, 0.9, 1);
  fill.specular = new B.Color3(0.3, 0.3, 0.3);
  fill.includedOnlyMeshes = [];
  fill.setEnabled(false);
  return fill;
}

/**
 * A round ring lying flat, `diameter` across its middle and `thickness` through: as Babylon's torus, but with far fewer
 * faces round its tube than along it (its own has as many of both, and a station's ring took 33,000).
 */
export function ringMesh(scene: B.Scene, name: string, diameter: number, thickness: number, along: number, round = 20): B.Mesh {
  const parts: MeshParts = { positions: [], normals: [], uvs: [], indices: [] };
  for (let i = 0; i <= along; i++) {
    const a = (i / along) * Math.PI * 2 - Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
    for (let j = 0; j <= round; j++) {
      const b = (j / round) * Math.PI * 2 + Math.PI, out = Math.cos(b), up = Math.sin(b), r = diameter / 2 + out * thickness / 2;
      parts.positions.push(r * ca, up * thickness / 2, -r * sa);
      parts.normals.push(out * ca, up, -out * sa);
      parts.uvs.push(i / along, 1 - j / round);
      if (i === along || j === round) continue;
      const p = i * (round + 1) + j, q = p + round + 1;
      parts.indices.push(p, p + 1, q, p + 1, q + 1, q);
    }
  }
  return meshFrom(scene, name, parts);
}
