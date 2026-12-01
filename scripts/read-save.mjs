#!/usr/bin/env node
/**
 * Read the game the TravellerOne app is playing, without touching it: `npm run save -- [options]`.
 *
 * The app keeps its game in Electron's localStorage, a LevelDB folder (%APPDATA%\TravellerOne\Local Storage\leveldb).
 * This copies that folder somewhere else first (the app may be running and holds it open; the original is never
 * written), reads the newest value of each key from the copy's tables and log, and writes them out:
 *
 * - traveller1.game.json, traveller1.ship.json, traveller1.crew.v3.json, traveller1.applicants.json: each key's
 *   value, pretty-printed;
 * - save.travellerone: the same as the app's own Save game file, which Settings → Load game takes (to play the
 *   game in a browser or a second copy of the app, say);
 * - a summary on the console: the date and place, the ship and her design, credits, fuel, the hold, anything under
 *   way, the HUD's notes, and the latest lines of the log.
 *
 * Options:
 *   --dir <folder>    the LevelDB folder to read (default: the app's own)
 *   --out <folder>    where to write the files (default: <temp>\travellerone-save)
 *   --log <n>         how many log lines to show (default 25; 0 for none)
 *   --grep <text>     only log lines containing this (case-insensitive)
 *   --get <path>      print one value from the game, by a dotted path (e.g. ship.loc, ship.hold, date)
 *   --quiet           write the files, print nothing but where they went
 *
 * The tables are compressed with Snappy, which is decoded here; nothing outside Node is needed.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const KEYS = ["traveller1.game", "traveller1.ship", "traveller1.crew.v3", "traveller1.applicants"];

// ---- Options --------------------------------------------------------------------------------------------------
const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
const flag = (name) => argv.includes(`--${name}`);
const appDir = join(process.env.APPDATA ?? join(process.env.HOME ?? "", ".config"), "TravellerOne", "Local Storage", "leveldb");
const dir = opt("dir", appDir);
const out = opt("out", join(tmpdir(), "travellerone-save"));
const logLines = Number(opt("log", "25"));
const grep = opt("grep", null);
const get = opt("get", null);
const quiet = flag("quiet");
if (!existsSync(dir)) { console.error(`No LevelDB folder at ${dir} (has the app been run? --dir to give another).`); process.exit(1); }

// ---- LevelDB, read-only, from a copy --------------------------------------------------------------------------
function varint(b, i) {
  let r = 0, s = 0;
  for (;;) { const c = b[i++]; r += (c & 0x7f) * 2 ** s; s += 7; if (c < 0x80) return [r, i]; }
}

/** Snappy's raw format (what LevelDB compresses its blocks with). */
function snappy(b) {
  let [n, i] = varint(b, 0);
  const out = Buffer.alloc(n);
  let o = 0;
  while (i < b.length) {
    const tag = b[i++], t = tag & 3;
    if (t === 0) {
      let len = tag >> 2;
      if (len >= 60) { const k = len - 59; len = b.readUIntLE(i, k); i += k; }
      len += 1;
      b.copy(out, o, i, i + len); o += len; i += len;
    } else {
      let len, off;
      if (t === 1) { len = ((tag >> 2) & 7) + 4; off = ((tag >> 5) << 8) | b[i++]; }
      else if (t === 2) { len = (tag >> 2) + 1; off = b.readUInt16LE(i); i += 2; }
      else { len = (tag >> 2) + 1; off = b.readUInt32LE(i); i += 4; }
      for (let k = 0; k < len; k++, o++) out[o] = out[o - off];
    }
  }
  return out;
}

function block(data, off, size) {
  const raw = data.subarray(off, off + size);
  return data[off + size] === 1 ? snappy(raw) : raw;
}

function* entries(b) {
  const restarts = b.readUInt32LE(b.length - 4), end = b.length - 4 - 4 * restarts;
  let i = 0, key = Buffer.alloc(0);
  while (i < end) {
    let shared, unshared, vlen;
    [shared, i] = varint(b, i); [unshared, i] = varint(b, i); [vlen, i] = varint(b, i);
    key = Buffer.concat([key.subarray(0, shared), b.subarray(i, i + unshared)]); i += unshared;
    yield [key, b.subarray(i, i + vlen)]; i += vlen;
  }
}

