#!/usr/bin/env node
// TravellerOne pilot: drives the released game for Claude through Chromium's remote debugging port, which the game
// opens only when started with --pilot (electron/main.cjs). No npm packages: Node 22+ has fetch and WebSocket.
//
// It reads what the game shows and clicks what a player could click, nothing else: the dev-only hooks (__game and
// the like) aren't in a release, and the save in localStorage is never read (the playtests' rule: decide only from
// what the game shows). See SKILL.md for the commands and the playbook.
//
// The terminal is either its own window (terminal.html, "TravellerOne - Terminal") or, with one monitor, an iframe
// (#overlay-frame) over the bridge (index.html), which may be closed. Both are found here.

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ---- Arguments ---------------------------------------------------------------------------------------------------

const BOOL = new Set(["yes", "hud", "all", "no-ff", "enter", "bridge", "help"]);
const flags = {};
const pos = [];
{
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    const s = a[i];
    if (s.startsWith("--")) {
      const eq = s.indexOf("=");
      const k = eq < 0 ? s.slice(2) : s.slice(2, eq);
      if (eq >= 0) flags[k] = s.slice(eq + 1);
      else if (BOOL.has(k)) flags[k] = true;
      else flags[k] = a[++i];
    } else pos.push(s);
  }
}
const PORT = Number(flags.port ?? process.env.TRAVELLERONE_PILOT_PORT ?? 9333);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (...t) => console.log(...t);
class Stop extends Error {}
const fail = (msg) => { throw new Stop(msg); };

// ---- Chrome DevTools Protocol ------------------------------------------------------------------------------------

class Cdp {
  static async open(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => {
      ws.onopen = res;
      ws.onerror = () => rej(new Error(`couldn't connect to ${url}`));
    });
    return new Cdp(ws);
  }
  constructor(ws) {
    this.ws = ws;
    this.n = 0;
    this.pending = new Map();
    this.handlers = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(typeof m.data === "string" ? m.data : Buffer.from(m.data).toString());
      if (d.id) {
        const p = this.pending.get(d.id);
        this.pending.delete(d.id);
        if (p) d.error ? p.rej(new Error(`${p.method}: ${d.error.message}`)) : p.res(d.result);
      } else for (const h of this.handlers) h(d.method, d.params ?? {});
    };
    ws.onclose = () => { for (const p of this.pending.values()) p.rej(new Error("the game closed the connection")); this.pending.clear(); };
  }
  send(method, params = {}) {
    const id = ++this.n;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((res, rej) => this.pending.set(id, { res, rej, method }));
  }
  on(h) { this.handlers.push(h); }
  close() { try { this.ws.close(); } catch { /* gone */ } }
}

