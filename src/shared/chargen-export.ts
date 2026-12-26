import { CREW_KEY } from "./keys";
import { emptyTraveller } from "@chargen/engine/character";
import { DEFAULT_SETTINGS } from "@chargen/engine/context";
import { fromTravellerOne } from "@chargen/engine/travellerone";
import { thingCalled } from "./ground/things";

/**
 * The crew as Traveller-Char-Gen character files (.traveller), the user's, 12 December 2026: one from a crew member's
 * record, or all of them beside a saved game. Char-Gen's own reader of our saves (its engine/travellerone.ts) makes
 * each, so a file is what Char-Gen would make importing that crew member from the saved game: a finished sheet with no
 * transcript, carrying `imported` and `pooled` notes. Of those only the cash and things they went with (`pooled.sent`) are
 * read when the character comes back aboard (chargen-back.ts).
 */
export interface CharGenFile {
  /** The file's name, as Char-Gen names one: the character's name, without characters a file name can't have. */
  name: string;
  text: string;
}

interface Who { name: string; upp: string; age: number; dead?: string; benefits?: { cash?: number; possessions?: string[] } }
/** The dead without their kit, which went into the ship's locker, or their cash, as what they had paid in stays in the ship's account (funds.ts estateOfTheDead): hired from the file, they would bring both back. */
const asTheyLie = (m: Who): Who => (m.dead && m.benefits ? { ...m, benefits: { ...m.benefits, cash: 0, possessions: (m.benefits.possessions ?? []).filter((p) => !thingCalled(p)) } } : m);

/**
 * Char-Gen files for the crew in a saved game's text (store.ts saveGameText), or for only the one given. Two of the
 * same name get " 2", " 3" and so on, so neither overwrites the other in one folder.
 */
export function charGenFiles(saveText: string, only?: Who): CharGenFile[] {
  const data = JSON.parse(saveText) as { data?: Record<string, string> };
  const kept = JSON.parse(data.data?.[CREW_KEY] ?? "{}") as { crew?: Who[] }, crew = (kept.crew ?? []).map(asTheyLie);
  if (data.data) data.data[CREW_KEY] = JSON.stringify({ ...kept, crew });
  const used = new Map<string, number>();
  const out: CharGenFile[] = [];
  crew.forEach((m, i) => {
    if (only && !(m.name === only.name && m.upp === only.upp && m.age === only.age)) return;
    const { t, warnings } = fromTravellerOne(data, i);
    const base = (t.name || "traveller").replace(/[^\w\- ]+/g, "").trim() || "traveller";
    const n = (used.get(base.toLowerCase()) ?? 0) + 1;
    used.set(base.toLowerCase(), n);
    const saved = {
      format: "traveller-char-gen",
      version: 1,
      setup: emptyTraveller(),
      settings: { ...DEFAULT_SETTINGS },
      transcript: [],
      post: { name: t.name, goal: t.goal, notes: t.notes, purchases: [] },
      traveller: t,
      imported: { from: `TravellerOne (${t.pooled?.ship ?? "the ship"}, ${t.pooled?.date ?? "saved game"})`, warnings },
    };
    out.push({ name: `${n > 1 ? `${base} ${n}` : base}.traveller`, text: JSON.stringify(saved, null, 1) });
  });
  return out;
}