function* table(path) {
  const data = readFileSync(path), foot = data.subarray(data.length - 48);
  let i = 0, ioff, isize;
  [, i] = varint(foot, i); [, i] = varint(foot, i); [ioff, i] = varint(foot, i); [isize] = varint(foot, i);
  for (const [, handle] of entries(block(data, ioff, isize))) {
    const [o, j] = varint(handle, 0), [s] = varint(handle, j);
    yield* entries(block(data, o, s));
  }
}

function* logFile(path) {
  const data = readFileSync(path), recs = [];
  let cur = Buffer.alloc(0), i = 0;
  while (i + 7 <= data.length) {
    const left = 32768 - (i % 32768);
    if (left < 7) { i += left; continue; }
    const len = data.readUInt16LE(i + 4), type = data[i + 6], frag = data.subarray(i + 7, i + 7 + len);
    i += 7 + len;
    if (type === 1) recs.push(frag); else if (type === 2) cur = frag; else if (type === 3) cur = Buffer.concat([cur, frag]);
    else if (type === 4) { recs.push(Buffer.concat([cur, frag])); cur = Buffer.alloc(0); } else if (type === 0) break;
  }
  for (const r of recs) {
    const seq = Number(r.readBigUInt64LE(0));
    let j = 12;
    try {
      while (j < r.length) {
        const tag = r[j++];
        let kl, vl; [kl, j] = varint(r, j);
        const k = r.subarray(j, j + kl); j += kl;
        let v = null;
        if (tag === 1) { [vl, j] = varint(r, j); v = r.subarray(j, j + vl); j += vl; }
        yield [seq, k, v];
      }
    } catch { /* a torn record at the end */ }
  }
}

/** A localStorage value: a byte saying how it is encoded (0 UTF-16, 1 Latin-1), then the text. */
const text = (v) => (v[0] === 0 ? v.subarray(1).toString("utf16le") : v.subarray(1).toString("latin1"));

const copy = join(tmpdir(), `travellerone-leveldb-${process.pid}`);
rmSync(copy, { recursive: true, force: true });
mkdirSync(copy, { recursive: true });
for (const f of readdirSync(dir)) if (/\.(ldb|log)$/.test(f)) cpSync(join(dir, f), join(copy, f));

const newest = new Map();
const keep = (k, seq, v) => { const was = newest.get(k); if (!was || seq > was.seq) newest.set(k, { seq, v }); };
for (const f of readdirSync(copy)) {
  if (f.endsWith(".ldb")) for (const [k, v] of table(join(copy, f))) {
    const tail = k.subarray(k.length - 8), seq = Number(tail.readBigUInt64LE(0) >> 8n);
    keep(k.subarray(0, k.length - 8).toString("latin1"), seq, tail[0] === 1 ? v : null);
  }
}
for (const f of readdirSync(copy)) if (f.endsWith(".log")) for (const [seq, k, v] of logFile(join(copy, f))) keep(k.toString("latin1"), seq, v);
rmSync(copy, { recursive: true, force: true });

// ---- Out ------------------------------------------------------------------------------------------------------
mkdirSync(out, { recursive: true });
const data = {};
// Each page origin keeps its own localStorage (the built app's file://, the dev run's Vite address): the one given
// with --origin, else whichever wrote its game last.
const games = [...newest.entries()].filter(([k, x]) => k.endsWith("traveller1.game") && x.v).sort((a, b) => b[1].seq - a[1].seq);
const want = opt("origin", null);
const pick = (want ? games.find(([k]) => k.includes(want)) : games[0])?.[0];
const prefix = pick ? pick.slice(0, pick.length - "traveller1.game".length) : "";
if (flag("origins")) { for (const [k] of games) console.log(k.slice(0, k.length - "traveller1.game".length).replace(/[^\x20-\x7e]/g, "")); process.exit(0); }
for (const key of KEYS) {
  const hit = [...newest.entries()].find(([k, x]) => k === prefix + key && x.v);
  if (!hit) continue;
  data[key] = text(hit[1].v);
  let pretty = data[key];
  try { pretty = JSON.stringify(JSON.parse(data[key]), null, 1); } catch { /* not JSON: as it is */ }
  writeFileSync(join(out, `${key}.json`), pretty);
}
if (!data["traveller1.game"]) { console.error(`No game found in ${dir}.`); process.exit(1); }
writeFileSync(join(out, "save.travellerone"), JSON.stringify({ format: "travellerone-save", version: 1, savedAt: new Date().toISOString(), data }, null, 1));