/** The pages the game has open, or null if nothing answers on the port. */
async function targets() {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/list`, { signal: AbortSignal.timeout(3000) });
    return (await r.json()).filter((t) => t.type === "page" || t.type === "iframe");
  } catch {
    return null;
  }
}
const isBridge = (t) => t.type === "page" && (/\/index\.html(\?|#|$)/.test(t.url) || t.title === "TravellerOne - Bridge");
const isTermWin = (t) => t.type === "page" && /\/terminal\.html/.test(t.url) && !/embedded=1/.test(t.url);

/**
 * A page of the game: its session, and the script context to run in (the terminal's iframe, inside the bridge page,
 * has a context of its own). Window dialogs (confirm, alert) are answered here: a confirm is accepted only with --yes.
 */
class Page {
  constructor(cdp) {
    this.cdp = cdp;
    this.contexts = new Map(); // frameId -> the page world's context
    this.dialogs = [];
    cdp.on((m, p) => {
      if (m === "Runtime.executionContextCreated" && p.context.auxData?.isDefault) this.contexts.set(p.context.auxData.frameId, p.context.id);
      if (m === "Runtime.executionContextDestroyed") for (const [f, id] of this.contexts) if (id === p.executionContextId) this.contexts.delete(f);
      if (m === "Runtime.executionContextsCleared") this.contexts.clear();
      if (m === "Page.javascriptDialogOpening") {
        const accept = p.type === "alert" || (p.type !== "prompt" && !!flags.yes);
        this.dialogs.push({ type: p.type, message: p.message, accepted: accept });
        void cdp.send("Page.handleJavaScriptDialog", { accept }).catch(() => {});
      }
    });
  }
  static async open(t) {
    const pg = new Page(await Cdp.open(t.webSocketDebuggerUrl));
    pg.target = t;
    await pg.cdp.send("Page.enable");
    await pg.cdp.send("Runtime.enable");
    return pg;
  }
  /** The frame id of the main frame, and of the terminal's iframe if it is loaded here. */
  async frames() {
    const { frameTree } = await this.cdp.send("Page.getFrameTree");
    const child = (frameTree.childFrames ?? []).find((f) => /\/terminal\.html/.test(f.frame.url));
    return { main: frameTree.frame.id, terminal: child?.frame.id ?? null };
  }
  /** Run an expression (a function's source and its arguments) in a frame of this page; its value back. */
  async run(fn, args = [], frameId = null) {
    const expression = `(${fn})(...${JSON.stringify(args)})`;
    const params = { expression, returnByValue: true, awaitPromise: true, userGesture: true };
    if (frameId) {
      let id = this.contexts.get(frameId);
      for (let i = 0; !id && i < 40; i++) { await sleep(100); id = this.contexts.get(frameId); }
      if (!id) fail("The terminal's frame has no script context yet: try again in a moment.");
      params.contextId = id;
    }
    const r = await this.cdp.send("Runtime.evaluate", params);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  close() { this.cdp.close(); }
}

// ---- Finding the game and its terminal ---------------------------------------------------------------------------

const STATIONS = [
  { id: "astrogation", label: "Astrogation", key: "1" },
  { id: "piloting", label: "Piloting", key: "2" },
  { id: "comms", label: "Comms", key: "3" },
  { id: "gunnery", label: "Sensors", key: "4" },
  { id: "engineering", label: "Engineering", key: "5" },
  { id: "office", label: "Admin", key: "6" },
  { id: "settings", label: "Settings", key: "0" },
];
function stationOf(name) {
  const q = String(name ?? "").trim().toLowerCase();
  const s = STATIONS.find((x) => x.key === q || x.id === q || x.label.toLowerCase() === q || x.label.toLowerCase().startsWith(q) || (q === "weapons" && x.id === "gunnery") || (q === "office" && x.id === "office"));
  if (!s) fail(`No station "${name}": ${STATIONS.map((x) => `${x.label} (${x.key})`).join(", ")}.`);
  return s;
}

/** The bridge page and, where it is open, the terminal (its own window, or the bridge's overlay iframe). */
async function attach() {
  const list = await targets();
  if (!list) fail(`Nothing answers on 127.0.0.1:${PORT}. Start the game with: node pilot.mjs launch (it starts TravellerOne with --pilot).`);
  const bt = list.find(isBridge);
  if (!bt) fail("The game is up, but its bridge window isn't: wait a moment and try again.");
  const bridge = await Page.open(bt);
  const game = { bridge, term: null, termFrame: null, where: "closed" };
  const tw = list.find(isTermWin);
  if (tw) {
    game.term = await Page.open(tw);
    game.where = "window";
  } else {
    const open = await bridge.run(() => { const o = document.getElementById("overlay"); return !!o && !o.hidden; });
    const f = await bridge.frames();
    if (open && f.terminal) { game.term = bridge; game.termFrame = f.terminal; game.where = "overlay"; }
  }
  return game;
}
const closeAll = (g) => { g.bridge.close(); if (g.term && g.term !== g.bridge) g.term.close(); };
/** Run in the terminal page. */
const inTerm = (g, fn, args = []) => g.term.run(fn, args, g.termFrame);
/** The dialogs answered on the terminal's page while a command ran, said. */
function sayDialogs(g) {
  const all = [...g.bridge.dialogs, ...(g.term && g.term !== g.bridge ? g.term.dialogs : [])];
  for (const d of all) {
    say(`Dialog (${d.type}): ${d.message.replace(/\s+/g, " ")}`);
    say(d.accepted ? "  -> accepted" : d.type === "confirm" ? "  -> declined: nothing was done. Run the same command again with --yes to accept it." : "  -> dismissed");
  }
  g.bridge.dialogs.length = 0;
  if (g.term) g.term.dialogs.length = 0;
}

/** Wait until the terminal has drawn something other than its loading notes (or the new-game card or a dialog). */
async function termReady(g, ms = 45000) {
  const end = Date.now() + ms;
  let last = "";
  while (Date.now() < end) {
    try {
      const r = await inTerm(g, () => {
        if (document.readyState !== "complete") return { ok: false, text: "loading" };
        if (document.querySelector(".newgame, dialog[open]")) return { ok: true };
        const c = document.getElementById("content");
        const t = (c?.innerText ?? "").trim();
        const busy = /^(Reading the universe|Hiring the crew|Fetching|Asking travellermap|First run)/.test(t);
        return { ok: !!document.querySelector("#tabs button") && !busy, text: t.slice(0, 120) };
      });
      if (r.ok) return;
      last = r.text;
    } catch { /* the frame is between documents */ }
    await sleep(400);
  }
  say(`(The terminal is still busy: ${last})`);
}

/** Open the terminal at a station: its nav tab if it is open, else the station's key on the bridge, as a player would. */
async function openStation(g, st) {
  if (!g.term) {
    // Settings has no key on the bridge: open Astrogation first, then its tab.
    const key = st.key === "0" ? "1" : st.key;
    await g.bridge.run((k) => { window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); }, [key]);
    const end = Date.now() + 20000;
    while (Date.now() < end && !g.term) {
      await sleep(400);
      const list = await targets();
      const tw = list?.find(isTermWin);
      if (tw) { g.term = await Page.open(tw); g.where = "window"; break; }
      const open = await g.bridge.run(() => { const o = document.getElementById("overlay"); return !!o && !o.hidden; });
      const f = await g.bridge.frames();
      if (open && f.terminal) { g.term = g.bridge; g.termFrame = f.terminal; g.where = "overlay"; }
    }
    if (!g.term) fail("The terminal didn't open.");
    await sleep(600);
    await termReady(g);
    if (st.key !== "0") return;
  }
  const r = await inTerm(g, (id) => {
    const b = document.querySelector(`#tabs button[data-station="${id}"]`);
    if (!b) return "no tab";
    b.click();
    return "ok";
  }, [st.id]);
  if (r !== "ok") fail(`The terminal has no ${st.label} tab yet (still loading?).`);
  await sleep(500);
}
async function needTerm(g) {
  if (!g.term) fail("The terminal is closed. Open it with: node pilot.mjs station <name> (Piloting, Comms, ...).");
  await termReady(g, 15000);
}

