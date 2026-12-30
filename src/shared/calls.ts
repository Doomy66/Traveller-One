/**
 * Calling on several of the regulars we know at once (the user's, 30 December 2026). One call is always ours to make, with
 * no skill asked. Each more at the same time takes one of the crew, trained in something that suits whoever is called on;
 * nothing is rolled for it. They are out until the call is over: not to be had for asking round or dealing.
 */
import type { CrewMember } from "./crew";
import type { GameState } from "./game";
import type { Regular } from "./missionplay";
import { workHand } from "./patrons";
import { canAct, handOf } from "./skills";
import { doing } from "./tasks";
import { servesIn } from "./bases";
import { crewBroker } from "./trade/market";
import { inPort } from "./ashore";

/** Patrons who aren't seen in good company (Core p93's rolls): assassins to revolutionaries, spies, stowaways and foreign agents. */
const SHADY = new Set([11, 12, 13, 14, 15, 16, 33, 63, 65]);
/** Who gets through to whom: any one of these skills. */
export const callSkills = (r: Regular): readonly string[] => (r.station === "corsair" || SHADY.has(r.roll) ? ["Streetwise", "Deception", "Carouse"]
  : servesIn(r) || r.roll === 53 || r.roll === 56 ? ["Diplomat", "Admin", "Leadership"] : ["Broker", "Admin", "Diplomat", "Persuade"]);

/** Whether the call that is ours to make ourselves is still to be made. */
const ownCall = (g: GameState): boolean => !(g.ship.busy?.tasks ?? []).some((t) => t.kind === "call" && !t.who);

/** Who goes: "us", one of the crew, or null with nobody to send. Whoever we can best spare: neither the one who asks round nor the one who deals, if there is another, and the least skilled. */
export function whoCalls(g: GameState, crew: readonly CrewMember[], r: Regular): CrewMember | "us" | null {
  if (ownCall(g)) return "us";
  const here = inPort(g, crew), asks = workHand(here).name, deals = crewBroker(here).name, skills = callSkills(r);
  const best = (m: CrewMember) => Math.max(...skills.map((skill) => handOf(m, { skill, stats: ["SOC"] }).level));
  const spare = (m: CrewMember) => (m.name === asks || m.name === deals ? 1 : 0);
  // Out asking or dealing already.
  const taken = (m: CrewMember) => (m.name === asks && doing(g, "ask")) || (m.name === deals && doing(g, "buy", "sell"));
  return here.filter((m) => canAct(m) && !taken(m) && best(m) >= 1).sort((a, b) => spare(a) - spare(b) || best(a) - best(b))[0] ?? null;
}
