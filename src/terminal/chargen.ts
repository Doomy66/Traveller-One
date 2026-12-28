/**
 * The crew to and from Traveller-Char-Gen: edited there, and saved as its files.
 */
import { errText } from "../shared/text";
import { type CrewMember } from "../shared/crew";
import { readBack, whose } from "../shared/chargen-back";
import { charGenFiles } from "../shared/chargen-export";
import { galaxyHome } from "../shared/universe";
import { S } from "./session";
import { memberKey, rekeyMember } from "../shared/funds";
import { showMessage, current, show } from "./shell";
import { downloadText, appError } from "./html";
import { poolFunds } from "../shared/tick";
import { CHARGEN_PREF } from "../shared/keys";
import { appFiles } from "../shared/appfiles";
import { logged } from "../shared/shiplog";
import { saveGameText, writeGame } from "../shared/store";

export const saveCrewAsCharGen = (): boolean => { try { return localStorage.getItem(CHARGEN_PREF) === "1"; } catch { return false; } };

/**
 * A crew member opened in Char-Gen, in a window of the game's (electron main.cjs edit-in-chargen; the user's, 12
 * December 2026). Saved there, they come back to charGenReturned.
 */
export async function editInCharGen(m: CrewMember): Promise<void> {
  try {
    const f = charGenFiles(saveGameText(galaxyHome(S.universe!)), m)[0];
    const app = appFiles();
    if (!f || !app?.editInCharGen) return;
    // False: they stayed with somebody not saved back yet.
    if (!(await app.editInCharGen(f.text, memberKey(m)))) return;
    showMessage(`${m.name} is open in Char-Gen. Save them there (its Save button) and their record here is updated; save as often as you like.`);
  } catch (err) {
    showMessage(appError("open Char-Gen", err), true);
  }
}

/** A crew member's record brought up to date from a file: their money and stake kept with them (funds.ts rekeyMember), and logged. */
export function recordUpdated(j: number, now: CrewMember, line: string): void {
  const was = S.crew[j]!;
  S.crew = S.crew.map((x, k) => (k === j ? now : x));
  if (S.game) {
    // Sailing a prize, they are known to her by name (crew.ts backAboard).
    const moved0 = rekeyMember(S.game, memberKey(was), memberKey(now)), { prizes } = moved0.ship;
    const moved = prizes && now.name !== was.name ? { ...moved0, ship: { ...moved0.ship, prizes: prizes.map((p) => ({ ...p, crew: p.crew.map((n) => (n === was.name ? now.name : n)) })) } } : moved0;
    S.game = { ...moved, ship: { ...moved.ship, log: logged(moved, line) } };
    writeGame(S.game, S.crew);
  }
  poolFunds(S);
}

/** Crew member `j` brought up to date from a Char-Gen file, with what they did there (chargen-back.ts), and saved. What was logged. */
export function updateFrom(j: number, text: string, post: string, from: string): string {
  const r = readBack(S.game!, S.crew[j]!, text, post, from);
  S.game = r.g;
  recordUpdated(j, r.now, r.line);
  return r.line;
}

/**
 * A character saved in the Char-Gen window: the crew member it was sent for (chargen-back.ts whose) brought up to date
 * from it, as loading a saved character over them does.
 */
export function charGenReturned(r: { key: string; text: string }): void {
  if (!S.game) return;
  try {
    const j = whose(S.crew, r.text, r.key);
    if (j < 0) { showMessage("A character saved in Char-Gen came back, but whoever it was sent for is no longer aboard.", true); return; }
    const line = updateFrom(j, r.text, S.crew[j]!.post, "Char-Gen");
    if (current) show(current);
    showMessage(line);
  } catch (err) {
    showMessage(`Could not take the character back from Char-Gen: ${errText(err)}`, true);
  }
}

/** A crew member as a Char-Gen character file (chargen-export.ts), where the player picks. */
export async function saveCharacter(m: CrewMember): Promise<void> {
  try {
    const f = charGenFiles(saveGameText(galaxyHome(S.universe!)), m)[0];
    if (!f) { showMessage(`Could not save ${m.name}: not found among the crew.`, true); return; }
    const app = appFiles();
    if (!app?.saveCharacter) { downloadText(f.text, f.name); showMessage(`Saved ${m.name} as ${f.name} (downloaded).`); return; }
    const at = await app.saveCharacter(f.text, f.name);
    if (at) showMessage(`Saved ${m.name} to ${at}.`);
  } catch (err) {
    showMessage(appError(`save ${m.name}`, err, "saving characters"), true);
  }
}