// ---- What runs in the page ---------------------------------------------------------------------------------------
// Each is a function whose source is sent to the page; they share these helpers, put in front of each.

const HELPERS = String.raw`
  const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  const txt = (e) => (e?.innerText ?? e?.textContent ?? "").replace(/\s+/g, " ").trim();
  const labelOf = (b) => txt(b) || b.getAttribute("aria-label") || b.title || "";
  // Where a player's eyes are: a modal dialog if one is open (the rest is inert), else the new-game card, the Wait
  // until picker, the station's page and the header.
  const roots = () => {
    const modal = [...document.querySelectorAll("dialog[open]")].filter(vis);
    if (modal.length) return modal;
    return [document.querySelector(".newgame"), document.querySelector(".wp"), document.getElementById("content"), document.querySelector("header")].filter((e) => e && vis(e));
  };
  const ROWS = "tr, li, .route, .event, .msg, dd, fieldset, label";
  const rowText = (e) => { const r = e.closest(ROWS); const t = r && r !== e ? txt(r) : ""; return t && t !== labelOf(e) ? t : ""; };
  // The row a --row pattern names: the smallest visible row (table row, list item, route, notice) whose text matches.
  const rowsMatching = (rx) => {
    const re = new RegExp(rx, "i");
    const all = roots().flatMap((r) => [...r.querySelectorAll(ROWS + ", div, p")]).filter((e) => vis(e) && re.test(txt(e)));
    return all.filter((e) => !all.some((o) => o !== e && e.contains(o)));
  };
  const scopes = (rx) => (rx ? rowsMatching(rx) : roots());
  // A control's name: its own words in its label (not the options of a select inside it), else what it says of itself.
  const labelWords = (e) => { const l = e.labels?.[0]; return l ? [...l.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim() : ""; };
  const nameOf = (e) => e.getAttribute("aria-label") || labelWords(e) || e.placeholder || e.title || (e.labels?.[0] ? txt(e.labels[0]) : "");
  const ctlRow = (e) => { const r = e.closest("tr, li, .route"); return r ? txt(r) : ""; };
`;
const page = (body) => `(...args) => { ${HELPERS} return (${body})(...args); }`;

const P_STATUS = page(String.raw`() => {
  const t = (id) => document.getElementById(id);
  const cur = document.querySelector('#tabs button[aria-current="true"]');
  const sub = [...document.querySelectorAll("#content nav button.on, #content nav button[aria-current=true]")].map(txt);
  const events = [...document.querySelectorAll("#content .event")].filter(vis).map((e) => txt(e).slice(0, 300));
  const msgs = [...document.querySelectorAll("#content .msg")].filter(vis).map((e) => txt(e).replace(/ OK$/, ""));
  const dialog = [...document.querySelectorAll("dialog[open]")].filter(vis).map((e) => txt(e).slice(0, 200));
  return {
    ship: txt(t("shipname")), where: txt(t("where")), clock: txt(t("pause")), clockWhy: t("pause")?.title ?? "",
    pay: vis(t("paydue")) ? txt(t("paydue")) : "", station: cur ? txt(cur).replace(/\d$/, "") : "none",
    subtab: sub.join(", "), events, msgs, dialog, newgame: !!document.querySelector(".newgame"),
    standby: document.getElementById("content")?.classList.contains("standby") ? txt(t("content")) : "",
  };
}`);

/** The bridge HUD (its #where panel): every line, what is under way, and anything that needs the captain. */
const P_HUD = page(String.raw`() => {
  const w = document.getElementById("where");
  const loading = document.getElementById("loading"), note = document.querySelector(".universe-note");
  const out = { ready: !!w && !w.hidden, lines: [], notes: [], active: false, ffRunning: false, stop: "" };
  if (note && vis(note)) out.lines.push(txt(note));
  if (loading && vis(loading)) out.lines.push(txt(loading));
  if (!out.ready) return out;
  for (const el of w.children) {
    if (el.classList.contains("notes")) { out.notes = [...el.children].filter((c) => c.tagName !== "BUTTON").map(txt); continue; }
    const t = txt(el); if (t) out.lines.push(t);
  }
  // Under way: a trip, a jump or a task with its own fast-forward (or the stop button of one running), or a wait.
  out.active = !!w.querySelector(".trip #ff, .trip .ffk[data-end], .ffstop") || /Waiting until|In Jump Space/.test(txt(w));
  out.ffRunning = !!w.querySelector(".ffstop");
  const held = [...w.querySelectorAll(".pausebar")].map(txt).find((x) => /Clock held/.test(x));
  const red = [...w.querySelectorAll(".alert")].filter((a) => !a.classList.contains("yellow")).map(txt).find((x) => /Red alert|Combat training/.test(x));
  const notice = [...w.querySelectorAll(".pay")].map(txt).find((x) => /\u26A0|Fight over/.test(x));
  out.stop = red || held || notice || "";
  return out;
}`);

