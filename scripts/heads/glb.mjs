// Minimal GLB reading and writing, and the rest pose's world positions (skinned or not). No dependencies.
import { readFileSync, writeFileSync } from "node:fs";

export function readGlb(path) {
  const b = readFileSync(path);
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString("utf8"));
  const binStart = 20 + jsonLen + 8;
  const binLen = b.readUInt32LE(20 + jsonLen);
  const bin = b.subarray(binStart, binStart + binLen);
  return { json, bin };
}

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** An accessor's values as a flat array (handles byteStride and normalised ints). */
export function accessor(g, i) {
  const a = g.json.accessors[i], bv = g.json.bufferViews[a.bufferView];
  const T = COMP[a.componentType], n = SIZE[a.type], el = T.BYTES_PER_ELEMENT;
  const stride = bv.byteStride || n * el, base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const out = new Float64Array(a.count * n);
  const dv = new DataView(g.bin.buffer, g.bin.byteOffset, g.bin.byteLength);
  const get = { 5120: "getInt8", 5121: "getUint8", 5122: "getInt16", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" }[a.componentType];
  const norm = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] : 0;
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) {
    let v = dv[get](base + k * stride + c * el, true);
    if (norm) v = Math.max(-1, v / norm);
    out[k * n + c] = v;
  }
  return out;
}

// 4x4 column-major matrices.
export function mul(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
export function trs(n) {
  if (n.matrix) return Float64Array.from(n.matrix);
  const [tx, ty, tz] = n.translation ?? [0, 0, 0], [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1];
  return Float64Array.from([
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ]);
}
export const apply = (m, x, y, z, w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];

/** Every node's world matrix in the file's rest pose. */
export function worlds(g) {
  const W = new Array(g.json.nodes.length), parent = new Array(g.json.nodes.length).fill(-1);
  g.json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => (parent[c] = i)));
  const get = (i) => W[i] ?? (W[i] = parent[i] < 0 ? trs(g.json.nodes[i]) : mul(get(parent[i]), trs(g.json.nodes[i])));
  g.json.nodes.forEach((_, i) => get(i));
  return { W, parent };
}

