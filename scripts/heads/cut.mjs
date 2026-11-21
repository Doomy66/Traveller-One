// A head and neck for a crew figure, from a rigged animal: the neck bent to stand upright (the head kept level),
// then everything the neck and head move above the neck's base, down to the shoulders. Placed with the neck's base
// at the origin, up +Y, the muzzle along +Z, and scaled so the top of the head is HEIGHT above the base.
// Textures are softened to a painted look (the crew's style): the base colour taken down to SOFT pixels and back up,
// no normal or roughness maps.
//   node scripts/heads/cut.mjs <animal.glb> <out.glb> <neckBase> <head> <height> [soft] [bend]
// How public/assets/crew/Head_*.glb were made (from the Sketchfab GLBs in LICENSE-heads.txt, not kept here):
//   (Head_Wolf.glb was made this way until 21 November 2026, from grey_wolf_rebuilt.glb with RECOLOUR=1; it is now
//   the Wolf King, made in Blender by bend.py.)
//   lioness.glb Head_Lioness.glb Neck1_05 Head_08 0.4
import { readGlb, worlds, placed, writeGlb, mul } from "./glb.mjs";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [, , src, out, baseName, headName, heightArg, softArg, bendArg] = process.argv;
const HEIGHT = Number(heightArg), SOFT = Number(softArg ?? 256), BEND = Number(bendArg ?? 1);
const g = readGlb(src), { W, parent } = worlds(g);
const idx = (n) => { const i = g.json.nodes.findIndex((x) => x.name === n); if (i < 0) throw new Error(`no joint ${n}`); return i; };
const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const posOf = (m) => [m[12], m[13], m[14]];
const subtree = (i) => { const s = new Set([i]); const go = (k) => (g.json.nodes[k].children ?? []).forEach((c) => { s.add(c); go(c); }); go(i); return s; };

// A rotation of `ang` about unit axis `ax` through point p, as a column-major 4x4.
function rotAbout(ax, ang, p) {
  const [x, y, z] = ax, c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
  const R = [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1];
  const T = (v) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, v[0], v[1], v[2], 1];
  return mul(T(p), mul(Float64Array.from(R), T(p.map((v) => -v))));
}

const base = idx(baseName), head = idx(headName);
const A = posOf(W[base]), H0 = posOf(W[head]);
// The bend: the neck (base to head) turned to point straight up, about the axis across it; the head turned back.
const d0 = norm(sub(H0, A)), up = [0, 1, 0];
const axis = norm(cross(d0, up)), ang = Math.acos(Math.max(-1, Math.min(1, dot(d0, up)))) * BEND;
const Rn = rotAbout(axis, ang, A);
const W2 = W.map((m) => m);
for (const i of subtree(base)) W2[i] = mul(Rn, W[i]);
const H1 = posOf(W2[head]), Rh = rotAbout(axis, -ang, H1);
for (const i of subtree(head)) W2[i] = mul(Rh, W2[i]);
void parent;

// The muzzle's tip: the head's furthest vertex out from the head joint (level), not above it.
const hs = subtree(head);
const noseOf = (parts) => {
  let nose = null, nd = -1;
  for (const p of parts) for (let i = 0; i < p.dom.length; i++) if (hs.has(p.dom[i])) {
    const v = [p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]], d = Math.hypot(v[0] - H1[0], v[2] - H1[2]);
    if (d > nd && v[1] < H1[1] + 0.05) { nd = d; nose = v; }
  }
  return nose;
};
// A head turned to one side (the lion's is): turned back to face the body's front (+Z). The head bone runs along the head, towards the muzzle (its Y axis).
const colOf = (m, c) => norm([m[c * 4], m[c * 4 + 1], m[c * 4 + 2]]);
{
  const yb = colOf(W2[head], 1), yaw = Math.atan2(yb[0], yb[2]) * Number(process.env.STRAIGHT ?? 1);
  if (Math.abs(yaw) > 0.05) {
    // Turned as one piece about the neck's base (sharing the turn along the neck twists the mane).
    const chain = [base];
    for (const j of chain) {
      const Rj = rotAbout(up, -yaw / chain.length, posOf(W2[j]));
      for (const i of subtree(j)) W2[i] = mul(Rj, W2[i]);
    }
  }
  console.log("turned back", (yaw * 180 / Math.PI).toFixed(0), "degrees");
}
// The ears, to level the head by once it is cut (see below).
const earOf = (side) => g.json.nodes.findIndex((n) => (side === "L" ? /^(Ear1?\.?L|EarL1)/ : /^(Ear1?\.?R|EarR1)/).test(n.name ?? ""));
const earL = earOf("L") >= 0 ? subtree(earOf("L")) : null, earR = earOf("R") >= 0 ? subtree(earOf("R")) : null;
const parts = placed(g, W2), keepJ = subtree(base);
// Forward: along the head bone, level.
const hy = colOf(W2[head], 1), z = norm([hy[0], 0, hy[2]]), x = norm(cross(up, z)), y = cross(z, x);
// Everything the neck and head move, above a little below the neck's base.
const below = (v) => v[1] < A[1] - 0.02 * Math.hypot(...sub(H1, A));
let top = -Infinity;
for (const p of parts) for (let i = 0; i < p.dom.length; i++) if (keepJ.has(p.dom[i])) top = Math.max(top, p.pos[i * 3 + 1] - A[1]);
const s = HEIGHT / top;
const tf = (v) => { const r = sub(v, A); return [dot(r, x) * s, dot(r, y) * s, dot(r, z) * s]; };
const tn = (v) => [dot(v, x), dot(v, y), dot(v, z)];