/** Press the HUD's fast-forward for what is under way (a trip or jump first, else the soonest task). */
const P_FF = page(String.raw`() => {
  const w = document.getElementById("where");
  const b = w?.querySelector(".trip #ff") ?? w?.querySelector(".trip .ffk[data-end]");
  if (!b || b.disabled) return "";
  b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }));
  return b.title || "fast-forward";
}`);

const P_READ = page(String.raw`(sel) => {
  // A select's options would all be read out: only the one chosen, in brackets.
  const text = (e) => {
    let t = e.innerText;
    for (const s of e.querySelectorAll("select")) { const all = s.innerText; if (all) t = t.replace(all, "[" + (s.selectedOptions[0]?.text ?? "") + "]"); }
    return t;
  };
  const parts = [];
  if (sel) for (const e of document.querySelectorAll(sel)) { if (vis(e)) parts.push(text(e)); }
  else for (const r of roots()) if (r.tagName !== "HEADER") parts.push(text(r));
  return parts.join("\n\n");
}`);

const P_BUTTONS = page(String.raw`(rx, rowRx, all) => {
  const re = rx ? new RegExp(rx, "i") : null;
  const out = [];
  for (const s of scopes(rowRx)) for (const b of s.querySelectorAll("button, summary")) {
    // The station tabs have their own command; a market row's "i" (where to buy and sell it) only with --all.
    if ((!all && !vis(b)) || b.closest("#tabs") || (!all && b.classList.contains("info"))) continue;
    const label = labelOf(b);
    if (re && !re.test(label) && !re.test(b.title || "")) continue;
    out.push({ label, disabled: !!b.disabled, why: b.disabled ? b.title || "" : "", tip: !b.disabled && b.title && b.title !== label ? b.title : "", row: rowText(b).slice(0, 90), inRow: !!b.closest("tr, li, .route"), summary: b.tagName === "SUMMARY", hidden: !vis(b) });
  }
  return out;
}`);

const P_CLICK = page(String.raw`(rx, rowRx, nth) => {
  const re = new RegExp(rx, "i");
  const cands = [];
  for (const s of scopes(rowRx)) for (const b of s.querySelectorAll("button, summary, [role=button]")) {
    if (vis(b) && (re.test(labelOf(b)) || (b.title && re.test(b.title)))) cands.push(b);
  }
  if (!cands.length && rowRx && !rx) return { none: true };
  const live = cands.filter((b) => !b.disabled);
  if (!live.length) return cands.length ? { disabled: labelOf(cands[0]), why: cands[0].title || "(no reason shown)" } : { none: true, count: 0 };
  const b = live[Math.min(Math.max(0, nth), live.length - 1)];
  const label = labelOf(b);
  b.click();
  return { clicked: label, of: live.length };
}`);

/** Click a row itself (a ship in Sensors' Traffic, a body in the Planet list, a yard's ship): the smallest match. */
const P_PICK = page(String.raw`(rx) => {
  const re = new RegExp(rx, "i");
  const rows = roots().flatMap((r) => [...r.querySelectorAll("tr, li, [data-body], .route")]).filter((e) => vis(e) && re.test(txt(e)));
  const best = rows.filter((e) => !rows.some((o) => o !== e && e.contains(o)))[0];
  if (!best) return "";
  best.click();
  return txt(best).slice(0, 120);
}`);

const P_CONTROLS = page(String.raw`(rx, rowRx) => {
  const re = rx ? new RegExp(rx, "i") : null;
  const out = [];
  for (const s of scopes(rowRx)) for (const e of s.querySelectorAll("input, select, textarea")) {
    if (!vis(e) || e.type === "hidden" || e.type === "file") continue;
    const desc = { id: e.id, type: e.tagName === "SELECT" ? "select" : e.type, name: nameOf(e).slice(0, 80), row: ctlRow(e).slice(0, 90) };
    if (e.type === "checkbox" || e.type === "radio") desc.value = e.checked ? "on" : "off";
    else if (e.tagName === "SELECT") desc.value = e.selectedOptions[0]?.text ?? "";
    else desc.value = e.value;
    if (e.type === "range" || e.type === "number") { desc.min = e.min; desc.max = e.max; desc.step = e.step; }
    if (e.tagName === "SELECT") desc.options = [...e.options].map((o) => (o.selected ? "*" : "") + o.text).slice(0, 40);
    if (e.disabled) desc.disabled = e.title || "disabled";
    if (re && !re.test([desc.id, desc.name, desc.row, e.name].join(" "))) continue;
    out.push(desc);
  }
  return out;
}`);

