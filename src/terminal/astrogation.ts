/**
 * Astrogation: the star map, the course, and plotting and making the jump.
 */
import { chartRows, installationRows } from "./pilotmap";
import { now } from "../shared/gameclock";
import { openOffers } from "../shared/patrons";
import { viewAndSide } from "./html";
import { findBox, wireFind } from "./findworld";
import { isBerthed } from "../shared/travel";
import { kmBetween } from "../shared/distance";
import { signed, esc, cr, plural, possessive } from "../shared/text";
import { lanesAlong } from "../shared/lanes";
import { systemOfWorld, subsectorOfWorld, unpublishedOf, parsecs, type Universe, type World } from "../shared/universe";
import { escortHeld, escortJob } from "../shared/escort";
import { S } from "./session";
import { planetDetail } from "@planethex/gen/detail";
import { worldSettings } from "@planethex/gen/system";
import { uwpBreakdown } from "@planethex/gen/describe";
import { starsLabel } from "@planethex/gen/star";
import { arrivesDry, LONG_JUMP_HOURS, jumpTargets, aimNameOf, jumpChance, jumpDMs, jumpConditions, plotTo, engageJump, jumpBlock } from "../shared/jumping";
import { bodyByKey } from "../shared/bodies";
import { tenths } from "../shared/trade/cargo";
import { fuelLacks, wantedMarks } from "../shared/trade/contraband";
import { fuelAt } from "../shared/refuel";
import { SHIP } from "../shared/ship";
import { type GameState } from "../shared/game";
import { hereOf, shipClear, shipShadow } from "../shared/whereabouts";
import { content, showMessage, switchTo, freshShow } from "./shell";
import { plotCourse, fuelPlanFor, jumpFuel, jumpRange, portFuelOf } from "../shared/route";
import { ROUTE_TARGET_KEY } from "../shared/keys";
import { hoursToStop, travelLabel } from "@planethex/gen/travel";
import { cantFly } from "../shared/course";
import { jumpDriveWorks, jumpPowerShort, maintState } from "../shared/upkeep";
import { moraleDM } from "../shared/payroll";
import { missionWorlds, lostShipHeld } from "../shared/missionplay";
import { atStation } from "./atstation";
import { V } from "./view";
import { mountStarMap } from "./starmap";
import { busyText, plottingNow } from "../shared/tasks";
import { writeGame } from "../shared/store";
import { cancelTasks } from "../shared/fastforward";

/** A world's profile read out position by position, by PlanetHex. */
function worldInfo(u: Universe, w: World): string {
  const { system } = systemOfWorld(u, w, S.game!.date, S.game!.hour);
  const detail = planetDetail(w.seed, w.uwp, worldSettings(system));
  const rows = uwpBreakdown(w.uwp, detail) ?? [];
  const allegiance = w.holder ?? u.allegianceNames.get(w.allegiance) ?? w.allegiance;
  const zone = w.zone === "A" ? "Amber" : w.zone === "R" ? "Red" : "";
  return `
    <p class="world"><b>${esc(w.name)}</b> <span class="uwp">${w.uwp}</span>
      ${zone ? `<span class="zone ${w.zone}">${zone} zone</span>` : ""}</p>
    <p class="where">${w.at} · ${esc(subsectorOfWorld(u, w))} · ${esc(allegiance)}</p>
    ${(() => {
      // Foreven's unknown worlds and the like: what PlanetHex made up because the published map has nothing.
      const un = unpublishedOf(u, w), what = un.name && un.profile ? "name and profile" : un.name ? "name" : un.profile ? "profile" : "";
      return what ? `<p class="m">Not on the published map: the ${what} rolled by PlanetHex.</p>` : "";
    })()}
    <dl>
      ${rows.map((r) => `<dt>${r.label}</dt><dd>${r.digit} <span class="m">${esc(r.meaning)}</span></dd>`).join("")}
      <dt>Trade</dt><dd>${w.trade.map((t) => `<span title="${esc(t.label)}">${t.code}</span>`).join(" ") || "none"}</dd>
      <dt>Stars</dt><dd>${starsLabel(w.stars)}</dd>
      <dt>Gas giants</dt><dd>${w.pbg.gasGiants}</dd>
      ${w.bases ? `<dt>Bases</dt><dd>${w.bases}</dd>` : ""}
      ${installationRows(w)}${chartRows(u, w)}
    </dl>`;
}

