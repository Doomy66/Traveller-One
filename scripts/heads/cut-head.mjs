// How public/assets/crew/Head_Lion.glb was made (from the Sketchfab lion in LICENSE-heads.txt, not kept here):
//   WHISK=300-400 EARS=280-340 EYES=40-50 node scripts/heads/cut-head.mjs lion.glb Head_Lion.glb Neck1_5 Head_0 0.2
// A head for a crew figure from a rigged animal, the head as the animal holds it (nothing about it moved): the head
// and the neck behind it, cut across the neck at its base. Only the neck is bent: from just behind the skull it is
// swung round to run straight back, then curled down, both easing in with distance behind the head joint, so the
// mane or ruff falls to the shoulders. Placed with the head joint at the origin, the muzzle along +Z (level), up +Y,
// scaled so the nose is NOSE in front of the head joint. No whiskers; the fur softened to a painted look.
//   node cut-head.mjs <animal.glb> <out.glb> <neckBase> <head> <nose> [curlDeg] [curlOver]
import { readGlb, worlds, placed, writeGlb } from "./glb.mjs";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [, , src, out, baseName, headName, noseArg, curlArg, overArg] = process.argv;
const NOSE = Number(noseArg), CURL = (Number(curlArg ?? 75) * Math.PI) / 180, OVER = Number(overArg ?? 0.18);
const g = readGlb(src), { W } = worlds(g), parts = placed(g);
const idx = (n) => { const i = g.json.nodes.findIndex((x) => x.name === n); if (i < 0) throw new Error(`no joint ${n}`); return i; };
const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const posOf = (m) => [m[12], m[13], m[14]];
const subtree = (i) => { const s = new Set([i]); const go = (k) => (g.json.nodes[k].children ?? []).forEach((c) => { s.add(c); go(c); }); go(i); return s; };
const smooth = (f) => { f = Math.max(0, Math.min(1, f)); return f * f * (3 - 2 * f); };