const P_SET = page(String.raw`(target, value, rowRx, enter) => {
  let el = null;
  const inScope = scopes(rowRx);
  if (!inScope.length) return { error: "no row matches " + rowRx };
  const ctl = inScope.flatMap((s) => [...s.querySelectorAll("input, select, textarea")]).filter((e) => vis(e) && e.type !== "hidden");
  if (!target) el = ctl.find((e) => e.type === "range") ?? ctl.find((e) => e.type === "number") ?? ctl[0];
  else {
    const id = target.replace(/^#/, "");
    el = ctl.find((e) => e.id === id || e.name === id);
    if (!el && /[#.\[:]/.test(target)) { try { el = ctl.find((e) => e.matches(target)); } catch { /* not a selector */ } }
    if (!el) {
      const re = new RegExp(target, "i");
      el = ctl.find((e) => re.test([e.getAttribute("aria-label"), e.placeholder, e.title, labelWords(e)].join(" ")));
    }
  }
  if (!el) return { error: "no control matches " + (target || "(the row's first)") };
  if (el.disabled) return { error: "that control is disabled: " + (el.title || "no reason shown") };
  const fire = (t) => el.dispatchEvent(new Event(t, { bubbles: true }));
  if (el.type === "checkbox" || el.type === "radio") {
    const want = /^(on|yes|true|1|check(ed)?)$/i.test(value);
    if (el.checked !== want) el.click();
    return { set: el.id || el.name || el.type, value: el.checked ? "on" : "off" };
  }
  if (el.tagName === "SELECT") {
    const re = new RegExp(value, "i");
    const o = [...el.options].find((x) => x.value === value || x.text === value) ?? [...el.options].find((x) => re.test(x.text));
    if (!o) return { error: "no option matches " + value + ": " + [...el.options].map((x) => x.text).slice(0, 30).join(" | ") };
    el.value = o.value; fire("input"); fire("change");
    return { set: el.id || el.getAttribute("aria-label") || "select", value: o.text };
  }
  el.focus();
  el.value = value; fire("input"); fire("change");
  if (enter) { el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); el.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true })); }
  el.blur();
  return { set: el.id || el.name || el.type, value: el.value, min: el.min, max: el.max };
}`);

/** What the panel says after an action: its message line, if any. */
const P_AFTER = page(String.raw`() => [...document.querySelectorAll("#content .msg, .newgame .loss, dialog[open] .err")].filter(vis).map((e) => txt(e).replace(/ OK$/, ""))`);

// ---- Commands ----------------------------------------------------------------------------------------------------

async function showStatus(g) {
  const hud = await g.bridge.run(P_HUD);
  if (g.term) {
    const s = await inTerm(g, P_STATUS);
    say(`Terminal: ${g.where === "window" ? "its own window" : "over the bridge"} · station ${s.station}${s.subtab ? ` · tab ${s.subtab}` : ""}`);
    if (s.ship || s.where) say(`${s.ship} · ${s.where}`);
    if (s.clock && !/Pause$/.test(s.clock)) say(`Clock: ${s.clock}${s.clockWhy ? ` (${s.clockWhy})` : ""}`);
    if (s.pay) say(`Due: ${s.pay}`);
    if (s.newgame) say("The new-game card is up: read, controls, then click 'Start the game'.");
    for (const d of s.dialog) say(`Dialog open: ${d}`);
    if (s.standby) say(`Panel: ${s.standby}`);
    for (const e of s.events) say(`Notice: ${e}`);
    for (const m of s.msgs) say(`Message: ${m}`);
  } else say("Terminal: closed (open a station: node pilot.mjs station Piloting)");
  if (hud.lines.length) say(`HUD:\n  ${hud.lines.join("\n  ")}`);
  if (hud.notes.length) say(`Last action:\n  ${hud.notes.join("\n  ")}`);
  if (hud.stop) say(`NEEDS THE CAPTAIN: ${hud.stop}`);
}

async function cmdLaunch() {
  if (await targets()) { say(`TravellerOne is already running with --pilot on port ${PORT}.`); return withGame(showStatus); }
  if (process.platform === "win32") {
    let running = "";
    try { running = execFileSync("tasklist", ["/FI", "IMAGENAME eq TravellerOne.exe", "/NH"], { encoding: "utf8" }); } catch { /* no tasklist */ }
    if (/TravellerOne\.exe/i.test(running)) fail("TravellerOne is running without --pilot. Save if you like, close it, then run launch again.");
  }
  const exe = findExe();
  if (!exe) fail("Couldn't find TravellerOne.exe. Give its path: node pilot.mjs launch --exe \"C:\\path\\to\\TravellerOne.exe\" (or set TRAVELLERONE_EXE).");
  const args = [...(flags.app ? [flags.app] : []), PORT === 9333 ? "--pilot" : `--pilot=${PORT}`];
  say(`Starting ${exe} ${args.join(" ")}`);
  const child = spawn(exe, args, { detached: true, stdio: "ignore", windowsHide: false });
  child.unref();
  const end = Date.now() + 90000;
  while (Date.now() < end) {
    await sleep(1000);
    const list = await targets();
    if (list?.some(isBridge)) break;
  }
  if (!(await targets())?.some(isBridge)) fail("The game didn't open its port within 90 seconds. Is another copy running, or did it fail to start?");
  // The bridge first, then the terminal (a first run fetches the sector, which takes a while).
  const g = await attach();
  try {
    const until = Date.now() + 60000;
    while (Date.now() < until) {
      const hud = await g.bridge.run(P_HUD);
      if (hud.ready || hud.lines.some((l) => /terminal/i.test(l))) break;
      if (!g.term) { const again = await attach(); closeAll(g); Object.assign(g, again); }
      if (g.term) break;
      await sleep(1000);
    }
    if (g.term) await termReady(g, 60000);
    await showStatus(g);
  } finally { closeAll(g); }
}

