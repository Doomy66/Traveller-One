/**
 * The call for help of a lawful ship we attack (the user's, 17 December 2026): made once, as we order her to heave to or
 * open fire on her, and rolled there in the fight's log and the ship's. Standing down (fights.ts) tells the law of it.
 */
import { check, say, theirShips, type CombatState } from "./engine";
import { beatsJam, bestPlaced, jammingDMs } from "../sensing";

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
  const her = s.ships.pirate, radio = check(s, her.crew.sensors.name, "Electronics (comms): call for help", [{ label: "Electronics", dm: her.crew.sensors.dm }], 8);
  const block = check(s, op, "Electronics (comms): jam her call", jam, 8), out = beatsJam(radio.total, block.total), need = Math.max(8, block.total + 1);
  say(s, "pirate", `The ${her.name} calls for help: ${out ? `it gets out${dark && named ? ", with our name in it" : ""}` : "nobody hears her"} (${radio.total}; she needed ${need}${need > 8 ? `, to beat our jamming's ${block.total}` : ""}).`, { ...radio, target: need, effect: radio.total - need });
  s.call = { out, named, ...(sighting ? { sighting } : {}), lines: s.log.slice(from).map((l) => l.text) };
}