/**
 * Where this ship can refuel (refuel.ts fuelAt): at the body `key` in the system (the Arrive at choice: "main" for
 * the main world), or with no key, anywhere in it. Refined where it is sold; otherwise what there is of Unrefined
 * (a port that sells it), Wild Refuelling (water or ice where wildWater allows it: hydrographics 1+, no good port,
 * Law Level under 6, a hull that can land in its air) and Gas Giant (one to skim, with fuel scoops); or No Fuel.
 */
function refuel(w: World, key?: string): string {
  const u = S.universe!, date = S.game!.date, { system } = systemOfWorld(u, w, date), bodies = jumpTargets(u, w, date);
  const at = key === undefined ? bodies : [bodyByKey(bodies, key)].filter((b): b is NonNullable<typeof b> => !!b);
  const lacks = fuelLacks(S.game!, w);
  const has = new Set(at.flatMap((b) => fuelAt(b, system, lacks)));
  const here = has.has("Refined") ? "Refined" : (["Unrefined", "Wild Refuelling", "Gas Giant"] as const).filter((x) => has.has(x)).join(", ") || "No Fuel";
  if (key === undefined || has.has("Refined")) return here;
  // Aimed at one body: what the rest of the system offers, and where, so a gas giant past the main world isn't missed.
  const where = new Map<string, string[]>();
  for (const b of bodies) {
    if (at.includes(b)) continue;
    for (const f of fuelAt(b, system, lacks)) if (!has.has(f)) where.set(f, [...(where.get(f) ?? []), b.name]);
  }
  const named = (n: string[]) => n.length > 2 ? `${n.slice(0, 2).join(", ")} and ${n.length - 2} more` : n.join(" and ");
  const others = (["Refined", "Unrefined", "Wild Refuelling", "Gas Giant"] as const).filter((f) => where.has(f)).map((f) => `${f} (${named(where.get(f)!)})`);
  const unscooped = !SHIP.fuelScoops && bodies.some((b) => b.kind === "giant") ? "a gas giant, but no fuel scoops to skim it" : "";
  const elsewhere = [...others, ...(unscooped ? [unscooped] : [])].join(", ");
  return elsewhere ? `${here} · elsewhere in the system: ${elsewhere}` : here;
}

// ---- Astrogation ---------------------------------------------------------

/** The destination chosen at Astrogation, kept across the redraws a plot or a tick of the clock cause. */
export let astroTarget: string | null = null;

/**
 * The body chosen in the "Arrive at" list, for the system the next jump goes to (a cancel redraws the page). Kept by
 * that system, not the course's end: on a course, a gas giant picked to skim at one stop is not the aim at the next.
 */
let astroAim: { at: string; key: string; since: string } | null = null;

/** The last arrival, as a mark: an aim picked before it is stale (playtest: a gas giant picked on day 203 was still the aim on 336). */
const lastArrival = (g: GameState) => { const a = g.ship.arrivals?.[0]; return a ? `${a.at}|${a.date}` : ""; };

