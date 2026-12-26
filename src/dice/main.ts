/**
 * The dice window (the user's, 26 December 2026): a crew member's skill check, rolled by the player. The game waits
 * while it is open (shared/rolling.ts asks, electron/dice.cjs opens it). Enter, or a click on the dice, rolls them;
 * dice thrown at the table are typed in first, and these land on them.
 */
import type { DiceAsk } from "../shared/rolling";
import { skipRolls } from "../shared/rolling";
import { readSettings } from "../shared/settings";
import { cap, esc, signed } from "../shared/text";

/** The dice's fall, ms: dice.css has it too. */
const FALL_MS = 950;
/** How long the result shows when the window closes itself, ms. */
const SHOW_MS = 3_000;
/** A key held down as the window opened doesn't roll: ms. */
const SETTLE_MS = 350;

const root = document.getElementById("dice")!, app = window.travellerDice!;

/** Where the dots go in a face's three by three, by its number. */
const PIPS: Readonly<Record<number, readonly number[]>> = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
/** Each face's place on the cube, and the turn (X, Y) that brings it to the front. */
const FACES: Readonly<Record<number, { at: string; turn: readonly [number, number] }>> = {
  1: { at: "", turn: [0, 0] }, 6: { at: "rotateY(180deg)", turn: [0, 180] }, 3: { at: "rotateY(90deg)", turn: [0, -90] },
  4: { at: "rotateY(-90deg)", turn: [0, 90] }, 2: { at: "rotateX(90deg)", turn: [-90, 0] }, 5: { at: "rotateX(-90deg)", turn: [90, 0] },
};
const cube = (n: number) => `<div class="die"><div class="cube" style="transform:${turned(n, 0)}">${Object.entries(FACES).map(([f, { at }]) =>
  `<div class="face" style="transform:${at} translateZ(32px)">${PIPS[Number(f)]!.map((p) => `<i class="pip" style="grid-area:${Math.ceil(p / 3)}/${(p - 1) % 3 + 1}"></i>`).join("")}</div>`).join("")}</div></div>`;
const turned = (n: number, spins: number) => { const [x, y] = FACES[n]!.turn; return `rotateX(${x + 360 * spins}deg) rotateY(${y + 360 * spins}deg)`; };

let ask: DiceAsk | null = null, phase: "ready" | "rolling" | "done" = "done", since = 0, closing = 0;
/** The faces showing, and the last check's result, kept on the next one's window. */
let up: [number, number] = [6, 6], last = "", spins = 0;

const el = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
const sumOf = (a: DiceAsk) => a.dms.reduce((t, d) => t + d.dm, 0);
const d6 = () => 1 + Math.floor(Math.random() * 6);

/** What it takes, in words. */
function aim(a: DiceAsk): string {
  if (a.note) return esc(a.note);
  const dice = a.target - sumOf(a);
  return `Needs <b>${a.target}+</b>: ${dice <= 2 ? "any roll will do" : dice > 12 ? "no roll will do" : `${dice} or more on the dice`}.`;
}

function show(a: DiceAsk): void {
  clearTimeout(closing);
  ask = a; phase = "ready"; since = performance.now();
  const shown = a.dms.filter((d, i) => d.dm || i === 0);
  root.innerHTML = `<div class="bar"><span>Skill roll</span><button type="button" id="x" title="Close (Esc): the dice are rolled for you if they haven't been">&#x2715;</button></div>
    <h1>${esc(a.reason)}</h1><div class="who">${esc(a.who)}</div>
    <table>${shown.map((d) => `<tr><td>${esc(cap(d.label))}</td><td>${signed(d.dm)}</td></tr>`).join("")}<tr class="sum"><td>All DMs</td><td>${signed(sumOf(a))}</td></tr></table>
    <div class="aim">${aim(a)}</div>
    <div class="tray" title="Click to roll">${cube(up[0])}${cube(up[1])}</div>
    <label class="own"><input id="own" inputmode="numeric" maxlength="2" autocomplete="off" spellcheck="false"><span class="m">Your own dice, if you have thrown them: 62 is a six and a two</span></label>
    <div class="result"><span class="m">Enter, or a click on the dice, rolls.${last ? `<br>Last roll: ${last}` : ""}</span></div>
    <label class="skip"><input type="checkbox" id="skip"><span>Skip rolling for this <span class="m">(${esc(a.kind)})</span></span></label>`;
  el("#x").addEventListener("click", close);
  el(".tray").addEventListener("click", roll);
  const own = el<HTMLInputElement>("#own"), skip = el<HTMLInputElement>("#skip");
  own.addEventListener("input", () => { own.value = own.value.replace(/[^1-6]/g, ""); });
  skip.addEventListener("change", () => skipRolls(a.kind, skip.checked));
  app.size(Math.ceil(root.getBoundingClientRect().height));
  own.focus();
}

function roll(): void {
  if (!ask || phase !== "ready") return;
  const a = ask, own = el<HTMLInputElement>("#own"), typed = [...own.value].map(Number);
  up = typed.length ? [typed[0]!, typed[1] ?? d6()] : a.dice;
  phase = "rolling"; own.disabled = true; spins += 2;
  root.querySelectorAll<HTMLElement>(".cube").forEach((c, i) => { c.style.transform = turned(up[i]!, spins + i); });
  setTimeout(() => landed(a), FALL_MS);
}

function landed(a: DiceAsk): void {
  phase = "done";
  const [x, y] = up, dm = sumOf(a), total = x + y + dm, effect = total - a.target;
  const verdict = a.note ? "" : effect >= 0 ? `<span class="good">Success</span>` : `<span class="bad">Failure</span>`;
  el(".result").innerHTML = `<span class="total">${x} + ${y} ${dm < 0 ? "−" : "+"} ${Math.abs(dm)} = ${total}</span>${verdict ? ` &nbsp;${verdict}, Effect ${signed(effect)}` : ""}`;
  el(".tray").classList.add("done");
  last = `${esc(a.reason)}, ${total}${verdict ? `, ${effect >= 0 ? "success" : "failure"}` : ""}`;
  app.landed([x, y], el<HTMLInputElement>("#skip").checked);
  if (readSettings().rollDice === "brief") closing = window.setTimeout(close, SHOW_MS);
}

/** Closed: put away, once the dice have been rolled. */
function close(): void {
  if (phase === "ready") roll();
  if (phase === "rolling") { closing = window.setTimeout(close, FALL_MS + 900); return; }
  clearTimeout(closing);
  app.hide();
}

window.addEventListener("keydown", (e) => {
  if (e.repeat || performance.now() - since < SETTLE_MS) return;
  if (e.key === "Escape") close();
  if (e.key === "Enter") { e.preventDefault(); if (phase === "ready") roll(); else if (phase === "done") close(); }
});
app.onAsk(show);
