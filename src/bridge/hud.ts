/**
 * The bridge's HUD: where the ship is and when, what she is busy with, what is owed, and what the crew's checks made of
 * the last action, with its buttons.
 */
import { routeStopsOf, ROUTE_TARGET_KEY } from "../shared/route";
import { rumourHud } from "../shared/patrons";
import { gameNow } from "../shared/clock";
import { type StationId, type UpdateInfo } from "../shared/stations";
import { type Outside } from "./outside";
import { stoppedHere } from "./ping";
import { mortgageDueNow, mortgageState, payMortgage } from "../shared/mortgage";
import { type Universe, subsectorOfWorld } from "../shared/universe";
import { payState, payCrew, readPayroll, owedText } from "../shared/payroll";
import { maintState, payMaintenance, overhauling, OVERHAUL_NOTICE_DAYS } from "../shared/upkeep";
import { marqueWait } from "../shared/marque";
import { hoursText } from "../shared/rules";
import { LURKING } from "../shared/lurk";
import { backgroundLeft, ffReaches, waitForBackground, tasksLeft, endTaskNow, fastForwardTo, refiningHours, waitForRefining, WAIT_REFINING, setPaused, fastForwarding, stopFastForward, withHud, HULL_LOSS, loanParked } from "../shared/game";
import { writeGame, whenOf, later, now, jumpProgress, jumpRemainingMs, type GameState } from "../shared/game";
import { describe, destination, manoeuvre, progress, speedKms, phaseOf, fastForwardTrip } from "../shared/travel";
import { openWaitPicker, carryOnWaiting, dropWait, whenText as waitWhen } from "../shared/waituntil";
import { BAND_NAME } from "../shared/combat/ships";
import { sosHud } from "../shared/sos";
import { dayOf } from "../shared/calendar";
import { JUMP_STYLES } from "./jumpspace";
import { readSettings, paceMs } from "../shared/settings";
import { plainRolls } from "../shared/plainroll";
import { where } from "./page";
import { openStation } from "./windows";

/** The Settings tab's "Show the rolls on the HUD": off, the HUD gives each check's outcome without its dice. */
let hudRolls = readSettings().hudRolls;
export const setHudRolls = (on: boolean): void => { hudRolls = on; };
/** A later release on GitHub, found at start-up (Settings, Updates): on the HUD until dismissed. */
let update: UpdateInfo | null = null;
/** The download pressed: how to install it shown under the notice (the user's, 5 December 2026), until it is dismissed. */
let updateSteps = false;

/**
 * How to put the new version in place once it has downloaded. The game must be closed first (the installer can't
 * replace files it holds open), and the file isn't code-signed, so Windows SmartScreen stops it as a download from the
 * internet: More info, then Run anyway, or Unblock in the file's Properties. Saved games and settings are kept apart
 * from the program, in Electron's own folder, so neither way loses them.
 */
function updateStepsHtml(u: UpdateInfo): string {
  const file = `TravellerOne-${u.portable ? "Portable" : "Setup"}-${u.version}.exe`;
  const steps = u.portable
    ? [`When ${file} has downloaded, quit TravellerOne: close both windows.`,
      `Put ${file} where this copy's .exe is, and run it in its place (the old one can be deleted).`]
    : [`When ${file} has downloaded, quit TravellerOne: close both windows, and check Task Manager shows none still running.`,
      `Run ${file} from your Downloads folder.`];
  steps.push(`If Windows says "Windows protected your PC", click More info, then Run anyway. With no Run anyway: right-click the file, choose Properties, tick Unblock, press OK and run it again. Windows warns because the file isn't code-signed.`,
    "Your saved game, crew and settings are kept: they're stored apart from the program.");
  return `<ol class="updsteps">${steps.map((s) => `<li>${s}</li>`).join("")}</ol>`;
}

export interface Hud {
  showWhere(g: GameState): void;
  /** A later release on GitHub (Settings, Updates): asked once, at start-up; shown at once, paused or not. */
  checkForUpdate(): void;
}

