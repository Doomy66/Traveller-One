/** The crew who are out calling on somebody we know (calls.ts), and those still to be had for work in port. */
import type { CrewMember } from "./crew";
import type { GameState } from "./game";

export function inPort(g: GameState, crew: readonly CrewMember[]): readonly CrewMember[] {
  const out = (g.ship.busy?.tasks ?? []).flatMap((t) => (t.who ? [t.who] : []));
  return out.length ? crew.filter((m) => !out.includes(m.name)) : crew;
}