const g = JSON.parse(data["traveller1.game"]);
if (get) {
  const v = get.split(".").reduce((o, k) => (o == null ? o : o[k]), g);
  console.log(typeof v === "string" ? v : JSON.stringify(v, null, 1));
  process.exit(0);
}
if (quiet) { console.log(out); process.exit(0); }

const s = g.ship ?? {};
let design = null, shipName = "";
try { const c = JSON.parse(data["traveller1.ship"] ?? "null"); if (c) { shipName = c.name; design = JSON.parse(c.design); } } catch { /* the default ship */ }
const crew = (() => { try { const c = JSON.parse(data["traveller1.crew.v3"] ?? "null"); return Array.isArray(c) ? c : c?.crew ?? []; } catch { return []; } })();
const hour = Math.floor(g.hour ?? 0), min = Math.floor(((g.hour ?? 0) - hour) * 60);
const lines = [
  `Written to ${out}`,
  `${g.date} ${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")} at hex ${g.at} · ${s.loc?.mode} ${s.loc?.body ?? ""}${s.loc?.site ? ` (${s.loc.site})` : ""}`,
  `Ship: ${shipName || "(default)"}${design ? `, ${design.name}, ${design.hull?.tons} t, TL${design.tl}` : ""} · credits Cr${(s.credits ?? 0).toLocaleString()} · fuel ${Math.round(s.fuel ?? 0)} t${s.unrefined ? ` (${Math.round(s.unrefined)} unrefined)` : ""} · crew ${crew.length}`,
  design?.weapons ? `Weapons: ${design.weapons.map((w) => w.kind === "turret" ? `${w.mount} turret (${(w.weapons ?? []).join(", ") || "empty"})` : w.kind === "barbette" ? `${w.weapon} barbette` : w.kind === "bay" ? `${w.size} ${w.weapon} bay` : w.kind).join("; ")}` : "",
  s.hold?.length ? `Hold: ${s.hold.map((l) => `${l.tons} t ${l.kind === "goods" ? l.name : l.kind}${l.hidden ? ` (${l.hidden})` : ""}`).join(", ")}` : "",
  s.trip ? `Under way to ${s.trip.to?.mode} ${s.trip.to?.body ?? ""} (${(s.trip.hours ?? 0).toFixed(1)} h${s.trip.escort ? ", keeping station" : ""})` : "",
  s.jump ? `In jump to ${s.jump.to}` : "",
  s.busy?.tasks?.length ? `Busy: ${s.busy.tasks.map((t) => `${t.label} (${t.hours.toFixed(1)} h)`).join(", ")}` : "",
  s.target ? `Targeted: ${s.target.name}${s.chase ? `, chase ${s.chase.stage}` : ""}` : "",
  s.combat ? `In a fight: ${s.combat.ships?.pirate?.name ?? "?"}, round ${s.combat.round}${s.combat.outcome ? `, ${s.combat.outcome}` : ""}` : "",
  s.event ? `Waiting on the captain: ${s.event.title}` : "",
  s.court ? `Before ${s.court.where}'s court` : "",
  s.hud?.length ? `HUD notes:\n  ${s.hud.join("\n  ")}` : "",
].filter(Boolean);
console.log(lines.join("\n"));
if (logLines > 0) {
  const log = (s.log ?? []).filter((l) => !grep || l.toLowerCase().includes(grep.toLowerCase())).slice(0, logLines);
  console.log(`Log${grep ? ` (lines with "${grep}")` : ""}, newest first:\n  ${log.join("\n  ")}`);
}
