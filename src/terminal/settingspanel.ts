/**
 * Settings: preferences, the game and About.
 */
import { readSettings, JUMP_STYLES, writeSettings, type Settings } from "../shared/settings";
import { V } from "./view";
import { body, sidePanel } from "./html";
import { BRIDGES, bridgeForShip, COCKPIT_BELOW, LARGE_FROM } from "../shared/bridges";
import { SHIP } from "../shared/ship";
import { S } from "./session";
import { gameSettings, wireGameSettings } from "./gamesettings";
import { aboutHtml, aboutWire } from "./about";
import { show, content } from "./shell";
import { poolFunds, payday } from "../shared/tick";
import { showPay } from "./header";
import { crewPart, crewPooledShares, withSharesPooled, SHARE_CR } from "../shared/funds";
import { mortgageState } from "../shared/mortgage";
import { cr, esc, plural } from "../shared/text";
import { appHasDice } from "../shared/rolling";
import { sampleSound } from "./groundsound";

/**
 * Asked before the crew's ship shares are pooled (the user's, 16 December 2026: ticking it paid off a whole mortgage with
 * no question asked): how many, what comes off the loan, and that shares which cover it are spent for good.
 */
function poolSure(): boolean {
  const g = S.game;
  if (!g || mortgageState(g).paidOff) return true;
  const was = mortgageState(g), then = mortgageState(withSharesPooled(g, S.crew)), n = then.shares - was.shares;
  if (n <= 0) return true;
  return confirm(`Pool the crew's ${plural(n, "ship share")} into the ship?\n\n${then.paidOff
    ? `At ${cr(SHARE_CR)} each they cover all that is left of the mortgage, ${cr(was.principalLeft)} of the loan. It is settled at once and the shares are spent for good: turning this off won't bring them back. Each owner is paid ${cr(SHARE_CR)} a share from the account when they leave.`
    : `${cr(then.sharesCr - was.sharesCr)} comes off the price the loan is worked out on: the payments go from ${cr(was.payment)} to ${cr(then.payment)} every four weeks, and ${cr(then.left)} is left to pay, not ${cr(was.left)}. They take the shares with them when they leave.`}`);
}

/** Pooling turned off takes money or shares back out of the ship: asked first, where there is any in. */
function unpoolSure(key: "poolShipShares" | "poolCredits"): boolean {
  const g = S.game;
  if (!g) return true;
  if (key === "poolCredits") {
    const out = Math.round(crewPart(g) * g.ship.credits);
    return out <= 0 || confirm(`Stop pooling the crew's credits?\n\nEach of them takes their part of the ship's account back: ${cr(out)} in all.`);
  }
  const n = crewPooledShares(g);
  return !n || confirm(`Stop pooling the crew's ship shares?\n\nTheir ${plural(n, "share")} no longer count${n === 1 ? "s" : ""} against the mortgage, and the payments go up.`);
}