const mesh = { pos: [], nor: [], uvs: null, idx: [], ear: [] };
let mat = 0;
for (const p of parts) {
  mesh.uvs ??= p.uvs.map(() => []);
  mat = p.material ?? 0;
  const map = new Map();
  for (let t = 0; t < p.idx.length; t += 3) {
    const tri = [p.idx[t], p.idx[t + 1], p.idx[t + 2]];
    // Moved at least a little by the neck or head (the fur at the back of the neck is mostly the shoulders').
    const neckW = (v) => p.inf(v).reduce((s, [j, w]) => s + (keepJ.has(j) ? w : 0), 0);
    const ok = tri.filter((v) => neckW(v) >= Number(process.env.MINW ?? 0.25) && !below([p.pos[v * 3], p.pos[v * 3 + 1], p.pos[v * 3 + 2]])).length;
    if (ok < 3) continue;
    for (const v of tri) {
      if (!map.has(v)) {
        map.set(v, mesh.pos.length / 3);
        mesh.pos.push(...tf([p.pos[v * 3], p.pos[v * 3 + 1], p.pos[v * 3 + 2]]));
        mesh.ear.push(earL?.has(p.dom[v]) ? -1 : earR?.has(p.dom[v]) ? 1 : 0);
        mesh.nor.push(...tn([p.nor[v * 3], p.nor[v * 3 + 1], p.nor[v * 3 + 2]]));
        p.uvs.forEach((u, k) => mesh.uvs[k].push(u[v * 2], u[v * 2 + 1]));
      }
      mesh.idx.push(map.get(v));
    }
  }
}
// The mesh's separate pieces (the eyes, ears, teeth and whiskers are each their own), joined by shared positions:
// for each, its triangles (by first index) and its vertices.
function pieces() {
  const key = (v) => `${mesh.pos[v * 3].toFixed(5)},${mesh.pos[v * 3 + 1].toFixed(5)},${mesh.pos[v * 3 + 2].toFixed(5)}`;
  const weld = new Map(), id = [];
  for (let v = 0; v < mesh.pos.length / 3; v++) { const k = key(v); if (!weld.has(k)) weld.set(k, weld.size); id.push(weld.get(k)); }
  const up_ = Array.from({ length: weld.size }, (_, i) => i), find = (a) => { while (up_[a] !== a) a = up_[a] = up_[up_[a]]; return a; };
  for (let t = 0; t < mesh.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => find(id[mesh.idx[t + k]])); up_[b] = a; up_[find(c)] = find(a); }
  const out = new Map();
  for (let t = 0; t < mesh.idx.length; t += 3) {
    const r = find(id[mesh.idx[t]]), pc = out.get(r) ?? { tris: [], verts: new Set() };
    pc.tris.push(t); for (let k = 0; k < 3; k++) pc.verts.add(mesh.idx[t + k]);
    out.set(r, pc);
  }
  return [...out.values()];
}
const centroid = (pc) => { const s = [0, 0, 0]; for (const v of pc.verts) for (let k = 0; k < 3; k++) s[k] += mesh.pos[v * 3 + k]; return s.map((x) => x / pc.verts.size); };
const ranged = (env) => { const m = /^(\d+)-(\d+)$/.exec(process.env[env] ?? ""); return m ? (pc) => pc.tris.length >= +m[1] && pc.tris.length <= +m[2] : null; };
// The face set square, by its eyes (the lion's head is rolled on its neck and sits to one side of it): turned about
// the point between the eyes until the line between them runs straight across, then slid over the middle of the
// neck. Both ease in up the neck, nothing at its base, all of it from halfway up, so the mane goes with them.
// EYES=40-50 picks the eyes out by their size in triangles.
const ease = (y) => { const f = Math.max(0, Math.min(1, (y - 0.1 * HEIGHT) / (0.4 * HEIGHT))); return f * f * (3 - 2 * f); };
const eyes = ranged("EYES") ? pieces().filter(ranged("EYES")).map(centroid).sort((a, b) => a[0] - b[0]) : [];
if (eyes.length === 2) {
  const [L, R] = eyes, e = norm(sub(R, L)), ang = Math.acos(Math.max(-1, Math.min(1, e[0]))), P = L.map((v, k) => (v + R[k]) / 2);
  const ax = ang > 0.01 ? norm(cross(e, [1, 0, 0])) : null;
  for (let v = 0; v < mesh.pos.length / 3; v++) {
    const w = ease(mesh.pos[v * 3 + 1]);
    if (!w) continue;
    let q = [mesh.pos[v * 3], mesh.pos[v * 3 + 1], mesh.pos[v * 3 + 2]], nn = [mesh.nor[v * 3], mesh.nor[v * 3 + 1], mesh.nor[v * 3 + 2]];
    if (ax) {
      const R1 = rotAbout(ax, ang * w, P);
      q = [0, 1, 2].map((k) => R1[k] * q[0] + R1[4 + k] * q[1] + R1[8 + k] * q[2] + R1[12 + k]);
      nn = [0, 1, 2].map((k) => R1[k] * nn[0] + R1[4 + k] * nn[1] + R1[8 + k] * nn[2]);
    }
    q[0] -= P[0] * w;
    mesh.pos.splice(v * 3, 3, ...q); mesh.nor.splice(v * 3, 3, ...nn);
  }
  console.log("face set square by its eyes:", (ang * 180 / Math.PI).toFixed(0), "degrees, slid", (P[0] * 100).toFixed(0), "cm over the neck");
}
// Ears that don't match (the lion's sit at different heights): EARS=280-340 picks them out by size, and the one named
// by EARKEEP (L or R, default the higher) is mirrored to replace the other.
if (ranged("EARS")) {
  const ears = pieces().filter(ranged("EARS")).sort((a, b) => centroid(a)[0] - centroid(b)[0]);
  if (ears.length === 2) {
    const keepI = process.env.EARKEEP === "L" ? 0 : process.env.EARKEEP === "R" ? 1 : centroid(ears[0])[1] >= centroid(ears[1])[1] ? 0 : 1;
    const keep = ears[keepI], drop = ears[1 - keepI], dropTris = new Set(drop.tris), copy = new Map();
    const kept = [];
    for (let t = 0; t < mesh.idx.length; t += 3) if (!dropTris.has(t)) kept.push(mesh.idx[t], mesh.idx[t + 1], mesh.idx[t + 2]);
    for (const v of keep.verts) {
      copy.set(v, mesh.pos.length / 3);
      mesh.pos.push(-mesh.pos[v * 3], mesh.pos[v * 3 + 1], mesh.pos[v * 3 + 2]);
      mesh.nor.push(-mesh.nor[v * 3], mesh.nor[v * 3 + 1], mesh.nor[v * 3 + 2]);
      mesh.uvs.forEach((u) => u.push(u[v * 2], u[v * 2 + 1]));
      mesh.ear.push(0);
    }
    // Mirrored, so wound the other way.
    for (const t of keep.tris) kept.push(copy.get(mesh.idx[t]), copy.get(mesh.idx[t + 2]), copy.get(mesh.idx[t + 1]));
    mesh.idx = kept;
    console.log("ears matched: kept the", keepI ? "right" : "left", "and mirrored it");
  }
}
// The neck reaching the shoulders all round: the cut leaves its back short (the fur there is the shoulders'), so
// round the neck, sector by sector, its lower half is stretched down from wherever it ends to the base.
{
  const N = 36, lo = new Array(N).fill(Infinity), KNEE = 0.5 * HEIGHT;
  const sec = (v) => ((Math.atan2(mesh.pos[v * 3], mesh.pos[v * 3 + 2]) / (2 * Math.PI)) * N + N) % N;
  for (let v = 0; v < mesh.pos.length / 3; v++) { const b = Math.floor(sec(v)); lo[b] = Math.min(lo[b], mesh.pos[v * 3 + 1]); }
  for (let b = 0; b < N; b++) if (!isFinite(lo[b])) lo[b] = 0;
  // The lowest of each sector and its neighbours (so nothing is pulled below the base), and never above the knee's 60%.
  const sm = lo.map((_, b) => Math.min(0.6 * KNEE, lo[(b + N - 1) % N], lo[b], lo[(b + 1) % N]));
  for (let v = 0; v < mesh.pos.length / 3; v++) {
    const s = sec(v), b0 = Math.floor(s), f = s - b0, l = Math.max(0, sm[b0] * (1 - f) + sm[(b0 + 1) % N] * f);
    const y = mesh.pos[v * 3 + 1];
    // Down to a little below the base, so it tucks in under the collar.
    const to = -0.04 * HEIGHT;
    if (l > 0.003 && y < KNEE) mesh.pos[v * 3 + 1] = Math.max(to, KNEE - (KNEE - y) * (KNEE - to) / (KNEE - l));
  }
  console.log("neck stretched down at the back by up to", Math.max(...sm).toFixed(3), "m");
}
// No whiskers: they are small loose strips, not joined to the head. Pieces (joined by shared positions) of fewer
// than 60 triangles go.
{
  const key = (v) => `${mesh.pos[v * 3].toFixed(5)},${mesh.pos[v * 3 + 1].toFixed(5)},${mesh.pos[v * 3 + 2].toFixed(5)}`;
  const weld = new Map(), id = [];
  for (let v = 0; v < mesh.pos.length / 3; v++) { const k = key(v); if (!weld.has(k)) weld.set(k, weld.size); id.push(weld.get(k)); }
  const up_ = Array.from({ length: weld.size }, (_, i) => i), find = (a) => { while (up_[a] !== a) a = up_[a] = up_[up_[a]]; return a; };
  for (let t = 0; t < mesh.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => find(id[mesh.idx[t + k]])); up_[b] = a; up_[find(c)] = find(a); }
  const size = new Map();
  for (let t = 0; t < mesh.idx.length; t += 3) { const r = find(id[mesh.idx[t]]); size.set(r, (size.get(r) ?? 0) + 1); }
  // Each piece's extent: a whisker is long and thin (an eye, also a small piece, is round and stays).
  const box = new Map();
  for (let v = 0; v < mesh.pos.length / 3; v++) {
    const r = find(id[v]), b = box.get(r) ?? [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], mesh.pos[v * 3 + k]); b[k + 3] = Math.max(b[k + 3], mesh.pos[v * 3 + k]); }
    box.set(r, b);
  }
  // Whiskers sprout from the muzzle, in front of the eyes (z over 0.12 m): small pieces (400 triangles or fewer) at
  // least 4.5 cm long, or tiny cards (60 or fewer) over 3 cm. The eyes and teeth are smaller, or further back.
  const whisker = (r) => {
    const b = box.get(r), n = size.get(r) ?? 0, d = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
    return n <= 400 && b[2] > 0.12 && (d >= 0.045 || (n <= 60 && d >= 0.03));
  };
  const kept = [];
  let dropped = 0;
  for (let t = 0; t < mesh.idx.length; t += 3) { if (whisker(find(id[mesh.idx[t]]))) { dropped++; continue; } kept.push(mesh.idx[t], mesh.idx[t + 1], mesh.idx[t + 2]); }
  mesh.idx = kept;
  console.log("whiskers dropped:", [...size.keys()].filter(whisker).length, "pieces,", dropped, "triangles; other small pieces kept:", [...size.keys()].filter((r) => size.get(r) <= 400 && !whisker(r)).length);
}
// Only the base colour; matt.
const m = g.json.materials[mat];
const sg = m.extensions?.KHR_materials_pbrSpecularGlossiness;
const baseTex = sg ? sg.diffuseTexture : m.pbrMetallicRoughness?.baseColorTexture;
g.json.materials[mat] = { name: m.name, doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: baseTex.index, texCoord: 0 }, metallicFactor: 0, roughnessFactor: 0.8 } };
// Only the uv set the base colour uses.
mesh.uvs = [mesh.uvs[baseTex.texCoord ?? 0]];
const soften = (bytes, mime) => {
  const tmp = join(tmpdir(), `head2-${process.pid}`), inF = `${tmp}.${mime === "image/png" ? "png" : "jpg"}`, outF = `${tmp}-out.jpg`;
  writeFileSync(inF, bytes);
  execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(dirname(fileURLToPath(import.meta.url)), "soften.ps1"), "-In", inF, "-Out", outF, "-Small", String(SOFT), "-Size", "1024"]);
  // RECOLOUR=1: then mid to dark grey with white specks (recolour.ps1), for the Vargr.
  if (process.env.RECOLOUR) {
    const grey = `${tmp}-grey.jpg`;
    execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(dirname(fileURLToPath(import.meta.url)), "recolour.ps1"), "-In", outF, "-Out", grey]);
    return { bytes: readFileSync(grey), mime: "image/jpeg" };
  }
  return { bytes: readFileSync(outF), mime: "image/jpeg" };
};
writeGlb(out, g, { ...mesh, name: "AnimalHead" }, mat, soften);
const ys = mesh.pos.filter((_, i) => i % 3 === 1), zs = mesh.pos.filter((_, i) => i % 3 === 2);
console.log(out.split(/[\\/]/).pop(), "verts", mesh.pos.length / 3, "tris", mesh.idx.length / 3, "y", Math.min(...ys).toFixed(3), Math.max(...ys).toFixed(3), "z", Math.min(...zs).toFixed(3), Math.max(...zs).toFixed(3), "bend", (ang * 180 / Math.PI).toFixed(0));
