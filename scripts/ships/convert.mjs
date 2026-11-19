// Quaternius's Ultimate Spaceships (CC0) for the bridge: each ship's .gltf (one mesh, its texture embedded) made a
// .glb with the texture's detail brought down to the painted look of the rest (scripts/heads/soften.ps1, 160 px
// up to 512, a JPEG). The geometry is left as it is.
//   node scripts/ships/convert.mjs <folder with Name/Name.gltf> <out folder> Name...
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [, , src, out, ...names] = process.argv;
const soften = join(dirname(fileURLToPath(import.meta.url)), "..", "heads", "soften.ps1");

for (const name of names) {
  const j = JSON.parse(readFileSync(join(src, name, `${name}.gltf`), "utf8"));
  const bin = Buffer.from(j.buffers[0].uri.split(",")[1], "base64");
  // Each buffer view's bytes; the image's replaced with the softened JPEG.
  const views = j.bufferViews.map((v) => bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
  for (const img of j.images ?? []) {
    const tmp = join(tmpdir(), `ship-${process.pid}-${name}`);
    writeFileSync(`${tmp}.png`, views[img.bufferView]);
    execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", soften, "-In", `${tmp}.png`, "-Out", `${tmp}.jpg`, "-Small", "160", "-Size", "512"]);
    views[img.bufferView] = readFileSync(`${tmp}.jpg`);
    img.mimeType = "image/jpeg";
    delete img.name;
  }
  // Laid out again, each view on a 4-byte boundary.
  const parts = [];
  let off = 0;
  j.bufferViews.forEach((v, i) => {
    const pad = (4 - (off % 4)) % 4;
    if (pad) { parts.push(Buffer.alloc(pad)); off += pad; }
    v.byteOffset = off; v.byteLength = views[i].length;
    parts.push(views[i]); off += views[i].length;
  });
  j.buffers = [{ byteLength: off }];
  for (const m of j.materials ?? []) { if (m.pbrMetallicRoughness) m.pbrMetallicRoughness.roughnessFactor = 0.75; }
  let js = Buffer.from(JSON.stringify(j));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  let b = Buffer.concat(parts);
  b = Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
  const h = Buffer.alloc(12); h.write("glTF", 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + b.length, 8);
  const h1 = Buffer.alloc(8); h1.writeUInt32LE(js.length, 0); h1.write("JSON", 4);
  const h2 = Buffer.alloc(8); h2.writeUInt32LE(b.length, 0); h2.write("BIN\0", 4);
  const file = join(out, `Ship_${name}.glb`);
  writeFileSync(file, Buffer.concat([h, h1, js, h2, b]));
  console.log(file, (12 + 16 + js.length + b.length) / 1024 | 0, "KB");
}