function findExe() {
  const cands = [];
  if (flags.exe) cands.push(flags.exe);
  if (process.env.TRAVELLERONE_EXE) cands.push(process.env.TRAVELLERONE_EXE);
  // Shipped with the game: <install>\resources\skill\travellerone-pilot\pilot.mjs.
  const here = path.dirname(fileURLToPath(import.meta.url));
  cands.push(path.resolve(here, "..", "..", "..", "TravellerOne.exe"));
  const local = process.env.LOCALAPPDATA, pf = process.env.ProgramFiles, pf86 = process.env["ProgramFiles(x86)"];
  if (local) cands.push(path.join(local, "Programs", "TravellerOne", "TravellerOne.exe"), path.join(local, "Programs", "traveller-one", "TravellerOne.exe"));
  if (pf) cands.push(path.join(pf, "TravellerOne", "TravellerOne.exe"));
  if (pf86) cands.push(path.join(pf86, "TravellerOne", "TravellerOne.exe"));
  for (const c of cands) if (c && fs.existsSync(c)) return c;
  // The portable build, wherever it was downloaded to: the newest.
  const home = os.homedir();
  const port = [];
  for (const d of [path.join(home, "Downloads"), path.join(home, "Desktop"), path.join(home, "Documents")]) {
    try { for (const f of fs.readdirSync(d)) if (/^TravellerOne-Portable-.*\.exe$/i.test(f)) port.push(path.join(d, f)); } catch { /* no folder */ }
  }
  port.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return port[0] ?? null;
}

async function withGame(fn) {
  const g = await attach();
  try { return await fn(g); } finally { sayDialogs(g); closeAll(g); }
}

async function cmdStation(name) {
  const st = stationOf(name);
  await withGame(async (g) => {
    await openStation(g, st);
    if (st.key === "0" && g.term) await inTerm(g, () => document.querySelector('#tabs button[data-station="settings"]')?.click());
    await sleep(300);
    await showStatus(g);
  });
}

async function cmdTab(name) {
  if (!name) fail("Which tab? e.g. node pilot.mjs tab Market");
  await withGame(async (g) => {
    await needTerm(g);
    const r = await inTerm(g, page(String.raw`(name) => {
      const q = name.toLowerCase();
      const tabs = [...document.querySelectorAll("#content nav button")].filter(vis);
      const b = tabs.find((x) => labelOf(x).toLowerCase() === q) ?? tabs.find((x) => labelOf(x).toLowerCase().startsWith(q));
      if (!b) return { none: tabs.map(labelOf) };
      b.click();
      return { ok: labelOf(b) };
    }`), [name]);
    if (r.none) fail(`No tab "${name}" here. Tabs: ${r.none.join(", ") || "none"}.`);
    say(`Tab: ${r.ok}`);
    await sleep(500);
  });
}