export function settingsPanel(): () => void {
  const s = readSettings();
  const radio = (key: keyof Settings, value: string | number, label: string, note = "") =>
    `<label class="opt"><input type="radio" name="${key}" value="${value}" ${String(s[key]) === String(value) ? "checked" : ""}> ${label}${note ? `<span class="m">${note}</span>` : ""}</label>`;
  const check = (key: keyof Settings, label: string, note: string) =>
    `<label class="opt"><input type="checkbox" name="${key}" ${s[key] ? "checked" : ""}> ${label}<span class="m">${note}</span></label>`;
  // The player's preferences first; the controls that change the game itself (ship, date, place, funds, saves) folded below.
  const stab = (id: typeof V.settingsTab, label: string) => `<button type="button" data-stab="${id}" class="${V.settingsTab === id ? "on" : ""}">${label}</button>`;
  const panel = (id: typeof V.settingsTab) => `data-stab-panel="${id}"${V.settingsTab === id ? "" : " hidden"}`;
  const b = body(`<nav class="subtabs">${stab("prefs", "Preferences")}${stab("game", "The game")}${stab("about", "About")}</nav>
    <div ${panel("prefs")}>
    <h3 class="top">Bridge</h3>
    <fieldset><legend>Graphics quality</legend>
      ${radio("quality", "high", "High", "shadows, ambient occlusion, glow, anti-aliasing")}
      ${radio("quality", "medium", "Medium", "lighter shadows, no ambient occlusion")}
      ${radio("quality", "low", "Low", "no shadows or glow, lower resolution")}
    </fieldset>
    <fieldset><legend>The bridge</legend>
      ${radio("bridge", "auto", "As the ship is built", `the ${BRIDGES.find((b) => b.id === bridgeForShip(SHIP))!.label.toLowerCase()} for this ship: a cockpit under ${COCKPIT_BELOW} tons, a flight deck up to ${LARGE_FROM - 1}, from ${LARGE_FROM} the panorama bridge, or the command deck for a warship`)}
      ${BRIDGES.map((b) => radio("bridge", b.id, b.label, b.note)).join("")}
    </fieldset>
    <fieldset><legend>Crew</legend>
      ${check("showAvatars", "Show crew avatars", "on: the crew as figures in their bridge chairs, and their pictures in the ship's office; off: empty chairs and no pictures, lighter on the graphics card")}
    </fieldset>
    <fieldset><legend>The HUD</legend>
      ${check("adaptiveQuality", "Ease the graphics when the frame rate drops", "on: the bridge gives up ambient shadowing, then fine anti-aliasing, then some sharpness while it cannot keep up, and takes them back when it can. Off: it keeps the quality chosen, whatever the frame rate")}
      ${check("hudRolls", "Show the rolls on the HUD", "on: each check's dice, DMs and Effect; off: just what came of it (success or failure, and what happened). The log keeps the rolls either way")}
    </fieldset>
    <fieldset><legend>Roll Dice</legend>
      ${radio("rollDice", "off", "Off", "the game rolls every check itself")}
      ${radio("rollDice", "stay", "On", "each skill check of the crew's stops the game and opens a window: what it is for, who makes it, their DMs and what they need. Enter or a click rolls the dice, or type in your own; the result stays up until the next roll")}
      ${radio("rollDice", "brief", "On, and closes itself", "the same, but the window goes three seconds after the dice land")}
      <p class="m">${s.rollSkip.length ? `Skipped, as ticked in the window: ${esc(s.rollSkip.join(", "))}. ` : ""}Turning Roll Dice off or on brings back every roll skipped.${appHasDice() ? "" : " The dice window needs the app: in a browser the game rolls."}</p>
    </fieldset>
    <fieldset><legend>Sound</legend>
      <label class="opt">Volume <input type="range" class="slider" name="volume" min="0" max="100" step="5" value="${s.volume}"><span class="m">the HUD's ping, and shots, blasts, doors and footsteps in a fight on foot; all the way down is silence</span></label>
    </fieldset>
    <fieldset><legend>Updates</legend>
      ${check("checkUpdates", "Check for a new version at start-up", "on: when the game starts it asks GitHub for the latest release, and if it is newer the HUD says so, with its release notes and the download; off: the only thing the game fetches is a sector you choose")}
    </fieldset>
    <fieldset><legend>Manoeuvres</legend>
      ${check("fastMode", "Fast mode", "no waiting at all: every trip, jump, task and wait is over as soon as it starts, and landings, lift-offs and skimming aren't slowed to be watched. The clock still moves on by the whole time")}
      ${check("fastManoeuvres", "Fast-forward manoeuvres", "on: every trip fast-forwards as it starts, a trip across the system in about four seconds and docking, landing or lifting off in about twenty, and so does a Detailed Scan, in about four; off: they play in real time until you press the HUD's fast-forward or F. The clock moves on by the whole time either way")}
    </fieldset>
    <fieldset><legend>Jump Space</legend>
      ${JUMP_STYLES.map((name, i) => radio("jumpStyle", i, name)).join("")}
      ${radio("jumpStyle", -1, "A different one each jump")}
      ${check("skipJump", "Skip through Jump Space", "a jump plays in about fifteen seconds instead of a week of real time; the clock still moves on by the whole week")}
    </fieldset>
    <fieldset><legend>The terminal</legend>
      ${radio("terminal", "auto", "Automatic", "its own window on a second monitor, a pop-up over the bridge otherwise")}
      ${radio("terminal", "window", "Always its own window", "on the main monitor too, beside the bridge")}
      ${radio("terminal", "popup", "Always a pop-up over the bridge", "closes the terminal window")}
    </fieldset>
    <h3>Ship's business</h3>
    <fieldset>
      ${check("autoPaySalaries", "Pay salaries automatically", "when they fall due, if the account can cover them")}
      ${check("autoPayMaintenance", "Pay maintenance automatically", "every four weeks, if the account can cover it")}
      ${check("autoPayMortgage", "Pay the mortgage automatically", "every four weeks, if the account can cover it")}
      ${check("poolShipShares", "Pool ship shares", "the crew's mustering-out ship shares count towards the ship while they are aboard; they take them when they leave")}
      ${check("poolCredits", "Pool credits", "the crew's mustering-out cash buys them a part of the ship's account; they take that part, profit or loss, when they leave")}
    </fieldset>
    <h3>On foot</h3>
    <fieldset><legend>Encumbrance</legend>
      ${radio("carrying", "book", "By the book", "STR and END in kilograms, and Athletics; over that, DM−2 to everything bodily")}
      ${radio("carrying", "double", "Double", "twice as much before it counts")}
      ${radio("carrying", "ignore", "Ignored", "nobody is ever overloaded")}
    </fieldset>
    <h3>Law</h3>
    <fieldset>
      ${check("lenientSentences", "Lenient courts", "a smuggler caught is fined or exiled, never worse; off, the book's sentences, prison, life and death among them")}
    </fieldset>
    </div>
    <div ${panel("game")}>${S.universe && S.game ? `<p class="m top">The ship, quirks, date and time, where, funds, saved games, and a new game.</p>${gameSettings()}` : `<p class="note">No game yet.</p>`}</div>
    <div ${panel("about")}>${aboutHtml()}</div>`);
  // The tabs: About (aboutHtml, its "How to play" opening Admin's Help) and the settings themselves.
  for (const t of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-stab]")) t.addEventListener("click", () => {
    V.settingsTab = t.dataset.stab as typeof V.settingsTab;
    for (const x of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-stab]")) x.classList.toggle("on", x === t);
    for (const panel of b.querySelectorAll<HTMLElement>("[data-stab-panel]")) panel.hidden = panel.dataset.stabPanel !== V.settingsTab;
  });
  aboutWire(b, () => { V.adminTab = "help"; show("admin"); });
  if (S.universe && S.game) wireGameSettings(b);
  b.addEventListener("change", (e) => {
    const input = e.target as HTMLInputElement;
    if (!input.name) return; // the Game section handles its own
    const key = input.name as keyof Settings;
    const now0 = readSettings();
    if (key === "poolShipShares" && input.checked && !poolSure()) { input.checked = false; return; }
    if ((key === "poolShipShares" || key === "poolCredits") && !input.checked && !unpoolSure(key)) { input.checked = true; return; }
    const value = input.type === "checkbox" ? input.checked : typeof now0[key] === "number" ? Number(input.value) : input.value;
    // Roll Dice turned off or on: nothing skipped any more (rolling.ts).
    const fresh = key === "rollDice" && (value === "off") !== (now0.rollDice === "off") ? { rollSkip: [] } : {};
    writeSettings({ ...now0, [key]: value, ...fresh } as Settings);
    if (key === "volume") sampleSound();
    // The pooled funds and auto-pay follow at once; the bridge picks up the rest from storage.
    poolFunds(S);
    payday(S);
    showPay();
  });
  content.append(b, sidePanel("Settings", `
    <p>Changes take effect at once and are kept for next time.</p>
    <p class="note">Graphics quality can also be cycled with Q on the bridge. The terminal choice applies the next time a station is opened from the bridge.</p>`));
  return () => {};
}