/** Each mesh primitive placed in the rest pose: world positions and normals, with its uvs, indices and material. */
export function placed(g, Wover) {
  const W = Wover ?? worlds(g).W, out = [];
  g.json.nodes.forEach((n, ni) => {
    if (n.mesh === undefined) return;
    const skin = n.skin !== undefined ? g.json.skins[n.skin] : null;
    const jm = skin ? (() => {
      const ibm = accessor(g, skin.inverseBindMatrices);
      return skin.joints.map((j, k) => mul(W[j], ibm.subarray(k * 16, k * 16 + 16)));
    })() : null;
    for (const pr of g.json.meshes[n.mesh].primitives) {
      const P = accessor(g, pr.attributes.POSITION), N = pr.attributes.NORMAL !== undefined ? accessor(g, pr.attributes.NORMAL) : null;
      const UV = pr.attributes.TEXCOORD_0 !== undefined ? accessor(g, pr.attributes.TEXCOORD_0) : null;
      const uvs = [];
      for (let k = 0; pr.attributes[`TEXCOORD_${k}`] !== undefined; k++) uvs.push(accessor(g, pr.attributes[`TEXCOORD_${k}`]));
      const J = jm ? accessor(g, pr.attributes.JOINTS_0) : null, Wt = jm ? accessor(g, pr.attributes.WEIGHTS_0) : null;
      const count = P.length / 3, pos = new Float64Array(P.length), nor = new Float64Array(P.length), dom = new Int32Array(count).fill(-1);
      for (let v = 0; v < count; v++) {
        let m;
        if (jm) {
          m = new Float64Array(16);
          let best = 0;
          for (let k = 0; k < 4; k++) {
            const w = Wt[v * 4 + k];
            if (!w) continue;
            const j = jm[J[v * 4 + k]];
            for (let e = 0; e < 16; e++) m[e] += w * j[e];
            if (w > Wt[v * 4 + best]) best = k;
          }
          dom[v] = skin.joints[J[v * 4 + best]];
        } else m = W[ni];
        const p = apply(m, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
        pos.set(p, v * 3);
        if (N) {
          const q = apply(m, N[v * 3], N[v * 3 + 1], N[v * 3 + 2], 0), l = Math.hypot(...q) || 1;
          nor.set(q.map((x) => x / l), v * 3);
        }
      }
      const idx = pr.indices !== undefined ? accessor(g, pr.indices) : Float64Array.from({ length: count }, (_, i) => i);
      // Each vertex's influences as (node, weight) pairs, for a skinned mesh.
      const inf = jm ? (v) => [0, 1, 2, 3].map((k) => [skin.joints[J[v * 4 + k]], Wt[v * 4 + k]]) : () => [];
      out.push({ node: ni, pos, nor, uv: UV, uvs, idx, dom, inf, material: pr.material });
    }
  });
  return out;
}

/**
 * A GLB of one static mesh: positions, normals, uv sets, indices; the source's material (spec-gloss turned to
 * metal-rough) and its textures, each passed through `image(bytes, mime, role)` (to shrink them).
 */
export function writeGlb(path, src, mesh, materialIndex, image = (b, m) => ({ bytes: b, mime: m })) {
  const chunks = [], views = [], accessors = [];
  let offset = 0;
  const add = (buf, target) => {
    const pad = (4 - (offset % 4)) % 4;
    if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
    views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) });
    chunks.push(buf); offset += buf.length;
    return views.length - 1;
  };
  const f32 = (arr, type) => {
    const a = Float32Array.from(arr), n = SIZE[type];
    const min = [], max = [];
    for (let c = 0; c < n; c++) { let lo = Infinity, hi = -Infinity; for (let k = c; k < a.length; k += n) { lo = Math.min(lo, a[k]); hi = Math.max(hi, a[k]); } min.push(lo); max.push(hi); }
    accessors.push({ bufferView: add(Buffer.from(a.buffer), 34962), componentType: 5126, count: a.length / n, type, ...(type === "VEC3" ? { min, max } : {}) });
    return accessors.length - 1;
  };
  const attributes = { POSITION: f32(mesh.pos, "VEC3"), NORMAL: f32(mesh.nor, "VEC3") };
  mesh.uvs.forEach((u, k) => (attributes[`TEXCOORD_${k}`] = f32(u, "VEC2")));
  const ia = Uint32Array.from(mesh.idx);
  accessors.push({ bufferView: add(Buffer.from(ia.buffer), 34963), componentType: 5125, count: ia.length, type: "SCALAR" });
  const indices = accessors.length - 1;
  // The material and the textures it uses.
  const sj = src.json, mat = JSON.parse(JSON.stringify(sj.materials[materialIndex]));
  const texMap = new Map(), images = [], textures = [], samplers = [];
  const remapTex = (info, role) => {
    if (!info) return;
    if (!texMap.has(info.index)) {
      const t = sj.textures[info.index], img = sj.images[t.source], bv = sj.bufferViews[img.bufferView];
      const data = src.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
      const im = image(Buffer.from(data), img.mimeType, role);
      images.push({ bufferView: add(im.bytes), mimeType: im.mime });
      if (t.sampler !== undefined) samplers.push(sj.samplers[t.sampler]);
      textures.push({ source: images.length - 1, ...(t.sampler !== undefined ? { sampler: samplers.length - 1 } : {}) });
      texMap.set(info.index, textures.length - 1);
    }
    info.index = texMap.get(info.index);
  };
  // Spec-gloss (an old extension): its diffuse texture becomes the base colour, matt and not metal.
  const sg = mat.extensions?.KHR_materials_pbrSpecularGlossiness;
  if (sg) mat.pbrMetallicRoughness = { baseColorTexture: sg.diffuseTexture, baseColorFactor: sg.diffuseFactor, metallicFactor: 0, roughnessFactor: 0.85 };
  const pbr = mat.pbrMetallicRoughness ?? {};
  remapTex(pbr.baseColorTexture, "base"); remapTex(pbr.metallicRoughnessTexture, "mr"); remapTex(mat.normalTexture, "normal");
  remapTex(mat.occlusionTexture, "ao"); remapTex(mat.emissiveTexture, "emissive");
  delete mat.extensions;
  const json = {
    asset: { version: "2.0", generator: "TravellerOne head cutter" },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: mesh.name, mesh: 0 }],
    meshes: [{ name: mesh.name, primitives: [{ attributes, indices, material: 0 }] }],
    materials: [mat], textures, images, ...(samplers.length ? { samplers } : {}),
    accessors, bufferViews: views, buffers: [{ byteLength: offset }],
  };
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  let bin = Buffer.concat(chunks);
  bin = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  const head = Buffer.alloc(12); head.write("glTF", 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const h1 = Buffer.alloc(8); h1.writeUInt32LE(js.length, 0); h1.write("JSON", 4);
  const h2 = Buffer.alloc(8); h2.writeUInt32LE(bin.length, 0); h2.write("BIN\0", 4);
  writeFileSync(path, Buffer.concat([head, h1, js, h2, bin]));
}