async function cmdRead(sel) {
  await withGame(async (g) => {
    await needTerm(g);
    let t = await inTerm(g, P_READ, [sel ?? ""]);
    t = t.split("\n").map((l) => l.replace(/[ \t]+$/, "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    const max = Number(flags.max ?? 15000);
    if (t.length > max) t = `${t.slice(0, max)}\n... (${t.length - max} more characters: --max ${t.length}, or read a selector such as "aside" or "section")`;
    say(t || "(nothing shown)");
  });
}

async function cmdButtons(rx) {
  await withGame(async (g) => {
    const list = flags.hud ? await g.bridge.run(page(String.raw`() => [...document.querySelectorAll("#where button")].filter(vis).map((b) => ({ label: labelOf(b) + (b.title && b.title !== labelOf(b) ? " [" + b.title + "]" : ""), disabled: !!b.disabled, why: "", tip: "", row: txt(b.parentElement).slice(0, 90) }))`))
      : (await needTerm(g), await inTerm(g, P_BUTTONS, [rx ?? "", flags.row ?? "", !!flags.all]));
    if (!list.length) { say("No buttons."); return; }
    const counts = {};
    for (const b of list) counts[b.label] = (counts[b.label] ?? 0) + 1;
    list.forEach((b, i) => {
      // Which row a button belongs to, where its words don't say (Buy, Sell, Board, Load in a table).
      const row = b.row && (b.inRow || counts[b.label] > 1 || b.label.length < 12) ? `   <- ${b.row.slice(0, 60)}` : "";
      const state = b.disabled ? ` (disabled: ${b.why || "no reason shown"})` : b.tip ? ` [${b.tip}]` : "";
      say(`${String(i).padStart(2)} ${b.summary ? "(folded) " : ""}${b.hidden ? "(hidden) " : ""}${b.label}${state}${row}`);
    });
  });
}

async function cmdClick(rx) {
  if (rx === undefined && !flags.row) fail("Click what? e.g. node pilot.mjs click \"^Land at\"");
  await withGame(async (g) => {
    let r;
    if (flags.hud) {
      r = await g.bridge.run(page(String.raw`(rx, nth) => {
        const re = new RegExp(rx, "i");
        const live = [...document.querySelectorAll("#where button")].filter((b) => vis(b) && !b.disabled && (re.test(labelOf(b)) || re.test(b.title || "")));
        const b = live[Math.min(nth, live.length - 1)];
        if (!b) return { none: true };
        b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }));
        return { clicked: labelOf(b) + (b.title ? " [" + b.title + "]" : "") };
      }`), [rx ?? "", Number(flags.nth ?? 0)]);
    } else {
      await needTerm(g);
      r = await inTerm(g, P_CLICK, [rx ?? "", flags.row ?? "", Number(flags.nth ?? 0)]);
    }
    if (r.none) fail(`No visible button matches /${rx ?? ""}/${flags.row ? ` in a row matching /${flags.row}/` : ""}. Try: node pilot.mjs buttons`);
    if (r.disabled) { say(`"${r.disabled}" is disabled: ${r.why}`); return; }
    say(`Clicked: ${r.clicked}${r.of > 1 ? ` (1 of ${r.of} that match: --nth picks another)` : ""}`);
    await sleep(Number(flags.wait ?? 800));
    if (g.term) {
      try { for (const m of await inTerm(g, P_AFTER)) say(`Message: ${m}`); } catch { /* reloading */ }
    }
    const hud = await g.bridge.run(P_HUD).catch(() => null);
    if (hud?.notes.length) say(`Last action:\n  ${hud.notes.join("\n  ")}`);
    if (hud?.stop) say(`NEEDS THE CAPTAIN: ${hud.stop}`);
    if (hud?.active) say("Under way: node pilot.mjs wait");
  });
}

async function cmdPick(rx) {
  if (!rx) fail("Pick which row? e.g. node pilot.mjs pick \"Free Trader\"");
  await withGame(async (g) => {
    await needTerm(g);
    const r = await inTerm(g, P_PICK, [rx]);
    if (!r) fail(`No row matches /${rx}/.`);
    say(`Picked: ${r}`);
    await sleep(600);
  });
}

async function cmdControls(rx) {
  await withGame(async (g) => {
    await needTerm(g);
    const list = await inTerm(g, P_CONTROLS, [rx ?? "", flags.row ?? ""]);
    if (!list.length) { say("No controls."); return; }
    for (const c of list) {
      const range = c.min !== undefined && c.min !== "" ? ` (${c.min} to ${c.max}${c.step && c.step !== "1" ? `, step ${c.step}` : ""})` : "";
      say(`${c.id ? `#${c.id} ` : ""}${c.type} "${c.name}" = ${c.value}${range}${c.disabled ? ` (disabled: ${c.disabled})` : ""}${c.row ? `   <- ${c.row}` : ""}`);
      if (c.options) say(`    options: ${c.options.join(" | ")}`);
    }
  });
}

async function cmdSet(target, value) {
  // With --row the target may be left out: "set 5 --row Luxury" sets that row's slider.
  if (value === undefined && flags.row) { value = target; target = ""; }
  if (value === undefined) fail("Set what to what? e.g. node pilot.mjs set ng-credits 100000, or set 5 --row \"^Luxury Goods\"");
  await withGame(async (g) => {
    await needTerm(g);
    const r = await inTerm(g, P_SET, [target ?? "", String(value), flags.row ?? "", !!flags.enter]);
    if (r.error) fail(r.error);
    say(`Set ${r.set} = ${r.value}${r.max ? ` (${r.min} to ${r.max})` : ""}`);
    await sleep(400);
    for (const m of await inTerm(g, P_AFTER)) say(`Message: ${m}`);
  });
}

async function cmdLog(n) {
  const count = Number(n ?? 15);
  await withGame(async (g) => {
    if (!g.term) await openStation(g, stationOf("Admin"));
    const before = (await inTerm(g, P_STATUS)).station;
    await openStation(g, stationOf("Admin"));
    await inTerm(g, () => document.querySelector('#content nav button[data-otab="log"]')?.click());
    await sleep(500);
    const lines = await inTerm(g, (k, grep) => {
      const re = grep ? new RegExp(grep, "i") : null;
      return [...document.querySelectorAll("#logbody ol.log li")].map((l) => l.innerText.replace(/\s+/g, " ").trim()).filter((l) => !re || re.test(l)).slice(0, k);
    }, [count, flags.grep ?? ""]);
    say(lines.length ? `Ship's log, newest first:\n${lines.join("\n")}` : "Nothing in the log.");
    const back = STATIONS.find((s) => s.label.toLowerCase() === before.toLowerCase());
    if (back && back.label !== "Admin") await openStation(g, back);
  });
}

async function cmdWait() {
  const max = Number(flags.max ?? 300) * 1000, ff = !flags["no-ff"];
  await withGame(async (g) => {
    const t0 = Date.now();
    let quiet = 0, pressed = 0, hud = null;
    for (;;) {
      hud = await g.bridge.run(P_HUD).catch(() => null);
      if (!hud) { await sleep(500); continue; }
      if (hud.stop) break;
      if (!hud.active) { if (++quiet >= 3) break; } else quiet = 0;
      if (hud.active && ff && !hud.ffRunning && Date.now() - pressed > 2500) {
        const what = await g.bridge.run(P_FF).catch(() => "");
        if (what) say(`Fast-forward: ${what}`);
        pressed = Date.now();
      }
      if (Date.now() - t0 > max) { say(`Still under way after ${Math.round(max / 1000)} s (--max to wait longer).`); break; }
      await sleep(500);
    }
    say(`Waited ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
    if (g.term) await termReady(g, 10000).catch(() => {});
    await showStatus(g);
  });
}

async function cmdKey(k) {
  if (!k) fail("Which key? e.g. node pilot.mjs key f");
  await withGame(async (g) => {
    const run = flags.bridge || !g.term ? (fn, a) => g.bridge.run(fn, a) : (fn, a) => inTerm(g, fn, a);
    await run((key) => { window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); }, [k]);
    say(`Pressed ${k}${flags.bridge || !g.term ? " on the bridge" : " on the terminal"}.`);
    await sleep(600);
  });
}

/** The page that holds the terminal (or the bridge): a picture of it, its pixels the same as clickat's. */
async function cmdShot(file) {
  await withGame(async (g) => {
    const pg = flags.bridge || !g.term ? g.bridge : g.term;
    const { w, h, dpr } = await pg.run(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio }));
    const r = await pg.cdp.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: w, height: h, scale: 1 / dpr } });
    const out = path.resolve(file ?? path.join(os.tmpdir(), `travellerone-${Date.now()}.png`));
    fs.writeFileSync(out, Buffer.from(r.data, "base64"));
    say(`Saved ${out} (${w} x ${h}; clickat takes these pixels${pg === g.bridge && g.where === "overlay" ? ", the terminal over the bridge" : ""}).`);
  });
}

async function cmdClickAt(x, y) {
  const X = Number(x), Y = Number(y);
  if (!Number.isFinite(X) || !Number.isFinite(Y)) fail("clickat x y: the pixels in a picture from shot.");
  await withGame(async (g) => {
    const pg = flags.bridge || !g.term ? g.bridge : g.term;
    const ev = (type, extra = {}) => pg.cdp.send("Input.dispatchMouseEvent", { type, x: X, y: Y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1, ...extra });
    await ev("mouseMoved", { button: "none" });
    await sleep(60);
    await ev("mousePressed");
    await sleep(60);
    await ev("mouseReleased");
    say(`Clicked at ${X}, ${Y}.`);
    await sleep(700);
  });
}

async function cmdQuit() {
  const list = await targets();
  if (!list) { say("TravellerOne isn't running with --pilot."); return; }
  const r = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((x) => x.json());
  const b = await Cdp.open(r.webSocketDebuggerUrl);
  await b.send("Browser.close").catch(() => {});
  b.close();
  say("Asked the game to close.");
}

const HELP = `TravellerOne pilot: play the released game through its --pilot port (default 9333; --port N).
  launch [--exe path]        start TravellerOne.exe with --pilot and wait for it
  status                     the header (ship, place, date, credits), the clock, the HUD, notices
  station <name|key>         open a station: Astrogation 1, Piloting 2, Comms 3, Sensors 4, Engineering 5, Admin 6, Settings 0
  tab <name>                 a tab within the station (Market, Freight and mail, Belt, Traffic, Ship's log...)
  read [css]                 the panel's text (or of a selector such as aside, section) [--max N]
  buttons [regex]            visible buttons, disabled ones with why [--row regex] [--all] [--hud]
  click <regex>              click the first enabled match [--row regex] [--nth N] [--hud] [--yes]
  pick <regex>               click a row itself (a ship in Traffic, a body in Planet, a yard's ship)
  controls [regex]           inputs, sliders, selects, checkboxes with their values [--row regex]
  set <target> <value>       set one: #id, a label regex or CSS; on/off for boxes; option text for selects
                             [--row regex] (target may then be left out: the row's slider) [--enter]
  log [n]                    the ship's log, newest first [--grep regex]
  wait                       until the clock stops: a trip, jump or task done, or something needs the captain
                             (presses the HUD's fast-forward on the way; --no-ff, --max seconds, default 300)
  key <k>                    press a key in the terminal (f fast-forward, p pause) [--bridge]
  shot [file.png]            a picture of the terminal's page, for the system map (canvas) [--bridge]
  clickat <x> <y>            click at a picture's pixels (bodies on the Piloting map) [--yes]
  quit                       close the game
Window confirm dialogs are declined and their text shown; add --yes to accept them.`;

const COMMANDS = {
  launch: cmdLaunch, status: () => withGame(showStatus), station: cmdStation, tab: cmdTab, read: cmdRead, buttons: cmdButtons,
  click: cmdClick, pick: cmdPick, controls: cmdControls, set: cmdSet, log: cmdLog, wait: cmdWait, key: cmdKey, shot: cmdShot,
  clickat: cmdClickAt, quit: cmdQuit,
};

const [cmd, ...rest] = pos;
if (!cmd || flags.help || !COMMANDS[cmd]) {
  say(HELP);
  process.exit(cmd && !COMMANDS[cmd] ? 1 : 0);
}
try {
  await COMMANDS[cmd](...rest);
  process.exit(0);
} catch (err) {
  console.error(err instanceof Stop ? err.message : `Error: ${err?.stack ?? err}`);
  process.exit(1);
}