/** `latest`: the game as it is now; `sensorCount`: how many ships the sensors hold. */
export function buildHud(u: Universe, systemFor: Outside["systemFor"], latest: () => GameState, sensorCount: () => number): Hud {
  // The bridge HUD: which system, where in it, and when; under way, the
  // destination, speed, ETA and time to go, with a fast-forward.
  const hms = (hours: number) => {
    const sec = Math.max(0, Math.round(hours * 3600));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
    return `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`;
  };
  const showWhere = (g: GameState) => {
    const w = u.byHex.get(g.at);
    if (!w) return;
    // A fast-forward under way: its button becomes a stop button (a second press stops it).
    const ffing = fastForwarding(g);
    const stopBtn = `<button type="button" class="ffstop" title="Stop the fast-forward: back to real time"><span class="sq"></span></button>`;
    const s = systemFor(g);
    const t = g.ship.trip;
    let body = `<div>${describe(g.ship.loc, s.bodies)}</div><div class="when">${whenOf(g)}</div>`;
    const j = g.ship.jump;
    if (j) {
      const to = u.byHex.get(j.to);
      body = `<div>In Jump Space · to ${to?.name ?? j.to}${j.aim ? `, ${j.aim}` : ""}</div><div class="when">${whenOf(g)}</div>
        <div class="trip">${JUMP_STYLES[j.style]} · ETA ${whenOf(later(g, j.hours))}</div>
        <div class="trip">Emerging in <b>${hms(j.hours * (1 - jumpProgress(j)))}</b>
          ${ffing.jump ? stopBtn : `<button type="button" id="ff" title="Fast-forward to emerging">&#x23E9;</button>`}</div>`;
    }
    if (t) {
      const p = progress(t);
      const kms = speedKms(t, p);
      const local = manoeuvre(t, s.bodies);
      // Keeping station on a ship we're chasing (chase.ts): it lasts until she leaves (or a day), not an arrival of ours.
      const tg = t.escort ? g.ship.target : undefined, her = tg ? `the ${tg.name}` : "her";
      const until = !t.escort ? "" : tg?.track.end.kind === "jump" ? "She jumps out" : tg?.track.end.kind === "dock" ? "She docks" : tg?.track.end.kind === "land" ? "She lands" : "Station kept until";
      // Her leaving if the station is kept to the end of her course; otherwise a day's station-keeping, then on again.
      const ends = !t.escort ? "" : tg && Math.abs(tg.track.end.at - (t.escort.t0 + t.hours)) < 0.01 ? until : "Station kept until";
      const title = t.escort ? (t.escort.off1 && p < 1 ? `Closing in on ${her}` : `Keeping station on ${her}`) : local ?? `Under way to ${destination(t.to, s.bodies)}`;
      body = `<div>${title}${t.berthHold ? ` · holding for a berth (${t.berthHold} h)` : ""}</div>
        <div class="when">${whenOf(g)}</div>
        <div class="trip">${local && !t.escort ? "manoeuvring thrusters" : `${kms < 10 ? kms.toFixed(2) : kms.toFixed(1)} km/s · ${phaseOf(t, p)}`}</div>
        <div class="trip">${ends || "ETA"} ${whenOf(later(g, t.hours))} · <b>${hms(t.hours * (1 - p))}</b> to go
          ${ffing.trip ? stopBtn : `<button type="button" id="ff" title="Fast-forward to arrival">&#x23E9;</button>`}</div>`;
    }
    // Everything the ship is busy with, soonest done first, each with a fast-forward to its end. While one runs, the
    // stop button stands on those it skips through (up to the one picked); those after keep their fast-forward.
    if (g.ship.busy) {
      // Lying in wait (lurk.ts) can be stopped outright: the clock stays where it has got to.
      body += tasksLeft(g.ship.busy).filter((k) => !k.waiting).map((k) => `<div class="trip">${k.label} · <b>${hms(k.left)}</b> to go
        ${k.label === LURKING ? `<button type="button" id="lurkstop" class="lurkstop" title="Stop lying in wait">Stop</button>` : ""}
        ${ffing.busy && k.end <= (g.ship.busy!.ffUntil ?? Infinity) + 1e-6 ? stopBtn : `<button type="button" class="ffk" data-end="${k.end}" title="Fast-forward to the end of this">&#x23E9;</button>`}</div>`).join("");
    }
    // Background work (game.ts Background: prospecting for a belt field): how long to go, and a fast-forward to its
    // end (never done of itself), the stop button while it runs; not under way or in Jump Space, whose own
    // fast-forward does it.
    // Its time up but held back by work at the field (game.ts heldByWork): it ends when that does.
    body += backgroundLeft(g).map((k) => k.left <= 1e-6 ? `<div class="trip">${k.label} · done when the work at the field ends</div>`
      : `<div class="trip">${k.label} · <b>${hms(k.left)}</b> to go
        ${t || j ? "" : ffReaches(g, k.until) ? stopBtn : `<button type="button" class="ffk" data-until="${k.until}" title="Fast-forward to the end of this">&#x23E9;</button>`}</div>`).join("");
    // Stranded (sos.ts): the rescue, with a fast-forward to its next step, and a warning if the plant's fuel runs out
    // before she comes; the power out, in red.
    const sh = sosHud(g);
    if (sh) {
      const s = g.ship.sos!, until = dayOf(s.aboard ? s.due : s.alongside) * 24;
      body += `<div class="trip">${sh.line}
        ${t || j ? "" : ffReaches(g, until) ? stopBtn : `<button type="button" class="ffk" data-until="${until}" title="Fast-forward to it">&#x23E9;</button>`}</div>`;
      if (sh.warn) body += `<div class="alert">&#x26A0; ${sh.warn}</div>`;
    }
    if (g.ship.powerOut) body += `<div class="alert">Power out since ${g.ship.powerOut.since} · everyone aboard takes 1D damage a day${g.ship.sos && !g.ship.sos.aboard ? ` until the ${g.ship.sos.rescuer} comes` : ""}</div>`;
    // Waiting until a date and time (waituntil.ts): where it is going; stopped short, the offer to carry on.
    const wt = g.ship.wait;
    if (wt?.on) body += `<div class="trip">Waiting until <b>${waitWhen(g, wt.until)}</b>, then pausing</div>`;
    else if (wt && !(g.ship.combat && !g.ship.combat.outcome)) body += `<div class="pay">The wait until <b>${waitWhen(g, wt.until)}</b> stopped short
        <button type="button" id="waiton" title="Fast-forward on to the time, then pause">Carry on waiting</button>
        <button type="button" id="waitx" title="Forget it">&#x2715;</button></div>`;
    // The processor refining unrefined fuel, on its own: how long until it is all done, and a button to wait for it.
    // In jump too: the jump's own fuel went at the start, and the processor works on what is left.
    const rh = refiningHours(now(g));
    if (rh > 0 && !(g.ship.busy?.tasks ?? []).some((k) => k.label === WAIT_REFINING)) {
      body += `<div class="trip">Refining fuel · <b>${hms(rh)}</b> to go
        ${t || j ? "" : `<button type="button" id="ffrefine" title="Wait here until it is all refined, fast-forwarded">&#x23E9;</button>`}</div>`;
    }
    // A letter of marque asked for (marque.ts): how long until the answer, which only comes out of Jump Space.
    const mw = marqueWait(g);
    if (mw !== null) body += `<div class="trip">Letter of marque from ${g.ship.marqueAsked!.name} · ${mw > 0 ? `answer by ${g.ship.marqueAsked!.due}, in <b>${hoursText(mw)}</b>` : "answer on leaving Jump Space"}</div>`;
    // Prizes in company (marque.ts); who is aboard her shows on the crew page.
    for (const p of g.ship.prizes ?? []) body += `<div class="trip">&#x26F5; Prize in company · ${p.name} (${p.type})</div>`;
    // A lost ship crewed home on a rescue job (missionplay.ts): she keeps company too, till the job is handed in
    // (the user's, 16 December 2026: she never showed here).
    for (const p of g.ship.patrons ?? []) {
      const r = p.mission.rescue;
      if (p.taken && !p.done && r?.crewed) body += `<div class="trip">&#x26F5; In company · ${r.ship.name} (${r.ship.kind}), for ${p.station ? `the ${p.station} base at ` : ""}${p.where}</div>`;
    }
    // Traffic in sensor range (shared/traffic.ts).
    if (sensorCount() && !j) body += `<div class="trip">Sensors · ${sensorCount()} contact${sensorCount() === 1 ? "" : "s"} within 50,000 km</div>`;
    // A fight: red alert, who and how far, until it is stood down at Sensors.
    const fight = g.ship.combat;
    if (fight) body += fight.outcome
      ? `<div class="pay">Fight over: see <button type="button" class="golink" data-go="gunnery">Sensors</button></div>`
      : `<div class="alert">${fight.training ? "Combat training" : "Red alert"} · ${fight.ships.pirate.name} (${fight.ships.pirate.type}) at ${BAND_NAME[fight.range]}${fight.docked ? ", docked" : ""} range${fight.wing?.length ? `, and ${fight.wing.length} more` : ""} · see <button type="button" class="golink" data-go="gunnery">Sensors</button></div>`;
    // Running dark: yellow alert, until the transponder is back on (Weapons).
    if (g.ship.dark && !(fight && !fight.outcome)) body += `<div class="alert yellow">Yellow alert · running dark, transponder off · see <button type="button" class="golink" data-go="gunnery">Sensors</button></div>`;
    // An encounter waiting on the captain (Piloting deals with it).
    if (g.ship.event) body += `<div class="pay">&#x26A0; ${g.ship.event.title}: see <button type="button" class="golink" data-go="piloting">Piloting</button></div>`;
    // The ship we're closing on has hailed us (chase.ts): our answer is given at Piloting.
    if (g.ship.chase?.stage === "hailed" && g.ship.target) body += `<div class="pay">&#x26A0; The ${g.ship.target.name} hails us: answer at <button type="button" class="golink" data-go="piloting">Piloting</button></div>`;
    if (g.ship.court) body += `<div class="pay">&#x26A0; Before ${g.ship.court.where}'s court: see <button type="button" class="golink" data-go="piloting">Piloting</button></div>`;
    if (g.ship.ended) body += `<div class="pay">The ship's story has ended: ${g.ship.ended.why}</div>`;
    // What the crew's checks made of the last action (game.ts withHud): kept until the next is done, or dismissed.
    if (g.ship.hud?.length) {
      // A rumour about a system on the route (the course plotted, or the system picked in Astrogation): its name in green.
      const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
      let picked: string | null = null;
      try { picked = localStorage.getItem(ROUTE_TARGET_KEY); } catch { /* no storage */ }
      const onRoute = new Set(routeStopsOf(u, g, picked).map((w) => w.at));
      const routeName = (l: string): string | null => {
        const r = (g.ship.rumours ?? []).find((x) => rumourHud(x) === l);
        return r && onRoute.has(r.about) ? u.byHex.get(r.about)?.name ?? null : null;
      };
      body += `<div class="notes"><button type="button" id="hudx" title="Dismiss">&#x2715;</button>${g.ship.hud.map((l) => {
        const rumour = /^Rumour\b/.test(l), name = rumour ? routeName(l) : null;
        let html = esc(hudRolls ? l : plainRolls(l)).replace(HULL_LOSS, (m) => `<span class="loss">${m}</span>`);
        if (name) { const n = esc(name), at = html.indexOf(n, html.indexOf(":")); if (at >= 0) html = `${html.slice(0, at)}<span class="on-route" title="On your route">${n}</span>${html.slice(at + n.length)}`; }
        const mission = /^Mission/.test(l);
        return `<div${rumour ? ` class="rumour"` : mission ? ` class="mission"` : ""}>${html}</div>`;
      }).join("")}</div>`;
    }
    // Passengers aboard, by passage.
    const pax = g.ship.passengers ?? [];
    if (pax.length) {
      const n: Record<string, number> = {};
      for (const p of pax) n[p.passage] = (n[p.passage] ?? 0) + p.count;
      body += `<div class="trip">Passengers · ${["high", "middle", "basic", "low"].filter((k) => n[k]).map((k) => `${n[k]} ${k}`).join(", ")}</div>`;
    }
    // Pay owed to the crew, with a button to pay it.
    const payroll = readPayroll(g.ship.crewSeed);
    const ps = payState(g, payroll);
    if (ps.months) {
      body += `<div class="pay">Pay due <b>${owedText(ps)}</b>${ps.months >= 2 ? " · crew may walk off" : " · crew unhappy"}
        <button type="button" id="pay" ${ps.canPay ? "" : "disabled title=\"Not enough credits\""}>Pay crew</button></div>`;
    }
    const ms = maintState(g);
    if (ms.months) {
      body += `<div class="pay">Maintenance due <b>Cr${ms.owed.toLocaleString()}</b>
        <button type="button" id="paymaint" ${ms.canPay ? "" : "disabled title=\"Not enough credits\""}>Pay maintenance</button></div>`;
    }
    // The annual overhaul, from four weeks before it falls due (and once it is late), in red.
    if (ms.overhaulDays <= OVERHAUL_NOTICE_DAYS && !overhauling(g)) {
      const d = Math.abs(ms.overhaulDays), days = `${d} day${d === 1 ? "" : "s"}`;
      body += `<div class="pay red">Annual overhaul ${ms.overhaulDays > 0 ? `due in <b>${days}</b>` : ms.overhaulDays === 0 ? "due <b>today</b>" : `<b>${days}</b> overdue`}</div>`;
    }
    const mg = mortgageState(g);
    if (g.ship.repossessed) {
      body += `<div class="pay">Repossessed by the bank at ${g.ship.repossessed.where}</div>`;
    } else if (mg.months) {
      // With automatic payment on, without late fees unless it missed one (mortgage.ts mortgageDueNow).
      const due = mortgageDueNow(g);
      // On a ship laid up (fleet.ts), named: its payments fall due all the same.
      const lp = loanParked(g.ship), on = lp ? ` on the ${lp.name}` : "";
      body += `<div class="pay">Mortgage due${on} <b>Cr${due.owed.toLocaleString()}</b>${due.auto ? " · paid automatically" : due.fees ? " with late fees" : ""}
        <button type="button" id="paymortgage" ${mg.canPay ? "" : "disabled title=\"Not enough credits\""}>Pay mortgage</button></div>`;
      if (mg.demandBy) body += `<div class="pay">Final demand: pay by ${mg.demandBy} or lose the ship</div>`;
      else if (mg.flagged) body += `<div class="pay">The bank has flagged the ship</div>`;
    }
    // Redrawn several times a second, so only when it has changed; the buttons are handled on
    // pointer-down by one listener on the panel (below), so a redraw mid-click cannot lose them.
    // Pause is the P key (or the terminal header's button); the HUD shows it only while paused, with a button to carry on.
    const paused = g.ship.pausedAt !== undefined;
    // A fight holds the clock: it moves on six minutes a round, and nothing is fast-forwarded until it's over.
    const fighting = !!fight && !fight.outcome;
    if (fighting) body = body.replace(/\s*<button type="button" (?:id="ff"|class="ffk"|class="ffstop"|id="ffrefine")[^>]*>(?:<span class="sq"><\/span>|[^<]*)<\/button>/g, "");
    const pauseBar = fighting ? `<div class="pausebar on"><b>Clock held</b> six minutes a round, round ${fight.round || 1}</div>`
      // An encounter waiting on the captain holds it too (game.ts holdForEvent): answered at Piloting, it runs again.
      : g.ship.event && g.ship.eventHeld ? `<div class="pausebar on"><b>Clock held</b> ${g.ship.event.title.replace(/[&<>"]/g, "")}: answer it at Piloting</div>`
      : paused ? `<div class="pausebar on"><b>Paused</b>
      <button type="button" id="pause" title="Resume the game (P)">&#x25B6; Resume</button>
      <button type="button" id="waituntil" aria-label="Wait until" title="Wait until: fast-forward to a date and time, then pause">&#x23E9;</button></div>` : "";
    // A later release: its notes and the download for this copy, the installer or the portable .exe.
    const upd = update ? `<div class="update">TravellerOne ${update.version} is out (this is ${update.current})
      <button type="button" id="updnotes" title="The release notes, in your browser">Release notes</button>
      <button type="button" id="upddl" title="${update.portable ? "The new portable .exe, in your browser: run it in place of this one" : "The new installer, in your browser: close the game, then run it to upgrade"}">${update.portable ? "Download" : "Download installer"}</button>
      <button type="button" id="updx" title="Not now">&#x2715;</button>${updateSteps ? updateStepsHtml(update) : ""}</div>` : "";
    const html = `<div class="sys">${w.name} <span>${w.at} · ${subsectorOfWorld(u, w)}</span></div>${pauseBar}${upd}${body}`;
    if (html !== shownHud) { patchHud(html); shownHud = html; }
    where.hidden = false;
    // New lines in the notes box: show its foot, now the HUD is laid out (a hidden box has no height to scroll).
    if (freshNotes) { freshNotes.scrollTop = freshNotes.scrollHeight; freshNotes = null; }
  };
  let shownHud = "";
  let freshNotes: Element | null = null;
  /**
   * The HUD redrawn piece by piece: only the lines that changed are replaced. The countdowns change it several times a
   * second, and replacing the lot each time put the notes box back at its top, so it couldn't be scrolled. The notes
   * box is kept as it is while its lines are the same; with new lines it shows its foot, where the newest are.
   */
  const patchHud = (html: string) => {
    const next = document.createElement("template");
    next.innerHTML = html;
    const want = [...next.content.children], have = [...where.children];
    for (let i = 0; i < want.length; i++) {
      const now = have[i], el = want[i]!;
      if (now && now.outerHTML === el.outerHTML) continue;
      if (now) now.replaceWith(el); else where.append(el);
      if (el.classList.contains("notes")) freshNotes = el;
    }
    for (const extra of have.slice(want.length)) extra.remove();
  };
  where.addEventListener("pointerdown", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!btn || btn.disabled || e.button !== 0) return;
    e.preventDefault();
    // A station named in a notice: open it.
    if (btn.dataset.go) void openStation(btn.dataset.go as StationId);
    else if (btn.id === "pause") writeGame(setPaused(latest(), latest().ship.pausedAt === undefined));
    else if (btn.id === "waituntil") openWaitPicker(document, latest, writeGame);
    else if (btn.id === "waiton") { const next = carryOnWaiting(latest()); if (next) writeGame(next); }
    else if (btn.id === "waitx") writeGame(dropWait(latest()));
    else if (btn.id === "pay") payCrew(latest(), readPayroll(latest().ship.crewSeed));
    else if (btn.id === "paymaint") { const next = payMaintenance(latest()); if (next) writeGame(next); }
    else if (btn.id === "paymortgage") { const next = payMortgage(latest()); if (next) writeGame(next); }
    else if (btn.classList.contains("ffstop")) { stoppedHere(); writeGame(stopFastForward(latest(), true)); }
    else if (btn.id === "lurkstop") { stoppedHere(); writeGame(endTaskNow(latest(), LURKING, (ran) => `${now(latest()).date} Stopped lying in wait after ${Math.floor(ran)} h ${String(Math.round((ran % 1) * 60)).padStart(2, "0")} min: no ship had come within range.`)); }
    else if (btn.id === "hudx") writeGame(withHud(latest(), [], true));
    else if (btn.id === "updnotes") window.traveller?.openUpdate?.("notes");
    else if (btn.id === "upddl") { window.traveller?.openUpdate?.("download"); updateSteps = true; showWhere(latest()); }
    else if (btn.id === "updx") { update = null; updateSteps = false; showWhere(latest()); }
    // A task's (busy hours), or background work's (game hours: prospecting): the same button, the same fast-forward.
    else if (btn.classList.contains("ffk") && btn.dataset.until) { const next = waitForBackground(latest(), Number(btn.dataset.until)); if (next) writeGame(next); }
    else if (btn.classList.contains("ffk")) writeGame(fastForwardTo(latest(), Number(btn.dataset.end)));
    else if (btn.id === "ff") fastForward();
    else if (btn.id === "ffrefine") {
      const waiting = waitForRefining(latest());
      const task = waiting.ship.busy?.tasks.find((k) => k.label === WAIT_REFINING);
      writeGame(task ? fastForwardTo(waiting, task.startH + task.hours) : waiting);
    }
  });
  const fastForward = () => {
      // Play the rest over a few seconds: the clock still moves on by all of it.
      const g2 = latest(), t2 = g2.ship.trip, j2 = g2.ship.jump;
      if (j2) {
        // Jump space carries on to the end: the rest of it in about fifteen seconds.
        const p0 = jumpProgress(j2);
        if (p0 >= 0.999 || jumpRemainingMs(j2) < paceMs(15000) + 1000) return;
        const realMs = paceMs(15000) / (1 - p0);
        writeGame({ ...g2, ship: { ...g2.ship, jump: { ...j2, realMs, realStart: gameNow() - p0 * realMs } } });
        return;
      }
      // A trip: the rest in about four seconds, a docking, landing or lift-off in about twenty (travel.ts ffMs).
      const ff = t2 && fastForwardTrip(t2);
      if (ff) writeGame({ ...g2, ship: { ...g2.ship, trip: ff } });
  };
  const checkForUpdate = () => {
    if (readSettings().checkUpdates) void window.traveller?.checkUpdate?.().then((found) => { if (found) { update = found; showWhere(latest()); } }).catch(() => {});
  };
  return { showWhere, checkForUpdate };
}
