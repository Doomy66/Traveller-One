/**
 * The call for help of a lawful ship we attack (the user's, 17 December 2026): made once, as we order her to heave to or
 * open fire on her, and rolled there in the fight's log and the ship's. Standing down (fights.ts) tells the law of it.
 */
import { check, say, theirShips, type CombatState } from "./engine";
import { foeOf } from "./foes";
import type { CombatShip } from "./ships";
import { beatsJam, bestPlaced, jammingDMs, radioOf } from "../sensing";

/** A call for help against another ship's jamming: Electronics (comms), 8+ and over the jammer's, each made by her radio hand. `roll` and `why` for the log. */
function radioed(s: CombatState, caller: CombatShip, jammer: CombatShip, whose: "our" | "their") {
  const by = radioOf(caller), hand = radioOf(jammer), radio = check(s, by.name, "Electronics (comms): call for help", [{ label: "Electronics", dm: by.dm }], 8);
  const block = check(s, hand.name, "Electronics (comms): jam the call", jammingDMs(jammer, s.round, hand), 8), need = Math.max(8, block.total + 1);
  return { out: beatsJam(radio.total, block.total), roll: { ...radio, target: need, effect: radio.total - need }, why: `(${radio.total}; ${whose === "our" ? "she" : "we"} needed ${need}${need > 8 ? `, to beat ${whose} jamming's ${block.total}` : ""})` };
}

/**
 * Our own call for help, as they come for us (the user's, 17 December 2026): not to the law itself. Nobody comes in time,
 * but once it is out they lose a little of their nerve (pirates.ts).
 */
export function callOurselves(s: CombatState): CombatState {
  if (s.by === "player" || foeOf(s.foe).take.arrest) return s;
  const { out, roll, why } = radioed(s, s.ships.player, s.ships.pirate, "their"), text = `We call for help: ${out ? "it gets out, and they know it" : "nobody hears us"} ${why}.`;
  say(s, "player", text, roll);
  s.ourCall = { out, text };
  return s;
}

/**
 * Running dark, the best placed of those we attack first tries to make out who we are: Electronics (sensors), 8+ and
 * over our jamming. Then her radio: Electronics (comms), 8+ and over our jamming, or nobody hears it.
 */
export function callForHelp(s: CombatState, dark: boolean): void {
  const us = s.ships.player, jam = jammingDMs(us, s.round), op = us.crew.sensors.name;
  const from = s.log.length;
  let named = !dark || !!s.knewUs, sighting: string | undefined;
  if (dark && !s.knewUs) {
    const best = bestPlaced(us, theirShips(s).map((x) => ({ name: x.ship.name, ship: x.ship, band: s.range })));
    if (best) {
      const hers = check(s, `the ${best.w.ship.name}`, "Electronics (sensors): who are we?", best.dms, 8), ours = check(s, op, "Electronics (sensors): jam her sensors", jam, 8);
      named = beatsJam(hers.total, ours.total);
      sighting = `the ${best.w.ship.type} ${best.w.ship.name} ${named ? "worked out who we were" : "couldn't tell who we were"}`;
      say(s, "pirate", `The ${best.w.ship.name} ${named ? "makes out who we are through our jamming" : "can't make out who we are"}: ${hers.total}, and she needed ${Math.max(8, ours.total + 1)}${ours.total >= 8 ? ` to beat our jamming's ${ours.total}` : ""}.`, { ...hers, target: Math.max(8, ours.total + 1), effect: hers.total - Math.max(8, ours.total + 1) });
    }
  }
  const her = s.ships.pirate, { out, roll, why } = radioed(s, her, us, "our");
  say(s, "pirate", `The ${her.name} calls for help: ${out ? `it gets out${dark && named ? ", with our name in it" : ""}` : "nobody hears her"} ${why}.`, roll);
  s.call = { out, named, ...(sighting ? { sighting } : {}), lines: s.log.slice(from).map((l) => l.text) };
}
