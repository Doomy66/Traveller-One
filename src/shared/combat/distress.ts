/**
 * The call for help of a lawful ship we attack (the user's, 17 December 2026): made once, as we order her to heave to or
 * open fire on her, and rolled there in the fight's log and the ship's. Standing down (fights.ts) tells the law of it.
 */
import { check, say, theirShips, type CombatState, type Roll } from "./engine";
import { foeOf } from "./foes";
import { handWorking, type CombatShip } from "./ships";
import { beatsJam, bestPlaced, jammingDMs, radioOf } from "../sensing";
import { signed } from "../text";

/** A roll in words, for the ship's log, which has no dice of its own to show: who made it, the dice and the DMs (the reviews: only the totals were given). */
const rolled = (r: Roll): string => { const d = r.dice.reduce((a, b) => a + b, 0); return `${r.who}, 2D ${d} ${signed(r.total - d)} = ${r.total}`; };

/** A call for help against another ship's jamming: Electronics (comms), 8+ and over the jammer's, each made by her radio hand. `roll` and `why` for the log. */
function radioed(s: CombatState, caller: CombatShip, jammer: CombatShip, whose: "our" | "their") {
  const by = radioOf(caller), hand = radioOf(jammer), radio = check(s, by.name, "Electronics (comms): call for help", handWorking(by, "Electronics (comms)"), 8);
  const block = check(s, hand.name, "Electronics (comms): jam the call", jammingDMs(jammer, s.round, hand), 8), need = Math.max(8, block.total + 1);
  return { out: beatsJam(radio.total, block.total), roll: { ...radio, target: need, effect: radio.total - need },
    why: `(${rolled(radio)}; ${whose === "our" ? "she" : "we"} needed ${need}${need > 8 ? `, to beat ${whose} jamming: ${rolled(block)}` : ""})` };
}

/**
 * Our own call for help, as they come for us (the user's, 17 December 2026): not to the law itself. Nobody comes in time,
 * but once it is out they lose a little of their nerve (pirates.ts).
 */
export function callOurselves(s: CombatState): CombatState {
  // Not against the law, nor a power's patrol stopping us to search the hold (the corners run, in Combat training).
  const take = foeOf(s.foe).take;
  if (s.by === "player" || take.arrest || take.search) return s;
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
      say(s, "pirate", `The ${best.w.ship.name} ${named ? "makes out who we are through our jamming" : "can't make out who we are"}: ${hers.total}, and she needed ${Math.max(8, ours.total + 1)}${ours.total >= 8 ? ` to beat our jamming (${rolled(ours)})` : ""}.`, { ...hers, target: Math.max(8, ours.total + 1), effect: hers.total - Math.max(8, ours.total + 1) });
    }
  }
  const her = s.ships.pirate, { out, roll, why } = radioed(s, her, us, "our");
  // Dark, but she knew us from before: say so, not the transponder (N2's playtest).
  if (dark && s.knewUs) sighting = `the ${her.type} ${her.name} knew us from before`;
  say(s, "pirate", `The ${her.name} calls for help: ${out ? `it gets out${dark && named ? ", with our name in it" : ""}` : "nobody hears her"} ${why}.`, roll);
  s.call = { out, named, ...(sighting ? { sighting } : {}), lines: s.log.slice(from).map((l) => l.text) };
}
