import * as B from "@babylonjs/core";

/**
 * Builds a bridge's shell in code: floors, walls, ceilings, steps, rails and
 * light strips. Parts are gathered by material and merged at the end, so a
 * whole room costs a draw call or two per material. World metres; angles are
 * measured from +z (forward) towards +x (starboard).
 */
export class ShellBuilder {
  private parts = new Map<B.Material, B.Mesh[]>();

  constructor(private scene: B.Scene) {}

  /** A point at angle a (radians from +z) and radius r round (cx, cz). */
  static at(cx: number, cz: number, r: number, a: number): [number, number] {
    return [cx + r * Math.sin(a), cz + r * Math.cos(a)];
  }

  add(m: B.Mesh, mat: B.Material): B.Mesh {
    const list = this.parts.get(mat) ?? [];
    list.push(m);
    this.parts.set(mat, list);
    return m;
  }

  box(mat: B.Material, w: number, h: number, d: number, x: number, y: number, z: number, rotY = 0): B.Mesh {
    const m = B.MeshBuilder.CreateBox("shellBox", { width: w, height: h, depth: d }, this.scene);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    return this.add(m, mat);
  }

  cylinder(mat: B.Material, r: number, h: number, x: number, y: number, z: number, tess = 48): B.Mesh {
    const m = B.MeshBuilder.CreateCylinder("shellCyl", { diameter: r * 2, height: h, tessellation: tess }, this.scene);
    m.position.set(x, y + h / 2, z);
    return this.add(m, mat);
  }

  /** A flat convex polygon at height y, facing up (or down). */
  polygon(mat: B.Material, pts: [number, number][], y: number, down = false): B.Mesh {
    const positions: number[] = [], indices: number[] = [], normals: number[] = [], uvs: number[] = [];
    for (const [x, z] of pts) { positions.push(x, y, z); normals.push(0, down ? -1 : 1, 0); uvs.push(x * 0.25, z * 0.25); }
    for (let i = 1; i < pts.length - 1; i++) indices.push(0, i, i + 1);
    return this.add(this.fromData(positions, indices, normals, uvs, down), mat);
  }

  /** A flat ring sector at height y: from radius r0 to r1, angle a0 to a1. */
  ring(mat: B.Material, cx: number, cz: number, r0: number, r1: number, a0: number, a1: number, y: number, segs = 48, down = false): B.Mesh {
    const positions: number[] = [], indices: number[] = [], normals: number[] = [], uvs: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + ((a1 - a0) * i) / segs;
      for (const r of [r0, r1]) {
        const [x, z] = ShellBuilder.at(cx, cz, r, a);
        positions.push(x, y, z); normals.push(0, down ? -1 : 1, 0); uvs.push(x * 0.25, z * 0.25);
      }
      if (i < segs) { const k = i * 2; indices.push(k, k + 1, k + 3, k, k + 3, k + 2); }
    }
    return this.add(this.fromData(positions, indices, normals, uvs, down), mat);
  }

  /** An upright curved band at radius r from height y0 to y1, facing the centre (or out). */
  arcWall(mat: B.Material, cx: number, cz: number, r: number, a0: number, a1: number, y0: number, y1: number, segs = 48, outward = false): B.Mesh {
    const positions: number[] = [], indices: number[] = [], normals: number[] = [], uvs: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + ((a1 - a0) * i) / segs;
      const [x, z] = ShellBuilder.at(cx, cz, r, a);
      const nx = -Math.sin(a) * (outward ? -1 : 1), nz = -Math.cos(a) * (outward ? -1 : 1);
      positions.push(x, y0, z, x, y1, z);
      normals.push(nx, 0, nz, nx, 0, nz);
      const u = (r * (a - a0)) * 0.25;
      uvs.push(u, y0 * 0.25, u, y1 * 0.25);
      if (i < segs) { const k = i * 2; indices.push(k, k + 1, k + 3, k, k + 3, k + 2); }
    }
    return this.add(this.fromData(positions, indices, normals, uvs, false), mat);
  }

  /** An upright quad from (x0, z0) to (x1, z1), y0 to y1, facing the left-hand side of that way. */
  wall(mat: B.Material, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): B.Mesh {
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
    const nx = -dz / l, nz = dx / l;
    const positions = [x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0];
    const normals = [nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz];
    const uvs = [0, y0 * 0.25, l * 0.25, y0 * 0.25, l * 0.25, y1 * 0.25, 0, y1 * 0.25];
    return this.add(this.fromData(positions, [0, 1, 2, 0, 2, 3], normals, uvs, false), mat);
  }

  /** A tube along a path, for rails. */
  tube(mat: B.Material, path: B.Vector3[], radius: number): B.Mesh {
    const m = B.MeshBuilder.CreateTube("shellTube", { path, radius, tessellation: 10, cap: B.Mesh.CAP_ALL }, this.scene);
    return this.add(m, mat);
  }

  /** A thin strip along an arc at height y, at radius r: a light line. */
  arcStrip(mat: B.Material, cx: number, cz: number, r: number, a0: number, a1: number, y: number, size = 0.025, segs = 48): B.Mesh {
    const path: B.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const [x, z] = ShellBuilder.at(cx, cz, r, a0 + ((a1 - a0) * i) / segs);
      path.push(new B.Vector3(x, y, z));
    }
    return this.tube(mat, path, size);
  }

  private fromData(positions: number[], indices: number[], normals: number[], uvs: number[], flip: boolean): B.Mesh {
    if (flip) for (let i = 0; i < indices.length; i += 3) { const t = indices[i + 1]!; indices[i + 1] = indices[i + 2]!; indices[i + 2] = t; }
    const m = new B.Mesh("shellPart", this.scene);
    const vd = new B.VertexData();
    Object.assign(vd, { positions, indices, normals, uvs });
    vd.applyToMesh(m);
    return m;
  }

  /** Merge each material's parts into one mesh. */
  finish(name: string): B.Mesh[] {
    const out: B.Mesh[] = [];
    for (const [mat, list] of this.parts) {
      const m = B.Mesh.MergeMeshes(list, true, true)!;
      m.name = `${name}-${mat.name}`;
      m.material = mat;
      m.receiveShadows = true;
      m.isPickable = false;
      out.push(m);
    }
    this.parts.clear();
    return out;
  }
}

/** A plain PBR surface. Colours are linear RGB. */
export function surface(scene: B.Scene, name: string, rgb: [number, number, number], metallic: number, roughness: number): B.PBRMaterial {
  const m = new B.PBRMaterial(name, scene);
  m.albedoColor = new B.Color3(...rgb);
  m.metallic = metallic;
  m.roughness = roughness;
  // Drawn from both sides, so the winding of the parts doesn't matter; lit by the normals as built.
  m.backFaceCulling = false;
  return m;
}

/** A self-lit light strip or panel. */
export function glowing(scene: B.Scene, name: string, rgb: [number, number, number], strength = 1.6): B.StandardMaterial {
  const m = new B.StandardMaterial(name, scene);
  m.emissiveColor = new B.Color3(...rgb).scale(strength);
  m.disableLighting = true;
  // Seen from both sides, as a surface is: a strip in a ceiling faces down.
  m.backFaceCulling = false;
  return m;
}