const base = idx(baseName), head = idx(headName), A = posOf(W[base]), H = posOf(W[head]);
const keepJ = subtree(base), hs = subtree(head);
// The nose: the head's furthest vertex out from the head joint (level), not above it.
let nose = null, nd = -1;
for (const p of parts) for (let i = 0; i < p.dom.length; i++) if (hs.has(p.dom[i])) {
  const v = [p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]], d = Math.hypot(v[0] - H[0], v[2] - H[2]);
  if (d > nd && v[1] < H[1] + 0.05 * Math.hypot(...sub(H, A))) { nd = d; nose = v; }
}
const up = [0, 1, 0], z = norm([nose[0] - H[0], 0, nose[2] - H[2]]), x = norm(cross(up, z)), y = cross(z, x);
const s = NOSE / dot(sub(nose, H), z);
const tf = (v) => { const r = sub(v, H); return [dot(r, x) * s, dot(r, y) * s, dot(r, z) * s]; };
const tn = (v) => [dot(v, x), dot(v, y), dot(v, z)];
// Cut across the neck at its base; kept what the neck and head move at least a little.
const n = norm(sub(H, A));
let SPIN = 0;
const mesh = { pos: [], nor: [], uvs: null, idx: [] };
let mat = 0;
for (const p of parts) {
  mesh.uvs ??= p.uvs.map(() => []);
  mat = p.material ?? 0;
  const map = new Map();
  const ok = (v) => p.inf(v).reduce((t, [j, w]) => t + (keepJ.has(j) ? w : 0), 0) >= 0.25 && dot(sub([p.pos[v * 3], p.pos[v * 3 + 1], p.pos[v * 3 + 2]], A), n) > 0;
  for (let t = 0; t < p.idx.length; t += 3) {
    const tri = [p.idx[t], p.idx[t + 1], p.idx[t + 2]];
    if (!tri.every(ok)) continue;
    for (const v of tri) {
      if (!map.has(v)) {
        map.set(v, mesh.pos.length / 3);
        mesh.pos.push(...tf([p.pos[v * 3], p.pos[v * 3 + 1], p.pos[v * 3 + 2]]));
        mesh.nor.push(...tn([p.nor[v * 3], p.nor[v * 3 + 1], p.nor[v * 3 + 2]]));
        p.uvs.forEach((u, k) => mesh.uvs[k].push(u[v * 2], u[v * 2 + 1]));
      }
      mesh.idx.push(map.get(v));
    }
  }
}
// The mesh's separate pieces (eyes, ears, whiskers are each their own), joined by shared positions.
function pieces() {
  const key = (v) => `${mesh.pos[v * 3].toFixed(5)},${mesh.pos[v * 3 + 1].toFixed(5)},${mesh.pos[v * 3 + 2].toFixed(5)}`;
  const weld = new Map(), id = [];
  for (let v = 0; v < mesh.pos.length / 3; v++) { const k = key(v); if (!weld.has(k)) weld.set(k, weld.size); id.push(weld.get(k)); }
  const up_ = Array.from({ length: weld.size }, (_, i) => i), find = (a) => { while (up_[a] !== a) a = up_[a] = up_[up_[a]]; return a; };
  for (let t = 0; t < mesh.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => find(id[mesh.idx[t + k]])); up_[b] = a; up_[find(c)] = find(a); }
  const out = new Map();
  for (let t = 0; t < mesh.idx.length; t += 3) { const r = find(id[mesh.idx[t]]), pc = out.get(r) ?? { tris: 0, verts: new Set() }; pc.tris++; for (let k = 0; k < 3; k++) pc.verts.add(mesh.idx[t + k]); out.set(r, pc); }
  return [...out.values()].map((pc) => { const c = [0, 0, 0]; for (const v of pc.verts) for (let k = 0; k < 3; k++) c[k] += mesh.pos[v * 3 + k] / pc.verts.size; return { ...pc, c }; });
}
const ranged = (env) => { const m = /^(\d+)-(\d+)$/.exec(process.env[env] ?? ""); return m ? (pc) => pc.tris >= +m[1] && pc.tris <= +m[2] : null; };
// Facing: square to the line between the eyes (EYES=40-50 picks them by size), the whole head turned as one.
if (ranged("EYES")) {
  const eyes = pieces().filter(ranged("EYES"));
  if (eyes.length === 2) {
    const e = sub(eyes[1].c, eyes[0].c), a = Math.atan2(e[2], e[0]) + (e[0] < 0 ? Math.PI : 0);
    for (let v = 0; v < mesh.pos.length / 3; v++) {
      for (const arr of [mesh.pos, mesh.nor]) {
        const q = [arr[v * 3], arr[v * 3 + 1], arr[v * 3 + 2]];
        arr.splice(v * 3, 3, q[0] * Math.cos(a) + q[2] * Math.sin(a), q[1], -q[0] * Math.sin(a) + q[2] * Math.cos(a));
      }
    }
    SPIN = a;
    console.log("turned to face square to its eyes:", ((a * 180) / Math.PI).toFixed(0), "degrees");
  }
}
// The neck, behind the head joint: swung round to run straight back (the animal's may run off to one side, its
// head turned), then curled down; each by more the further back, so the head itself is untouched.
const neck0 = tf(A), neck = [neck0[0] * Math.cos(SPIN) + neck0[2] * Math.sin(SPIN), neck0[1], -neck0[0] * Math.sin(SPIN) + neck0[2] * Math.cos(SPIN)];
const yaw = Math.atan2(-neck[0], -neck[2]);
// Where the bending starts: behind the back of the ears (the skull's back), START (a share of NOSE) behind the head
// joint if given, else from the ears' pieces (EARS=280-340, by size in triangles).
let start = Number(process.env.START ?? 0) * NOSE;
{
  const er = /^(\d+)-(\d+)$/.exec(process.env.EARS ?? "");
  if (er && !process.env.START) {
    const key = (v) => `${mesh.pos[v * 3].toFixed(5)},${mesh.pos[v * 3 + 1].toFixed(5)},${mesh.pos[v * 3 + 2].toFixed(5)}`;
    const weld = new Map(), id = [];
    for (let v = 0; v < mesh.pos.length / 3; v++) { const k = key(v); if (!weld.has(k)) weld.set(k, weld.size); id.push(weld.get(k)); }
    const up_ = Array.from({ length: weld.size }, (_, i) => i), find = (a) => { while (up_[a] !== a) a = up_[a] = up_[up_[a]]; return a; };
    for (let t = 0; t < mesh.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => find(id[mesh.idx[t + k]])); up_[b] = a; up_[find(c)] = find(a); }
    const size = new Map(), minZ = new Map();
    for (let t = 0; t < mesh.idx.length; t += 3) { const r = find(id[mesh.idx[t]]); size.set(r, (size.get(r) ?? 0) + 1); }
    for (let v = 0; v < mesh.pos.length / 3; v++) { const r = find(id[v]); minZ.set(r, Math.min(minZ.get(r) ?? Infinity, mesh.pos[v * 3 + 2])); }
    const ears = [...size.keys()].filter((r) => size.get(r) >= +er[1] && size.get(r) <= +er[2]);
    if (ears.length) start = -Math.min(...ears.map((r) => minZ.get(r)));
  }
  console.log("bending starts", (start / NOSE).toFixed(2), "of the nose's distance behind the head joint");
}
const rotY = (q, a) => [q[0] * Math.cos(a) + q[2] * Math.sin(a), q[1], -q[0] * Math.sin(a) + q[2] * Math.cos(a)];
const rotX = (q, a) => [q[0], q[1] * Math.cos(a) - q[2] * Math.sin(a), q[1] * Math.sin(a) + q[2] * Math.cos(a)];
for (let v = 0; v < mesh.pos.length / 3; v++) {
  const q = [mesh.pos[v * 3], mesh.pos[v * 3 + 1], mesh.pos[v * 3 + 2]], nn = [mesh.nor[v * 3], mesh.nor[v * 3 + 1], mesh.nor[v * 3 + 2]];
  const back = -q[2] - start;
  if (back <= 0) continue;
  const turn = -yaw * smooth(back / (OVER * 0.6)), curl = -CURL * smooth(back / OVER);
  const r = rotX(rotY(q, turn), curl), rn = rotX(rotY(nn, turn), curl);
  mesh.pos.splice(v * 3, 3, ...r); mesh.nor.splice(v * 3, 3, ...rn);
}
console.log("neck swung back by", ((yaw * 180) / Math.PI).toFixed(0), "degrees, curled down", ((CURL * 180) / Math.PI).toFixed(0));
// No whiskers: small pieces sprouting from the muzzle, long or flat (the eyes and teeth are smaller, or further back).
{
  const key = (v) => `${mesh.pos[v * 3].toFixed(5)},${mesh.pos[v * 3 + 1].toFixed(5)},${mesh.pos[v * 3 + 2].toFixed(5)}`;
  const weld = new Map(), id = [];
  for (let v = 0; v < mesh.pos.length / 3; v++) { const k = key(v); if (!weld.has(k)) weld.set(k, weld.size); id.push(weld.get(k)); }
  const up_ = Array.from({ length: weld.size }, (_, i) => i), find = (a) => { while (up_[a] !== a) a = up_[a] = up_[up_[a]]; return a; };
  for (let t = 0; t < mesh.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => find(id[mesh.idx[t + k]])); up_[b] = a; up_[find(c)] = find(a); }
  const size = new Map(), box = new Map();
  for (let t = 0; t < mesh.idx.length; t += 3) { const r = find(id[mesh.idx[t]]); size.set(r, (size.get(r) ?? 0) + 1); }
  for (let v = 0; v < mesh.pos.length / 3; v++) {
    const r = find(id[v]), b = box.get(r) ?? [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], mesh.pos[v * 3 + k]); b[k + 3] = Math.max(b[k + 3], mesh.pos[v * 3 + k]); }
    box.set(r, b);
  }
  // WHISK=300-400: the whiskers' size in triangles (each animal's own), and they start in front of the eyes.
  const wr = /^(\d+)-(\d+)$/.exec(process.env.WHISK ?? "");
  const whisker = (r) => { const c = size.get(r) ?? 0; return !!wr && c >= +wr[1] && c <= +wr[2] && box.get(r)[2] > 0.05 * NOSE; };
  const kept = [];
  for (let t = 0; t < mesh.idx.length; t += 3) if (!whisker(find(id[mesh.idx[t]]))) kept.push(mesh.idx[t], mesh.idx[t + 1], mesh.idx[t + 2]);
  console.log("whiskers dropped:", [...size.keys()].filter(whisker).length, "pieces; small pieces kept:", [...size.keys()].filter((r) => size.get(r) <= 400 && !whisker(r)).map((r) => size.get(r)).join(" "));
  mesh.idx = kept;
}
// Only the base colour, matt, softened.
const m = g.json.materials[mat], sg = m.extensions?.KHR_materials_pbrSpecularGlossiness;
const baseTex = sg ? sg.diffuseTexture : m.pbrMetallicRoughness?.baseColorTexture;
g.json.materials[mat] = { name: m.name, doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: baseTex.index, texCoord: 0 }, metallicFactor: 0, roughnessFactor: 0.8 } };
mesh.uvs = [mesh.uvs[baseTex.texCoord ?? 0]];
const soften = (bytes, mime) => {
  const tmp = join(tmpdir(), `head3-${process.pid}`), inF = `${tmp}.${mime === "image/png" ? "png" : "jpg"}`, outF = `${tmp}-out.jpg`;
  writeFileSync(inF, bytes);
  execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(dirname(fileURLToPath(import.meta.url)), "soften.ps1"), "-In", inF, "-Out", outF, "-Small", "256", "-Size", "1024"]);
  return { bytes: readFileSync(outF), mime: "image/jpeg" };
};
writeGlb(out, g, { ...mesh, name: "AnimalHead" }, mat, soften);
const ys = mesh.pos.filter((_, i) => i % 3 === 1), zs = mesh.pos.filter((_, i) => i % 3 === 2);
console.log(out.split(/[\\/]/).pop(), "tris", mesh.idx.length / 3, "y", Math.min(...ys).toFixed(3), Math.max(...ys).toFixed(3), "z", Math.min(...zs).toFixed(3), Math.max(...zs).toFixed(3));