export function astrogation(): () => void {
  const u = S.universe!, here = hereOf(u, S.game!);
  const { view, side } = viewAndSide(content);

  const g0 = S.game!;
  const isClear = shipClear(g0, u) && !g0.ship.trip, depth = isClear ? 0 : shipShadow(g0, u);
  const grounded = isBerthed(g0.ship.loc);
  // Where in the next system the jump is aimed (set for each course drawn, below): the main world unless chosen otherwise.
  const running = plottingNow(g0)?.plot;
  let aim = "main";

  const aimName = (w: World, key: string, date: string): string => aimNameOf(u, w, key, date);

  const range = jumpRange(S.game!), charge = escortJob(S.game!)?.mission.escort;
  const herLimit = charge && range < SHIP.jump ? `<p class="note">No jump longer than the ${esc(charge.name)} can make while she is in our charge: Jump-${range}.</p>` : "";
  /** Whether a jump goes along a trade lane, and how busy (lanes.ts): the course planner keeps to them where it can, unless switched to direct courses. */
  const laneNote = (from: World, to: World) => { const n = lanesAlong(u, from, to); return n ? ` · on a trade lane, ${n < 1 ? "under one ship" : plural(Math.round(n), "ship")} a day` : ""; };
  const render = (target: World | null, course: World[] | null) => {
    astroTarget = target?.at ?? null;
    // Shared with the bridge, for the rumours on the route (route.ts routeStopsOf).
    try { if (astroTarget) localStorage.setItem(ROUTE_TARGET_KEY, astroTarget); else localStorage.removeItem(ROUTE_TARGET_KEY); } catch { /* no storage */ }
    let plot = `<p class="note">Click a system, or find one by name, to plot a course. Drag to pan, wheel to zoom.</p>`;
    // With a course: the next jump's card (its aim and its Plot or Jump button), shown first, and the stops on the way.
    let card = "", stops = "";
    if (target) {
      const d = parsecs(here, target);
      if (!course) {
        // Why not: a gap too wide to jump, or nowhere to refuel on the way.
        const anyCourse = plotCourse(u, here, target, range);
        plot = `<dl><dt>Distance</dt><dd>${d} pc</dd></dl><p class="note">No course: ${anyCourse
          ? `the jumps are short enough, but the ship can't refuel on the way (${anyCourse.length - 1} jumps, through systems with no starport fuel${SHIP.fuelScoops ? " or gas giant" : ""}${SHIP.fuelScoops ? "" : "; this ship has no fuel scoops to skim gas giants"}).`
          : `there is a gap wider than Jump-${range} on the way.`}</p>${herLimit}`;
      } else {
        const legs = course.slice(1).map((s, i) => ({ to: s, pc: parsecs(course[i]!, s) }));
        const next = legs[0]!;
        // A body picked in the list for this system wins, so a redraw never undoes the choice; then a plot to it, under
        // way or made (so its Cancel button stays with it); else the main world, or at a stop on the way whose port sells
        // no fuel, a gas giant to skim (the user's, 29 November 2026). Only for this system: an aim picked or plotted for
        // the stop before isn't carried on to the next.
        const giant = legs.length > 1 && SHIP.fuelScoops && !portFuelOf(next.to) ? jumpTargets(u, next.to, g0.date).find((b) => b.kind === "giant") : undefined;
        // Picked only for the next jump: once a jump has been made since, it's forgotten.
        if (astroAim && astroAim.since !== lastArrival(g0)) astroAim = null;
        aim = (astroAim?.at === next.to.at ? astroAim.key : null)
          ?? (running?.to === next.to.at ? running.target : null)
          ?? (g0.ship.plot?.to === next.to.at ? g0.ship.plot.target : null) ?? giant?.key ?? "main";
        if (!jumpTargets(u, next.to, g0.date).some((b) => (b.main ? "main" : b.key) === aim)) aim = "main";
        const need = jumpFuel(next.pc);
        const plotted = g0.ship.plot && g0.ship.plot.to === next.to.at && g0.ship.plot.target === aim ? g0.ship.plot : null;
        const enough = S.game!.ship.fuel >= need;
        const plotting = plottingNow(S.game!);
        plot = `
          <dl><dt>Distance</dt><dd>${d} pc</dd>
            <dt>Jumps</dt><dd>${legs.length}, about ${legs.length} week${legs.length > 1 ? `s · ${legs.reduce((t, l) => t + l.pc, 0)} pc in all` : ""}</dd></dl>${herLimit}`;
        // Each stop on the way, the destination last: opened, the system's details and its map; the next one open.
        stops = `<h3>Stops</h3><ol class="stops">${legs.map((l, i) => `<li><details${i === 0 ? " open" : ""}>
            <summary><b>${esc(l.to.name)}</b>${l.to === target ? " (destination)" : ""} <span class="m">J-${l.pc} · ${jumpFuel(l.pc)} t · refuel: ${refuel(l.to, "main")}${laneNote(course[i]!, l.to)}</span></summary>
            ${worldInfo(u, l.to)}
            <button type="button" class="small viewstop" data-at="${l.to.at}">View ${possessive(esc(l.to.name))} system map</button>
          </details></li>`).join("")}</ol>`;
        card = `
          <div class="nextjump">
          <h3>Next jump</h3>
          <p class="world"><b>J-${next.pc} to ${esc(next.to.name)}</b> <span class="m">${need} t fuel${legs.length > 1 ? ` · 1 of ${legs.length}` : ""}</span></p>
          <label class="m" for="aim">Arrive at</label>
          <select id="aim" class="aim">${jumpTargets(u, next.to, g0.date).map((b) =>
            `<option value="${b.main ? "main" : b.key}" ${((b.main ? "main" : b.key) === aim) ? "selected" : ""}>${esc(b.name)}${b.main ? " (main world)" : b.kind === "giant" ? " (gas giant)" : b.kind === "moon" ? " (moon)" : ""}</option>`).join("")}
          </select>
          <p class="m">Fuel there: ${refuel(next.to, aim)}</p>
          ${(() => {
            // Not the main world: how far it is from there to the port, at our Thrust (playtest: 19 days from Hefry-2, with passengers and a deadline aboard).
            if (aim === "main") return "";
            const bs = jumpTargets(u, next.to, g0.date), b = bodyByKey(bs, aim), m = bs.find((x) => x.main);
            if (!b || !m || !SHIP.thrust) return "";
            const h = hoursToStop(kmBetween(b, m), SHIP.thrust);
            return h >= 24 ? `<p class="loss">${esc(b.name)} is ${travelLabel(h)} from ${esc(m.name)} at Thrust ${SHIP.thrust} (as the two lie today).</p>` : "";
          })()}
          ${plotted ? `<p class="roll ${plotted.ok ? "ok" : "bad"}">${esc(plotted.check)}</p>` : ""}
          ${!enough ? `<p class="loss">Not enough fuel for this jump: it needs ${need} t and the tanks hold ${tenths(S.game!.ship.fuel)} t. The course can be plotted; buy fuel at Engineering, or skim or take on water at Piloting, before jumping.</p>` : arrivesDry(S.game!, need) ? `<p class="loss">After this jump the tanks hold ${tenths(S.game!.ship.fuel - need)} t, and the power plant burns ${tenths(LONG_JUMP_HOURS * SHIP.plantFuelPerHour)} t in a long week in Jump Space. The power can fail on the way: everyone aboard takes 1D damage a day, and she arrives adrift, with no drive and no guns. Take on more fuel first.${maintState(S.game!).risk > 1 ? " And her maintenance is overdue: a leak could lose a tenth of her tanks or more." : ""}</p>` : ""}
          ${S.game!.ship.combat && !S.game!.ship.plot
              ? `<button type="button" class="act" disabled>Too late to plot</button>
                 <p class="note">Jumping out of a fight takes a plot finished before it began: the clock stands still until the fight is over.</p>`
            : plotting && plotting.plot!.to === next.to.at && plotting.plot!.target === aim
              ? `<button type="button" class="act" disabled>${esc(plotting.label)}…</button>
                 <button type="button" class="small" id="cancelplot">Cancel the plot</button>
                 <p class="note">Under way: ${esc(busyText(S.game!))}. The bridge HUD can fast-forward it.</p>`
            : plotting
              ? `<button type="button" class="act" id="plot">Plot this instead</button>
                 <p class="note">${esc(plotting.label)} is under way; this stops it and plots the jump here instead.</p>`
            : !plotted || !plotted.ok
              ? `<button type="button" class="act" id="plot">${plotted ? "Plot again" : "Plot the jump"}</button>
                 <details class="why"><summary>Why?</summary><p class="note">Easy (4+) Astrogation, EDU, ${next.pc} parsec${next.pc > 1 ? "s" : ""}: DM −${Math.max(1, next.pc)}. Takes 1D × 10 minutes, about half an hour. Its Effect carries into the jump's check (a task chain).</p></details>`
              : cantFly(S.game!, S.crew)
                ? `<button type="button" class="act" data-icon="✨" disabled>Can't jump</button><p class="note">${esc(cantFly(S.game!, S.crew)!)}.</p>`
              : jumpBlock(S.game!)
                ? `<button type="button" class="act" data-icon="✨" disabled>Can't jump yet</button><p class="note">${esc(jumpBlock(S.game!)!)}.</p>`
              : S.game!.ship.combat
                ? `<button type="button" class="act" data-icon="✨" disabled>Red alert: jump from Sensors</button>
                   <p class="note">In a fight, <b>Jump out</b> is on the fight's panel at Sensors, with Surrender: the engineer's action in the Actions step, under way or not.</p>`
              : g0.ship.trip
                ? `<button type="button" class="act" data-icon="✨" disabled>Under way</button>
                   <p class="note">Plotted. Jump once the ship has arrived or stopped (Piloting).</p>`
                : S.game!.ship.busy
                  ? `<button type="button" class="act" data-icon="✨" disabled>Busy: ${esc(busyText(S.game!))}</button>`
                : !enough
                  ? `<button type="button" class="act" data-icon="✨" disabled>Not enough fuel: need ${need} t</button>`
                : !jumpDriveWorks(S.game!)
                  ? `<button type="button" class="act" data-icon="✨" disabled>Jump drive disabled</button>
                     <p class="note">Poor maintenance broke it. Repair it at Engineering.</p>`
                : jumpPowerShort(S.game!)
                  ? `<button type="button" class="act" data-icon="✨" disabled>Not enough power</button>
                     <p class="note">${esc(jumpPowerShort(S.game!)!)}. Repair the power plant at Engineering.</p>`
                : escortHeld(S.game!, true) ?? lostShipHeld(S.game!)
                  ? `<button type="button" class="act" data-icon="✨" disabled>She can't jump with us</button><p class="note">${esc((escortHeld(S.game!, true) ?? lostShipHeld(S.game!))!)}.</p>`
                  // Docked or landed: no jump from a berth or the ground (the books are silent; a house rule). Inside a
                  // jump shadow in space: a last resort (Companion p149, DM-4 within 100 diameters, DM-8 within 10), kept
                  // out of the way behind a closed line, the way out being to travel clear first.
                  : !isClear
                    ? `<button type="button" class="act" data-icon="✨" disabled>Clear the jump shadow first</button>
                       <p class="note">${grounded ? `${g0.ship.loc.mode === "docked" ? "Docked" : "Landed"}: a ship jumps only out in space. ` : ""}Travel clear of the jump shadows at Piloting, 100 diameters out, then jump from there.</p>
                       ${grounded ? "" : `<details class="desperate"><summary>Jump from here anyway</summary><div class="shadow-warn"><span class="icon" aria-hidden="true">⚠️</span><p><b>Inside ${depth === 2 ? "10" : "100"} diameters.</b> The jump drive's check is at DM−${depth === 2 ? 8 : 4} (${Math.round(jumpChance(jumpDMs(S.crew, plotted.effect ?? 0, depth, jumpConditions(S.game!, need).dms, moraleDM(S.game!)).dms) * 100)}% on target), and a failure is a misjump: days late, far from the target, or parsecs off course. Spacers try it only in the most desperate circumstances.</p></div>
                         <button type="button" class="small danger" id="jump" data-shadow="${depth}">Jump inside ${depth === 2 ? "10" : "100"} diameters (DM−${depth === 2 ? 8 : 4}) to ${esc([next.to.name, aimName(next.to, aim, g0.date)].filter(Boolean).join(", "))}</button></details>`}`
                  : `<button type="button" class="act" id="jump">Jump to ${esc([next.to.name, aimName(next.to, aim, g0.date)].filter(Boolean).join(", "))}</button>
                   <details class="why"><summary>Why?</summary><p class="note">${(() => {
                     const j = jumpDMs(S.crew, plotted.effect ?? 0, 0, jumpConditions(S.game!, need).dms, moraleDM(S.game!));
                     const shown = j.dms.filter((x) => x.dm !== 0).map((x) => `${signed(x.dm)} ${x.label}`).join(", ");
                     return `The jump: Easy (4+) Engineer (j-drive), ${esc(j.hand.name)}: ${esc(shown)}. ${Math.round(jumpChance(j.dms) * 100)}% to arrive on target. Failed by 1, 1D days late; by 2, 1D × 100 diameters from the target; worse, a misjump of 1D × 1D parsecs.`;
                   })()}</p></details>`}
          </div>`;
      }
    }
    const file = u.path.split(/[\\/]/).pop() ?? "";
    // With a destination picked, it and the course come first, the current system below them.
    // With a course plotted, the current system folds away below it.
    const currentHtml = `${card ? `<details class="fold"><summary>Current system: ${esc(here.name)}</summary>` : "<h3>Current system</h3>"}${worldInfo(u, here)}
      <h3>Fuel</h3>
      <dl><dt>In tanks</dt><dd>${Math.round(S.game!.ship.fuel)} of ${SHIP.fuelCapacity} t</dd><dt>In this system</dt><dd>${refuel(here)}</dd>
        <dt>Credits</dt><dd>${cr(S.game!.ship.credits)}</dd></dl>
      <p class="note">Buy fuel at Engineering, docked or landed at a starport; skim a gas giant or take on water in the wilds at Piloting.</p>${card ? "</details>" : ""}`;
    const courseHtml = `<h3>Course</h3>
      ${findBox("find", "Find a system by name or hex")}
      ${target ? missionWorlds(S.game!, u).filter((m) => m.at === target.at).map((m) => `<p class="mission-note">Mission: ${esc(m.why)}</p>`).join("") : ""}${target ? (() => { const why = wantedMarks(S.game!, u)(target); return why ? `<p class="wanted-note">⚠ Wanted here: ${esc(why)}. Its ports will try to arrest us.</p>` : ""; })() : ""}${plot}${stops}`;
    side.innerHTML = `
      <h2>Astrogation</h2>
      ${atStation("astrogation")}
      ${card}
      ${g0.ship.lastJump ? `<details class="fold"><summary>Last jump: ${esc(g0.ship.lastJump.summary)}</summary>
        ${g0.ship.lastJump.checks.map((c) => `<p class="roll">${esc(c)}</p>`).join("")}</details>` : ""}
      ${card ? `${courseHtml}${currentHtml}`
        : target ? `<h3>Destination</h3>${worldInfo(u, target)}<button type="button" class="small" id="viewsys">View its system map</button>${courseHtml}${currentHtml}` : `${courseHtml}${currentHtml}`}
      <p class="note">${esc(u.name)}, read from ${esc(file)}. No hex grid is drawn; jumps are still counted in hexes.</p>`;
    wireFind(side.querySelector<HTMLInputElement>("#find"), (w) => map.select(w, true));
    side.querySelector<HTMLButtonElement>("#viewsys")?.addEventListener("click", () => { if (target) { V.pilotView = target.at === S.game!.at ? null : target.at; switchTo("piloting"); } });
    // A stop on the course: its system map, at Piloting.
    for (const b of side.querySelectorAll<HTMLButtonElement>(".viewstop")) b.addEventListener("click", () => {
      const at = b.dataset.at!;
      V.pilotView = at === S.game!.at ? null : at; switchTo("piloting");
    });
    side.querySelector<HTMLSelectElement>("#aim")?.addEventListener("change", (e) => {
      aim = (e.target as HTMLSelectElement).value;
      astroAim = course?.[1] ? { at: course[1].at, key: aim, since: lastArrival(S.game!) } : null;
      render(target, course);
    });
    side.querySelector<HTMLButtonElement>("#cancelplot")?.addEventListener("click", () => {
      writeGame(cancelTasks(S.game!, (t) => t.kind === "plot"));
    });
    side.querySelector<HTMLButtonElement>("#plot")?.addEventListener("click", () => {
      const next = course![1]!;
      const planned = plotTo(S.game!, S.crew, u, here, next, aim, target?.at);
      V.longCourseTo = course!.length > 2 ? target?.at ?? null : V.longCourseTo === target?.at ? V.longCourseTo : null;
      writeGame(planned);
    });
    side.querySelector<HTMLButtonElement>("#jump")?.addEventListener("click", (e) => {
      // Something come up since the button was drawn.
      const block = jumpBlock(S.game!);
      if (block) { showMessage(`${block}.`); return; }
      // Inside a jump shadow (Companion p149): DM-4, or DM-8 within 10 diameters, asked first with the odds.
      const depth = Number((e.currentTarget as HTMLElement).dataset.shadow ?? 0) as 0 | 1 | 2;
      if (depth) {
        const g1 = S.game!, next = course![1]!, j = jumpDMs(S.crew, g1.ship.plot?.effect ?? 0, depth, jumpConditions(g1, jumpFuel(parsecs(here, next))).dms, moraleDM(g1));
        if (!confirm(`Jump from inside ${depth === 2 ? 10 : 100} diameters?

The Engineer (j-drive) check is at DM-${depth === 2 ? 8 : 4}: ${Math.round(jumpChance(j.dms) * 100)}% to arrive on target. Failed by 1, 1D days late; by 2, 1D x 100 diameters from the target; worse, a misjump of 1D x 1D parsecs.`)) return;
      }
      // Work offered and not answered is gone once we jump.
      const open = openOffers(now(S.game!));
      if (open.length && !confirm(`Jump without answering ${open.length === 1 ? "this offer" : `these ${open.length} offers`}?\n\n${open.map((p) => `${p.who}: ${p.mission.text}, ${cr(p.mission.pay)}`).join("\n")}\n\nThey won't be there once we have gone.`)) return;
      writeGame(engageJump(S.game!, S.crew, u, here, course![1]!, aim, { shadow: depth }));
    });
  };
  // Courses go only where the fuel allows, refuelling at ports that sell it or gas giants the ship can skim.
  const map = mountStarMap(view, u, here, { jump: range, onSelect: render, fuel: fuelPlanFor(S.game!, u), marks: () => missionWorlds(S.game!, u), corsairs: () => S.game!.ship.corsairs ?? [], ruins: () => (S.game!.ship.ruins ?? []).map((r) => ({ at: r.site.at, got: !!r.site.got })), wanted: () => wantedMarks(S.game!, u),
    lanes: { on: !g0.ship.directCourses, set: (on) => { const { directCourses: _d, ...ship } = S.game!.ship; writeGame({ ...S.game!, ship: on ? ship : { ...ship, directCourses: true } }); } } });
  // Opened afresh with a plot made or under way, the system it was plotted for; redrawn in place,
  // the destination chosen before the redraw (if the ship has not moved off since).
  const plotNow = plottingNow(S.game!)?.plot ?? S.game!.ship.plot;
  const plotHex = plotNow ? plotNow.dest ?? plotNow.to : null;
  const keptHex = V.astroFocus ?? (freshShow ? plotHex : null) ?? astroTarget ?? plotHex;
  V.astroFocus = null;
  const kept = keptHex ? u.byHex.get(keptHex) ?? null : null;
  if (kept && kept !== here) map.select(kept); else render(null, null);
  return () => map.dispose();
}
