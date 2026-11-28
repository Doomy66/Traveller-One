/**
 * A crew member killed (injury.ts applyWounds) gets a notice on the bridge, not just the ping (the user's, 28 November
 * 2026): who, at what post, how, when and where, what they were, and what followed (first aid for the others, their
 * shares and pooled credits, funds.ts estateOfTheDead). It is read off the ship's log, where every death is written.
 */
import type { GameState } from "../shared/game";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A death as the log has it: "<date> <name> (<post>) was killed <how>." */
const KILLED = /^(\S+) (.+) \(([^()]*)\) was killed (.+)\.$/;

export interface Death { date: string; name: string; post: string; how: string }

/** What the crew store keeps of someone (the full record, loosely typed: looks.ts reads only part of it). */
export interface Known { name: string; age?: number; species?: string; gender?: string; careers?: string; postName?: string }

/** The log lines new between two states, oldest first. */
function newLines(prev: GameState, next: GameState): string[] {
  const was = new Set(prev.ship.log ?? []);
  return (next.ship.log ?? []).filter((l) => !was.has(l)).reverse();
}

/** The deaths new between two states, and every other line written with them. */
export function deathsIn(prev: GameState, next: GameState): { deaths: Death[]; after: string[] } {
  const lines = newLines(prev, next), deaths: Death[] = [], after: string[] = [];
  for (const l of lines) {
    const m = KILLED.exec(l);
    if (m) deaths.push({ date: m[1]!, name: m[2]!, post: m[3]!, how: m[4]! });
    else after.push(l.replace(/^\S+ /, ""));
  }
  return { deaths, after: deaths.length ? after : [] };
}

/** The notice: one dialog for everyone killed at once, dismissed with OK or Esc. */
export function showDeaths(deaths: readonly Death[], after: readonly string[], known: ReadonlyMap<string, Known>, where: string): void {
  const dialog = document.createElement("dialog");
  dialog.className = "obituary";
  const who = deaths.map((d) => {
    const k = known.get(d.name);
    // Char-Gen keeps careers by id ("navy (line) 3 terms"): capitalised to read.
    const careers = (k?.careers ?? "").split(";").map((c) => c.trim()).filter(Boolean).map((c) => c[0]!.toUpperCase() + c.slice(1)).join("; ");
    const species = k?.species && k.species.toLowerCase() !== "human" ? k.species[0]!.toUpperCase() + k.species.slice(1) : "";
    const what = [k?.age ? `Age ${k.age}` : "", species, careers].filter(Boolean).join(" · ");
    return `<div class="dead"><h3>${esc(d.name)}</h3><p class="post">${esc(d.post)}</p>
      <p>Killed ${esc(d.how)}, ${esc(d.date)}.${where ? ` ${esc(where)}.` : ""}</p>${what ? `<p class="m">${esc(what)}</p>` : ""}</div>`;
  }).join("");
  dialog.innerHTML = `<style>
      dialog.obituary { max-width: 460px; padding: 20px 24px; color: #cfe6f5; background: #07111c; border: 1px solid rgba(255, 138, 122, 0.55);
        font: 14px/1.45 "Segoe UI", sans-serif; }
      dialog.obituary::backdrop { background: rgba(0, 0, 0, 0.6); }
      dialog.obituary h2 { margin: 0 0 12px; font-size: 16px; letter-spacing: 0.12em; text-transform: uppercase; color: #ff8a7a; }
      dialog.obituary h3 { margin: 0; font-size: 15px; color: #fff; }
      dialog.obituary p { margin: 0 0 6px; }
      dialog.obituary .post { color: #5fd4ff; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; }
      dialog.obituary .dead { margin: 0 0 14px; padding-left: 10px; border-left: 2px solid rgba(255, 138, 122, 0.55); }
      dialog.obituary .m { color: #8aa4b8; font-size: 12px; }
      dialog.obituary ul { margin: 0 0 12px; padding-left: 18px; color: #8aa4b8; font-size: 12px; }
      dialog.obituary button { padding: 6px 22px; font: inherit; color: #02060c; background: #5fd4ff; border: 0; cursor: pointer; }
    </style>
    <h2>${deaths.length === 1 ? "Crew member killed" : `${deaths.length} crew killed`}</h2>
    ${who}
    ${after.length ? `<ul>${after.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
    <p><button type="button">OK</button></p>`;
  document.body.append(dialog);
  const done = () => { dialog.close(); dialog.remove(); };
  dialog.querySelector("button")!.addEventListener("click", done);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.showModal();
}
