/**
 * The crew to and from Traveller-Char-Gen: edited there, and saved as its files.
 */
import { errText, possessive } from "../shared/text";
import { updatedFrom, type CrewMember, changedText } from "../shared/crew";
import { charGenFiles } from "../shared/chargen-export";
import { galaxyHome } from "../shared/universe";
import { S } from "./session";
import { drawnOut, memberKey, rekeyMember } from "../shared/funds";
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
    await app.editInCharGen(f.text, memberKey(m));
    charGenCash.set(memberKey(m), fileCash(f.text));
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

/** Who a crew member sent to Char-Gen is now, their record updated since (name, UPP or age changed): old key to new. */
const charGenKeys = new Map<string, string>();

/** The cash on the sheet last sent to or saved in Char-Gen, by who it is now: what they spent there is the change. */
const charGenCash = new Map<string, number>();

const fileCash = (text: string): number => { try { return Number(JSON.parse(text)?.traveller?.cash) || 0; } catch { return 0; } };

/**
 * A character saved in the Char-Gen window: the crew member it was sent for brought up to date from it, as loading a
 * saved character over them does (crew.ts updatedFrom), their money and stake kept with them (funds.ts rekeyMember).
 */
export function charGenReturned(r: { key: string; text: string }): void {
  if (!S.game) return;
  let key = r.key;
  for (let n = 0; charGenKeys.has(key) && n < 100; n++) key = charGenKeys.get(key)!;
  const j = S.crew.findIndex((x) => memberKey(x) === key);
  if (j < 0) { showMessage("A character saved in Char-Gen came back, but whoever it was sent for is no longer aboard.", true); return; }
  try {
    const cash = fileCash(r.text), sent = charGenCash.get(key) ?? cash;
    const was = S.crew[j]!, read = updatedFrom(was, r.text, was.post, { cashChange: cash - sent });
    const drawn = drawnOut(S.game, memberKey(was), read.benefits.cash ?? 0, sent - cash), now = { ...read, benefits: { ...read.benefits, cash: drawn.cash } };
    if (memberKey(now) !== key) { charGenKeys.set(key, memberKey(now)); charGenCash.delete(key); }
    charGenCash.set(memberKey(now), cash);
    const got = now.benefits.possessions.filter((p) => !was.benefits.possessions.includes(p));
    const gone = was.benefits.possessions.filter((p) => !now.benefits.possessions.includes(p));
    const spent = sent - cash;
    const kit = [got.length ? `bought ${got.join(", ")}` : "", gone.length ? `gave up ${gone.join(", ")}` : "", spent ? `${spent > 0 ? "spent" : "got back"} Cr${Math.abs(spent).toLocaleString("en-GB")} of their own cash` : ""].filter(Boolean).join("; ");
    const line = `${possessive(now.name)} record was updated from Char-Gen${changedText(was, now)}${now.name !== was.name ? `, once ${was.name}` : ""}${kit ? `: ${kit}` : ""}. Their roles stay as they were.`;
    S.game = drawn.g;
    recordUpdated(j, now, line);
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
