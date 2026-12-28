/**
 * Engineering: the ship herself, her power and fuel, maintenance, faults and repairs, software and refits.
 */
import { cr, signed, esc, andList, partyText, possessive, plural } from "../shared/text";
import { repairable, critEffect, thrustNow, type CombatState } from "../shared/combat/engine";
import { LOCATIONS, LOCATION_NAME } from "../shared/combat/ships";
import { body, buyLabel, updateBuyLabel, sidePanel, onButton } from "./html";
import { FAULT_NAME, chance, maintState, hullLost, upkeepCost, maintenanceCost, overhaulCost, overhaulHours, OVERHAUL_HOURS, lifeSupportCost, jumpDriveWorks, powerNow, jumpPowerNeed, jumpPowerShort, unpowered, replaceCost, replaceDays, repairerText, repairChance, repairerFor, hullTeam, hullHours, repairDM, sparesFree, yardRepairQuote, SPARES_PRICE, SPARES_RESALE, payMaintenance, overhaul, sellSpares, buySpares, yardRepair, replaceAtYard, repair, repairHull } from "../shared/upkeep";
import { S } from "./session";
import { hereOf } from "../shared/whereabouts";
import { fuelHere, servicesHere } from "../shared/services";
import { cargoTons } from "../shared/trade/market";
import { SHIP } from "../shared/ship";
import { systemOfWorld } from "../shared/universe";
import { bodiesFor, atStarport } from "../shared/bases";
import { bodyAt } from "../shared/travel";
import { surchargeAt, mortgageState } from "../shared/mortgage";
import { travelLabel } from "@planethex/gen/travel";
import { fuelButtons, portPricesNote, wireFuel } from "./fuelview";
import { worldTL, softwareOffers, softwareAboard, bandwidthUsed, SOFTWARE_DOES, runSoftwareAt, setSoftwareOn, buySoftware, type ForSale, stoppedBy } from "../shared/software";
import { chance as chance2D, handOf, UNTRAINED } from "../shared/skills";
import { hoursText } from "../shared/rules";
import { running, repairHerBlock, HER_FAULT, fitToMove, repairHer, yardMendsHer, herKind, herChance } from "../shared/missionplay";
import { escortHeld, escortJob, herFaults } from "../shared/escort";
import type { Patron } from "../shared/patrons";
import { herKm, stopBeside } from "../shared/pursuit";
import { dronesHtml } from "./prospectview";
import { readSettings } from "../shared/settings";
import { refitHtml, wireRefit, shipReturned } from "./refitview";
import { expertsOwned, expertsRunning, EXPERT_SKILLS, expertDoes, canRunExperts, EXPERT_LEVELS, expertOffers, buyExpert } from "../shared/expert";
import { replaceDrones } from "../shared/prospect";
import { jumpEngineer, jumpConditions } from "../shared/jumping";
import { moraleDM, payrollOf } from "../shared/payroll";
import { atStation } from "./atstation";
import { hullNodes } from "./shipview";
import { content, did, showMessage, switchTo, written } from "./shell";
import { courtFirst, tasksLeft, doing } from "../shared/tasks";
import type { GameState } from "../shared/game";
import { refineRate } from "../shared/gameclock";
import { writeGame } from "../shared/store";
import { honourText, paidText } from "../shared/honoured";

/** The last repair's outcome, kept across the redraw the repair causes. */
let repairNote = "";

// ---- Engineering: refits ------------------------------------------------------

type EngTab = "ship" | "refits";

let engTab: EngTab = "ship";

/** The ship back from the Ship Designer: her refit planned, and its page shown. */
export function shipBack(r: { key: string; text: string }): void {
  if (!S.game || !shipReturned(r)) return;
  engTab = "refits";
  switchTo("engineering");
  showMessage("Back from the Ship Designer: her refit is planned below, with what it costs. Nothing is done until you order it.", false);
}

/** In a fight, Engineering's damage report: what has been hit, how badly, what it does, and what is being done about it. */
function damageReport(c: CombatState): string {
  const me = c.ships.player;
  /** Damage the engineer can't touch in a fight (Core p171: hull and lost things need a yard or time). */
  const notInFight = new Set(["hull", "cargo", "fuel", "crew"]);
  const hit = LOCATIONS.filter((l) => (me.crits[l] ?? 0) > 0);
  const patched = LOCATIONS.filter((l) => (me.patched?.[l] ?? 0) > 0 && !(me.crits[l] ?? 0));
  const armourMax = me.armourMax ?? me.armour;
  const rows = [
    ...hit.map((l) => {
      const sev = me.crits[l]!, work = c.repairs[`player|${l}`] ?? 0;
      const status = !repairable(l, sev) ? (l === "weapon" ? "Each turret is repaired on its own" : notInFight.has(l) ? "Can't be fixed in the fight" : "Destroyed: to be replaced at a shipyard") : `${esc(me.crew.engineer.name)}, Engineer 8+ at DM${me.crew.engineer.dm - sev + work >= 0 ? "+" : "−"}${Math.abs(me.crew.engineer.dm - sev + work)}${work ? ` (+${work} for the work so far)` : ""}: ${Math.round(chance(me.crew.engineer.dm - sev + work) * 100)}% a try`;
      return `<tr><td class="loss">${LOCATION_NAME[l]}</td><td>Severity ${sev}</td><td>${esc(critEffect(l, sev))}</td><td>${status}</td></tr>`;
    }),
    ...patched.map((l) => `<tr><td>${LOCATION_NAME[l]}</td><td>Severity ${me.patched![l]}</td><td>${esc(critEffect(l, me.patched![l]!))}</td><td>Patched: holds for 1D hours</td></tr>`),
  ];
  const mountState = (m: (typeof me.mounts)[number]) => m.state === "ok" ? "ready" : m.state === "damaged" ? `<span class="loss">damaged (DM−1)</span>` : `<span class="loss">${m.state === "disabled" ? "knocked out" : "destroyed"}</span>`;
  return `
    <h3 class="red-head top">Damage control <span class="red-alert">${c.outcome ? "Stand down" : "Red alert"}</span></h3>
    <dl class="status">
      <dt>Hull</dt><dd${me.hull < me.hullMax ? ` class="loss"` : ""}>${me.hull} of ${me.hullMax} hull points</dd>
      <dt>Armour</dt><dd${me.armour < armourMax ? ` class="loss"` : ""}>${me.armour}${me.armour < armourMax ? ` of ${armourMax}` : ""}</dd>
      <dt>Thrust</dt><dd${thrustNow(c, "player") < me.thrust ? ` class="loss"` : ""}>${thrustNow(c, "player")} of ${me.thrust}</dd>
      <dt>Weapons</dt><dd>${me.mounts.map((m) => `${esc(m.label)}: ${mountState(m)}${m.groups.some((x) => x.sand) ? `, ${m.sand} sand` : ""}${m.groups.some((x) => x.missile) ? `, ${m.missiles} missiles` : ""}`).join("; ") || "none"}</dd>
      ${me.fuelLost > 0 ? `<dt>Fuel</dt><dd class="loss">${Math.round(me.fuelLost * 100)}% of the fuel lost</dd>` : ""}
      ${me.cargoLost > 0 ? `<dt>Cargo</dt><dd class="loss">${Math.round(me.cargoLost * 100)}% of the cargo lost</dd>` : ""}
      ${me.hurt > 0 ? `<dt>Crew</dt><dd class="loss">${me.hurt} hurt</dd>` : ""}
    </dl>
    ${rows.length ? `<table class="faults damage">
      <tr><th>Hit</th><th>How bad</th><th>Effect</th><th>Status</th></tr>${rows.join("")}</table>` : `<p class="note">No critical hits.</p>`}
    <p class="note">Repairs in the fight are ordered from Sensors, in the Actions step: the engineer's check is at DM−Severity, each failed try adding +1 to the next. A patch holds for 1D hours; the damage stays until it is properly repaired.</p>`;
}

const NO_SPARES = "Not without more spare parts";
/** Tons as shown: a tenth at most, rounded down (spares come in fifths of a ton, and the sums leave float dust like 9.0999…). */
const t1 = (x: number) => Math.floor(x * 10 + 1e-6) / 10;

/** A repair's odds, after its check: the chance a try, and what few spares (or none) do to it. */
const oddsText = (g: GameState, chance: number): string => `, ${Math.round(chance * 100)}% a try${g.ship.spares < 1 && chance > 0
  ? `<span class="m loss">${g.ship.spares > 0 ? `only ${t1(g.ship.spares)} t of spares aboard` : "no spare parts aboard"}: only the better rolls need ${g.ship.spares > 0 ? "so few" : "none"}</span>` : ""}`;

/** Engineering: the ship's status and maintenance desk. */
export function engineering(): () => void {
  const g = S.game!, u = S.universe!, here = hereOf(u, g);
  const ms = maintState(g);
  const { atPort, atBase, fx, yard, facility, fixes, spares, freeYard } = servicesHere(g, u, here);
  const yardName = atBase ? "the corsair base's yard" : facility && !yard ? "the maintenance facility" : "the starport's yard";
  /** How long an overhaul here takes, in words. */
  const weeks = overhaulHours(g, u) < OVERHAUL_HOURS ? "one week" : "two weeks";
  const faults = g.ship.faults ?? [];
  const lost = hullLost(g);
  const used = cargoTons(g), free = SHIP.cargoCapacity - used;
  const pay = payrollOf(S.crew);
  const moving = !!(g.ship.trip || g.ship.jump);
  /** Whether a fault (or the hull) is being worked on now. */
  const working = (id: string) => (g.ship.busy?.tasks ?? []).some((t) => (id === "hull" ? t.kind === "patch" || (t.kind === "yardRepair" && !!t.condition) : t.repairing === id || !!t.fixFaults?.includes(id)));
  const { system, names } = systemOfWorld(u, here, g.date);
  const bodies = bodiesFor(system, names, here);
  const at = bodyAt(g.ship.loc, bodies);
  // Flagged by the bank, services at Imperial A and B starports cost 10% more (not at a corsair base).
  const sur = atBase ? 1 : surchargeAt(g, here);
  // Stores (fuel, spare parts) and the yard (repairs, refits, the overhaul, spare parts) at the port's prices (ports.ts).
  const surYard = sur * (fx?.yard ?? 1), surSpares = sur * (fx?.stores ?? 1) * (fx?.yard ?? 1);
  // Engineering buys fuel at the port, and pumps water or melts ice once landed in the wilds (also at Piloting).
  const fuel = fuelHere(g, u, here, at, bodies.find((x) => x.main));
  // Fuel only: what is on its way into the tanks and when, and when the processor will have refined it all.
  const unref = Math.min(g.ship.fuel, g.ship.unrefined ?? 0);
  const incoming = g.ship.busy ? tasksLeft(g.ship.busy).filter((t) => (t.fuel ?? 0) > 0) : [];
  const rate = refineRate();
  const arrivingRaw = incoming.reduce((s, t) => s + (t.unrefined ?? 0), 0);
  const lastIn = Math.max(0, ...incoming.map((t) => t.left));
  // Refining runs on what is aboard now; what is still coming can only be refined once it is in.
  const allRefined = rate > 0 && unref + arrivingRaw > 0.5 ? Math.max(unref / rate, arrivingRaw > 0 ? lastIn : 0) + arrivingRaw / rate : 0;
  const fuelHtml = `
    ${incoming.map((t) => `<p>${esc(t.label)}: <b>${Math.round(t.fuel ?? 0)} t</b>${(t.unrefined ?? 0) > 0.5 ? " unrefined" : ""} in the tanks in <b>${travelLabel(t.left)}</b>.</p>`).join("")}
    ${unref + arrivingRaw > 0.5 ? (rate > 0
      ? `<p>Refining: ${Math.round(unref)} t unrefined aboard${arrivingRaw > 0.5 ? `, ${Math.round(arrivingRaw)} t more coming` : ""}; all refined in <b>${travelLabel(allRefined)}</b>.</p>`
      : `<p class="loss">${Math.round(unref + arrivingRaw)} t unrefined, and no fuel processor to refine it.</p>`) : ""}
    ${unref > 0.5 ? `<p class="note">A jump uses refined fuel if there is enough; any unrefined in it is DM−2 on the jump roll.</p>` : ""}
    ${fuel.length ? fuelButtons(fuel) : incoming.length ? ""
      : g.ship.fuel > SHIP.fuelCapacity - 1 ? `<p class="note">The tanks are full.</p>`
      : `<p class="note">No fuel to buy here. Class A and B starports sell refined fuel, C and D unrefined. Landed in the wilds by water or ice, it can be pumped aboard from here; skimming a gas giant is done at Piloting.</p>`}`;

  const maintHtml = ms.months
    ? `<p class="pay due">Maintenance ${ms.months === 1 ? "due" : `skipped ${ms.months} times (every four weeks)`}${ms.days < 0 ? ` since ${ms.due}` : " today"}: <b>${cr(ms.owed)}</b>
        <button type="button" class="act" id="paymaint" ${ms.canPay ? "" : `disabled title="The account is ${cr(Math.max(0, ms.owed - g.ship.credits))} short"`}>Pay for maintenance</button></p>`
    : `<p class="pay">Next maintenance ${ms.due}, in ${plural(ms.days, "day")}: ${cr(upkeepCost(g))} <span class="m">maintenance ${cr(maintenanceCost(g))} and life support ${cr(lifeSupportCost(g))}</span>.</p>`;
  const riskHtml = ms.risk
    ? `<p class="loss">While maintenance is skipped, every period rolls 2D + ${ms.risk}: on 8+ something breaks (${Math.round(chance(ms.risk) * 100)}% next period).</p>`
    : "";

  const etab = (id: EngTab, label: string) => `<button type="button" data-etab="${id}" class="${engTab === id ? "on" : ""}">${label}</button>`;
  const eshown = (id: EngTab) => (engTab === id ? "" : " hidden");
  /** Another ship's faults, for our crew and spares to mend: a lost ship's (a search and rescue), or that of one in our charge. */
  const herDamage = (p: Patron, name: string, note: string, more = "") => {
    const why = repairHerBlock(g, p, herKm(g, u, p));
    return `<fieldset class="group"><legend>The ${possessive(esc(name))} damage <span class="m">${possessive(esc(p.who))} mission</span></legend><table class="faults">
        ${herFaults(p.mission).map((f) => `<tr><td class="loss">${esc(HER_FAULT[f.kind])}<span class="m">${f.destroyed ? "destroyed" : `Severity ${f.severity}`}</span></td>
          <td>${f.destroyed ? "Only a shipyard can replace it." : `${esc(repairerText(g, S.crew, herKind(f)))} vs 8+${oddsText(g, herChance(g, S.crew, f))}`}</td>
          <td class="num">${f.destroyed ? "" : `<button type="button" class="small" data-herfix="${esc(f.id)}" data-job="${esc(p.id)}" ${why ?? (herChance(g, S.crew, f) === 0 ? NO_SPARES : null) ? `disabled title="${esc(why ?? NO_SPARES)}"` : ""}>Repair</button>`}</td></tr>`).join("")}
        </table><p class="note">${esc(note)}</p>${more}</fieldset>`;
  };
  const b = body(`${g.ship.combat ? damageReport(g.ship.combat) : ""}
    <nav class="subtabs">${etab("ship", "Ship")}${etab("refits", "Refits and software")}</nav>
    <div data-etab-panel="ship"${eshown("ship")}>
    ${repairNote ? `<p class="msg">${esc(repairNote)}</p>` : ""}
    <fieldset class="group"><legend>${esc(SHIP.type)} · ${esc(SHIP.name)}</legend>
    <dl class="status">
      <dt>Hull</dt><dd>${SHIP.tons.toLocaleString()} t, TL${SHIP.tl}${SHIP.streamline === "yes" ? ", streamlined" : SHIP.streamline === "partial" ? ", partially streamlined" : ", unstreamlined"} · ${SHIP.hullPoints - lost} of ${SHIP.hullPoints} hull points</dd>
      <dt>Manoeuvre drive</dt><dd>Thrust ${SHIP.thrust}${SHIP.thrust < SHIP.baseThrust ? ` <span class="loss">(of ${SHIP.baseThrust}: ${unpowered(g) ? "no power" : "damaged"})</span>` : ""}</dd>
      <dt>Jump drive</dt><dd>Jump-${SHIP.jump}${jumpDriveWorks(g) ? "" : ` <span class="loss">disabled</span>`}</dd>
      <dt>Power plant</dt><dd>${powerNow(g) < SHIP.power ? `${Math.round(powerNow(g))} of ${SHIP.power} Power <span class="loss">(damaged)</span>` : `${SHIP.power} Power`}; the jump drive needs ${Math.round(jumpPowerNeed())} to fire${jumpPowerShort(g) ? ` <span class="loss">: not enough</span>` : ""}</dd>
      <dt>Fuel</dt><dd>${Math.round(g.ship.fuel)} of ${SHIP.fuelCapacity} t: ${Math.round(g.ship.fuel - Math.min(g.ship.fuel, g.ship.unrefined ?? 0))} t refined, ${Math.round(Math.min(g.ship.fuel, g.ship.unrefined ?? 0))} t unrefined</dd>
      <dt>Fuel kit</dt><dd>${[SHIP.fuelScoops ? "fuel scoops" : "", SHIP.processorTons ? `${SHIP.processorTons} t processor (${SHIP.processorTons * 20} t a day)` : ""].filter(Boolean).join(", ") || "none"}</dd>
      <dt>Hold</dt><dd>${t1(used)} of ${SHIP.cargoCapacity} t, ${t1(g.ship.spares)} t of it spare parts</dd>
    </dl></fieldset>
    <fieldset class="group"><legend>Fuel</legend>${fuelHtml}</fieldset>
    <fieldset class="group"><legend>Faults</legend>
    ${faults.length || lost ? `<table class="faults">
      ${faults.map((f) => { return f.destroyed
        ? `<tr><td class="loss">${esc(f.text)}<span class="m">since ${f.since}</span></td>
        <td>A shipyard (class A or B): ${f.replaceCost ? paidText(replaceCost(g, f, surYard), freeYard) : "price on asking"}, ${plural(replaceDays(f, worldTL(here.uwp ?? "")), "day")}<span class="m">after the yard's other work</span>${!yard && f.kind === "jdrive" ? `<span class="m">No shipyard here: out in space, the SOS at Piloting brings a tow to one.</span>` : ""}</td>
        <td class="num"><button type="button" class="small" data-replace="${f.id}" ${!yard ? `disabled title="Only at a shipyard"` : working(f.id) ? `disabled title="Ordered: under way or waiting its turn"` : !f.replaceCost ? `disabled title="No yard can price it"` : g.ship.credits < replaceCost(g, f, surYard) ? `disabled title="Not enough credits"` : ""}>Replace</button></td></tr>`
        : `<tr><td class="loss">${esc(f.text)}<span class="m">since ${f.since}${(f.severity ?? 1) > 1 ? ` · Severity ${f.severity}` : ""}</span></td>
        <td>${esc(repairerText(g, S.crew, f.kind))} vs 8+${oddsText(g, repairChance(g, S.crew, f))}</td>
        <td class="num"><button type="button" class="small" data-repair="${f.id}" ${moving ? `disabled title="Not while under way"` : working(f.id) ? `disabled title="Being worked on"` : repairChance(g, S.crew, f) === 0 ? `disabled title="${NO_SPARES}"` : ""}>Repair</button></td></tr>`; }).join("")}
      ${lost ? `<tr><td class="loss">${plural(lost, "hull point")} lost</td><td>${(() => { const h = repairerFor(S.crew, "hull"), team = hullTeam(S.crew), hrs = hullHours(lost, team.length); return `${esc(repairerText(g, S.crew, "hull"))} vs 6+ (Routine), ${Math.round(chance2D(repairDM(g, h, true), 6) * 100)}% a try; up to 1 t of spares and an hour for each point${team.length > 1 ? `, ${team.length} working side by side (${esc(partyText(team.map((r) => r.who?.name ?? "")))})` : ""}: about ${plural(hrs, "hour")}`; })()}</td>
        <td class="num"><button type="button" class="small" id="repairhull" ${moving ? `disabled title="Not while under way: once the ship has stopped"` : sparesFree(g) < 1 ? `disabled title="${g.ship.spares < 1 ? (g.ship.spares > 0 ? `Only ${t1(g.ship.spares)} t of spare parts aboard: it takes a ton` : "No spare parts aboard") : "The spare parts aboard are for the repairs under way"}"` : working("hull") ? `disabled title="Already being patched"` : ""}>Patch the hull</button></td></tr>` : ""}
      </table>
      <p class="note">A repair is an Average (8+) check taking 1D hours; it needs up to a ton of spare parts (fewer the better the check). Whoever aboard does it best does it: Engineer in the part's speciality (another speciality counts as 0) or Mechanic, with the better of their characteristics; the hull is patched with Mechanic, by the best mechanic aboard with everyone in a maintenance role and any engineer who has Mechanic above 0, an hour a point each. The log keeps every roll.</p>
      ${(() => { const q = yardRepairQuote(g, surYard, fixes === "hull"); if (!q.hull && !q.faults.length) return fixes === "hull" && (g.ship.faults ?? []).length ? `<p class="note">${possessive(esc(here.name))} starport has limited repair facilities: the hull only.</p>` : "";
        return fixes ? `<p class="pay">Or have ${yardName} do it${fixes === "hull" ? " (the hull only here)" : ""}: ${[q.hull ? `${plural(q.hull, "hull point")}` : "", q.faults.length ? `${plural(q.faults.length, "fault")}` : ""].filter(Boolean).join(" and ")}, <b>${paidText(q.cost, freeYard)}</b>, ${hoursText(q.hours)}
          <button type="button" class="act" id="yardrepair" ${moving ? `disabled title="Not while under way"` : doing(g, "yardRepair") ? `disabled title="Under way now"` : g.ship.credits < q.cost ? `disabled title="Not enough credits"` : ""}>Shipyard repairs</button></p>
          <p class="note">The yard supplies the parts (at the spares price, plus 10% for the work) and its own people: no spares from the hold, no rolls. Destroyed parts are replaced separately.</p>`
          : `<p class="note">A starport can do this for a price: class A to C everything, class D the hull only.</p>`; })()}
      ` : `<p class="note">No faults reported. Repairs would fall to ${esc(repairerText(g, S.crew, "jdrive"))} for the jump drive, and the hull to ${esc(repairerText(g, S.crew, "hull"))}.</p>`}</fieldset>
    ${running(g).filter((p) => p.mission.rescue?.found && p.mission.rescue.faults?.length && p.mission.rescue.at === g.at && !p.mission.rescue.crewed && !p.mission.rescue.salvaged && !p.mission.rescue.stripped).map((p) => {
      // A crippled ship found on a search and rescue (missionplay.ts): her faults, repaired with our crew and spares.
      const r = p.mission.rescue!;
      return herDamage(p, r.ship.name, fitToMove(r, p.at) ?? "Fit to move: put a prize crew aboard from Comms, Contacts."); }).join("")}
    ${(() => {
      // The ship in our charge (escort.ts): the same repairs, or the yard's here.
      const p = escortJob(g), e = p?.mission.escort, work = p && e?.faults?.length ? yardMendsHer(g, u, p.id) : "";
      return p && e?.faults?.length ? herDamage(p, e.name, escortHeld(g, true) ?? "Fit to go on.", `<p><button type="button" class="small" id="yardher" data-job="${esc(p.id)}" ${typeof work === "string" ? `disabled title="${esc(work)}"` : ""}>Have a shipyard mend her</button> <span class="m">at her owners' cost, 1D days</span></p>`) : ""; })()}
    ${dronesHtml(g, atStarport(g.ship.loc) && !g.ship.trip)}
    <fieldset class="group"><legend>Maintenance</legend>
    ${maintHtml}${riskHtml}
    ${freeYard ? `<p class="gain">Maintenance, the annual overhaul, yard repairs and parts replaced here: ${honourText(freeYard)}. Life support and spare parts are still paid.</p>` : ""}
    <p>Annual overhaul at a shipyard (a class A or B starport) or a maintenance facility: last ${g.ship.lastOverhaul}, due by ${ms.overhaulDue}${ms.overhaulDays < 0
        ? ` <span class="loss">(overdue by ${plural(-ms.overhaulDays, "day")}${ms.overhaulLate ? `: +${ms.overhaulLate} on the Poor Maintenance roll` : "; the first four weeks add nothing to the Poor Maintenance roll"})</span>`
        : ` <span class="${ms.overhaulDays <= 28 ? "soon" : ""}">(${ms.overhaulDays === 0 ? "today" : `in ${plural(ms.overhaulDays, "day")}`})</span>`}.
      ${yard || facility ? `<button type="button" class="small" id="overhaul" ${(() => { const o = doing(g, "overhaul") ? "Under way now" : overhaul(g, u, surYard); return typeof o === "string" ? `disabled title="${esc(o)}"` : ""; })()}>Overhaul here · ${cr(overhaulCost(g, surYard))}${freeYard ? " life support, the yard's work free" : ""} · ${weeks}</button>` : ""}</p>
    <details class="why how"><summary>How this works</summary><p class="note">The overhaul keeps the ship in the yard for two weeks (Classic Traveller's figure; the 2022 books give none), or one at a maintenance facility. ${freeYard ? "Berthing is free here" : "Berthing is charged weekly meanwhile"}; the bridge HUD can fast-forward it. It doesn't mend faults or hull damage: Shipyard repairs does.</p></details>
    ${sur > 1 ? `<p class="loss">The bank has flagged the ship for missed mortgage payments: services at this starport cost 10% more.</p>` : ""}
    ${fx ? portPricesNote(fx) : ""}
    <p class="note">Automatic payment is ${readSettings().autoPayMaintenance ? "on" : "off"} (Settings).</p>
    </fieldset><fieldset class="group"><legend>Spare parts</legend>
    <p class="${g.ship.spares < 1 ? "soon" : ""}">Aboard: <b>${t1(g.ship.spares)} t</b>${g.ship.spares < 1 ? " (repairs need up to a ton each, the better the roll the less)" : ""} · ${t1(free)} t free in the hold</p>
    ${spares ? (() => { const most = Math.floor(free * 5) / 5, start = Math.min(1, most), price = Math.round(SPARES_PRICE * surSpares);
      return `<p><input type="range" class="slider" id="sparetons" min="0.2" step="0.2" max="${Math.max(0.2, most)}" value="${Math.max(0.2, start)}" data-price="${price}" ${most >= 0.2 ? "" : "disabled"}><output>${Math.max(0.2, start)}</output> t at ${cr(price)} a ton
      <button type="button" class="small" id="buyspares" ${most < 0.2 ? `disabled title="The hold is full"` : g.ship.credits < price * 0.2 ? `disabled title="Not enough credits: ${cr(g.ship.credits)}"` : ""}>${buyLabel(Math.max(0.2, start), price)}</button></p>`
      // Parts a repair under way will use aren't for sale (upkeep.ts sparesFree).
      + (() => { const have = Math.floor(sparesFree(g) * 5 + 1e-6) / 5, back = Math.round(SPARES_PRICE * SPARES_RESALE);
        return have >= 0.2 ? `<p><input type="range" class="slider" id="selltons" min="0.2" step="0.2" max="${have}" value="0.2" data-price="${back}" data-verb="Sell"><output>0.2</output> t at ${cr(back)} a ton, half the price
      <button type="button" class="small" id="sellspares">${buyLabel(0.2, back, "Sell")}</button></p>` : ""; })(); })() : `<p class="note">Bought and sold at starports, and at naval and scout bases.</p>`}
    </fieldset><fieldset class="group"><legend>Running costs, every four weeks</legend>
    <dl class="status"><dt>Salaries</dt><dd>${cr(pay)}</dd><dt>Maintenance</dt><dd>${cr(maintenanceCost(g))}</dd>
      <dt>Life support</dt><dd>${cr(lifeSupportCost(g))} <span class="m">Cr1,000 for each of ${SHIP.staterooms} staterooms and each of ${S.crew.filter((m) => !m.dead).length} crew</span></dd>
      <dt>Mortgage</dt><dd>${cr((mortgageState(g).left > 0 ? mortgageState(g).payment : 0))}</dd>
      <dt>Total</dt><dd><b>${cr(pay + upkeepCost(g) + (mortgageState(g).left > 0 ? mortgageState(g).payment : 0))}</b></dd></dl>
    <p class="note">Maintenance and life support are one bill. Berthing is charged weekly while docked or landed at a starport (see the log).</p></fieldset>
    </div>
    <div data-etab-panel="refits"${eshown("refits")}>
    <div id="refit">${refitHtml(g, here)}</div>
    <fieldset class="group"><legend>Software</legend>
    ${(() => {
      const sold = atPort && /^[AB]/.test(here.uwp ?? ""), tl = worldTL(here.uwp ?? "");
      const offers = sold ? softwareOffers(g, tl, sur) : [];
      const aboard = softwareAboard(g);
      return `<p>Computer: Processing ${SHIP.processing}, ${bandwidthUsed(g)} of it in use · sensors ${esc(SHIP.sensors)} (DM${signed(SHIP.sensorDM)} to every sensor check)${SHIP.repairDrones ? " · repair drones aboard" : ""}</p>
      <table class="trade"><tr><th>Aboard</th><th class="num">Bandwidth</th><th>In a fight</th><th></th></tr>
        ${aboard.map((x) => `<tr><td>${esc(x.label)}${x.runs ? "" : `<span class="m${x.short ? " loss" : ""}">not running: ${esc(x.why ?? "")}</span>`}</td>
          <td class="num">${x.apart ? `<span title="Jump Control is weighed on its own, not against the rest">${x.bandwidth} <span class="m">apart</span></span>`
            : x.runs ? `${x.bandwidth}` : `<span class="m">${x.bandwidth}</span>`}</td>
          <td>${x.pkg ? `<span class="m">${esc(SOFTWARE_DOES[x.pkg](x.level!))}${x.pkg === "autoRepair" && !SHIP.repairDrones ? " (no repair drones aboard: it does nothing)" : ""}</span>` : `<span class="m">nothing in a fight</span>`}</td>
          <td class="num">${!x.pkg ? "" : x.runs ? `<button type="button" class="small" data-softrun="${x.pkg}:0">Switch off</button>`
            : `<button type="button" class="small" data-softlevel="${x.pkg}:${x.level}" ${x.fits ? "" : `disabled title="The computer hasn't the room for it beside what runs before it"`}>Run this</button>`}</td></tr>`).join("")}</table>
      <p class="note">Each package runs, in the order listed, at the highest level owned that the computer has the bandwidth for beside the rest; Run this picks a lower one instead. Every level bought is kept, so a lower one can run on a smaller computer. Switch one off to make room for another: Fire Control and Advanced Fire Control don't add together.</p>
      ${sold ? `<table class="trade"><tr><th>For sale</th><th class="num">TL</th><th class="num">Bandwidth</th><th class="num">Price</th><th></th></tr>
        ${offers.map((o) => `<tr${o.owned ? ` class="owned"` : ""}><td>${esc(o.label)}<span class="m">${esc(o.does)}${o.displaces ? `<span class="loss"> · would stop ${esc(o.displaces.join(" and "))} running</span>` : ""}</span></td><td class="num">${o.tl}</td><td class="num">${o.bandwidth}</td><td class="num">${cr(o.cost)}</td>
          <td class="num"><button type="button" class="small" data-software="${o.pkg}:${o.level}" ${o.why ? `disabled title="${esc(o.why)}"` : ""}>${o.owned ? "Owned" : "Buy"}</button></td></tr>`).join("")}</table>
        <p class="note">A level bought is kept beside those owned already. Everything but Jump Control shares the computer's Processing (Core p161, High Guard pp72-75). Auto-Repair needs repair drones: fit them above.</p>`
        : `<p class="note">Ship software is sold at class A and B starports.</p>`}`;
    })()}</fieldset>
    <fieldset class="group"><legend>Expert software</legend>
    ${(() => {
      const sold = atPort && /^[AB]/.test(here.uwp ?? ""), owned = expertsOwned(g), running = expertsRunning(g);
      const rows = EXPERT_SKILLS.filter((s) => owned[s]).map((s) => `<tr><td>Expert ${esc(s)}/${owned[s]}${running[s] ? "" : `<span class="m loss">not running: no room on the computer</span>`}</td>
        <td class="num">${owned[s]}</td><td><span class="m">${esc(expertDoes(s, owned[s]!))}</span></td></tr>`).join("");
      return `<p class="note">Expert software mimics a skill (Core p110): someone without the skill checks as if they had it at the package's level less one; someone with it gets DM+1. Only checks made with INT or EDU. ${canRunExperts() ? "The ship's Intellect package runs it, with the bandwidth the ship software leaves." : `<span class="loss">The ship's computer has no Intellect package, so it can't run Expert software.</span>`}</p>
      ${rows ? `<table class="trade"><tr><th>Aboard</th><th class="num">Bandwidth</th><th>Does</th></tr>${rows}</table>` : `<p class="m">None aboard.</p>`}
      ${sold ? `<div class="row"><select id="expskill">${EXPERT_SKILLS.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("")}</select>
        <select id="explevel">${EXPERT_LEVELS.map((l) => `<option value="${l}">/${l}</option>`).join("")}</select>
        <button type="button" class="small" id="buyexpert">Buy</button> <span class="m" id="expwhy"></span></div>`
        : `<p class="note">Expert software is sold at class A and B starports.</p>`}`;
    })()}</fieldset>
    </div>`);
  wireRefit(b, here);
  // Held for trial, the ship is in the law's hands: the yard won't touch her (tasks.ts courtFirst).
  const court = courtFirst(g);
  if (court) for (const x of b.querySelectorAll<HTMLButtonElement>("#yardrepair, #overhaul, #buyspares, #sellspares, #yardher, #buyexpert, [data-replace], [data-software]")) { x.disabled = true; x.title = court; }
  // Expert software: the price and whether it can be had, for the skill and level picked.
  const expSkill = b.querySelector<HTMLSelectElement>("#expskill"), expLevel = b.querySelector<HTMLSelectElement>("#explevel");
  const expOffer = () => expertOffers(S.game!, worldTL(here.uwp ?? ""), sur).find((o) => o.skill === expSkill!.value && o.level === Number(expLevel!.value));
  const expShow = () => {
    const o = expOffer(), btn = b.querySelector<HTMLButtonElement>("#buyexpert")!, why = b.querySelector<HTMLElement>("#expwhy")!;
    if (!o) return;
    btn.textContent = o.owned ? "Owned" : `Buy for ${cr(o.cost)}`;
    btn.disabled = !!o.why || !!court;
    why.textContent = o.why ?? `TL${o.tl}, bandwidth ${o.bandwidth}: ${expertDoes(o.skill, o.level)}`;
  };
  if (expSkill && expLevel) {
    expSkill.addEventListener("change", expShow);
    expLevel.addEventListener("change", expShow);
    expShow();
    b.querySelector<HTMLButtonElement>("#buyexpert")!.addEventListener("click", () => {
      const o = expOffer();
      if (!o || o.why || !confirm(`Buy ${o.label} for the ship's computer?\n\n${cr(o.cost)}.`)) return;
      written(buyExpert(S.game!, o.skill, o.level, worldTL(here.uwp ?? ""), sur));
    });
  }
  for (const t of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-etab]")) {
    t.addEventListener("click", () => {
      engTab = t.dataset.etab as EngTab;
      for (const x of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-etab]")) x.classList.toggle("on", x === t);
      for (const panel of b.querySelectorAll<HTMLElement>("[data-etab-panel]")) panel.hidden = panel.dataset.etabPanel !== engTab;
    });
  }

  repairNote = "";
  let attempt = 0;
  const msg = (t: string) => { repairNote = t; };
  wireFuel(b, fuel);
  b.querySelector<HTMLInputElement>("#sparetons")?.addEventListener("input", (e) => updateBuyLabel(e.target as HTMLInputElement));
  b.querySelector<HTMLInputElement>("#selltons")?.addEventListener("input", (e) => updateBuyLabel(e.target as HTMLInputElement));
  onButton(b, (el) => {
    if (el.dataset.fuel) {
      return; // wireFuel handles it
    } else if (el.id === "paymaint") {
      written(payMaintenance(S.game!));
    } else if (el.id === "overhaul") {
      const cost = overhaulCost(S.game!, surYard);
      if (!confirm(`Overhaul the ship here?

${cr(cost)}${freeYard ? " for life support, the yard's work free" : ""}, and the ship stays in the yard for ${weeks}${freeYard ? "" : " (berthing is charged weekly meanwhile)"}.${S.game!.ship.faults?.length ? "\n\nIt doesn't mend faults: Shipyard repairs does." : ""}`)) return;
      written(overhaul(S.game!, u, surYard));
    } else if (el.id === "sellspares") {
      const t = Math.round(Number(b.querySelector<HTMLInputElement>("#selltons")!.value) * 10) / 10;
      written(sellSpares(S.game!, t));
    } else if (el.id === "buyspares") {
      const t = Math.round(Number(b.querySelector<HTMLInputElement>("#sparetons")!.value) * 10) / 10;
      written(buySpares(S.game!, t, free, surSpares));
    } else if (el.id === "yardrepair") {
      const hullOnly = fixes === "hull", q = yardRepairQuote(S.game!, surYard, hullOnly);
      if (!confirm(`Have ${yardName} repair the ship${hullOnly ? "'s hull" : ""}?

${paidText(q.cost, freeYard)}, and ${hoursText(q.hours)} in the yard.`)) return;
      written(yardRepair(S.game!, surYard, hullOnly, yardName));
    } else if (el.dataset.softlevel) {
      const [pkg, level] = el.dataset.softlevel.split(":");
      writeGame(runSoftwareAt(S.game!, pkg as ForSale, Number(level)));
    } else if (el.dataset.softrun) {
      const [pkg, on] = el.dataset.softrun.split(":");
      writeGame(setSoftwareOn(S.game!, pkg as ForSale, on === "1"));
    } else if (el.dataset.software) {
      const [pkg, level] = el.dataset.software.split(":");
      const o = softwareOffers(S.game!, worldTL(here.uwp ?? ""), sur).find((x) => x.pkg === pkg && x.level === Number(level));
      if (!o || !confirm(`Buy ${o.label} for the ship's computer?

${cr(o.cost)}.${(() => { const off = stoppedBy(S.game!, o.pkg, o.level); return off.length ? ` The computer hasn't the room for everything: ${andList(off)} will stop running.` : ""; })()}`)) return;
      written(buySoftware(S.game!, pkg as ForSale, Number(level), worldTL(here.uwp ?? ""), sur));
    } else if (el.dataset.replace) {
      const f = (S.game!.ship.faults ?? []).find((x) => x.id === el.dataset.replace), days = f && replaceDays(f, worldTL(here.uwp ?? ""));
      if (!f || !confirm(`Have the yard fit a new ${f.kind === "weapon" ? `weapon${f.mount ? ` (${f.mount})` : ""}` : FAULT_NAME[f.kind]}?\n\n${paidText(replaceCost(S.game!, f, surYard), freeYard)}, and ${plural(days!, "day")} in the yard.`)) return;
      written(replaceAtYard(S.game!, el.dataset.replace, worldTL(here.uwp ?? ""), surYard));
    } else if (el.dataset.repair) {
      // Short of spares, say so before the time is spent.
      const f = (S.game!.ship.faults ?? []).find((x) => x.id === el.dataset.repair);
      if (f && S.game!.ship.spares < 1 && !confirm(`${S.game!.ship.spares > 0 ? `Only ${Math.floor(S.game!.ship.spares * 10 + 1e-6) / 10} t of spare parts aboard` : "No spare parts aboard"}: the repair only works on a good enough roll (${Math.round(repairChance(S.game!, S.crew, f) * 100)}% a try). Spare parts are Cr100,000 a ton at a starport.

Try anyway?`)) return;
      const r = repair(S.game!, S.crew, el.dataset.repair, ++attempt + Math.floor(S.game!.hour * 60));
      msg(r.text); writeGame(r.g);
    } else if (el.dataset.herfix) {
      const fault = el.dataset.herfix, job = el.dataset.job!;
      const r = repairHer(stopBeside(S.game!, u), S.crew, job, fault, ++attempt + Math.floor(S.game!.hour * 60));
      did(r, (x) => { msg(x.text); writeGame(x.g); });
    } else if (el.id === "yardher") {
      written(yardMendsHer(S.game!, u, el.dataset.job!));
    } else if (el.id === "replace-drones") {
      written(replaceDrones(S.game!));
    } else if (el.id === "repairhull") {
      const r = repairHull(S.game!, S.crew, ++attempt + Math.floor(S.game!.hour * 60));
      msg(r.text); writeGame(r.g);
    }
  });

  // The jump-drive check, before each jump.
  const e = jumpEngineer(S.crew);
  const jdm = (e ? handOf(e, { skill: "Engineer", spec: "j-drive", stats: ["EDU"] }).dm : UNTRAINED) + moraleDM(g) + jumpConditions(g, 0).dms.reduce((t, x) => t + x.dm, 0);
  const last = g.ship.lastJump;
  const engSide = sidePanel("Engineering", `
    ${atStation("engineering")}
    <div data-hull></div>
    <h3>Jump drive</h3>
    <p>Each jump is an Easy (4+) Engineer (j-drive) check, EDU, with the plot's Effect carried over (DM+1 for a bare success, up to +3). ${esc(e?.name ?? "Nobody")} makes it ${Math.round(chance(jdm + 1, 4) * 100)}% of the time on a bare plot${maintState(g).months ? `, ${plural(maintState(g).months, "month")} behind on maintenance` : ""}. Unrefined fuel is DM−2; jumping inside 100 diameters DM−4, inside 10 DM−8.</p>
    ${last ? `<h3>Last jump</h3><p>${esc(last.summary)}</p><ol class="log">${last.checks.map((c) => `<li>${esc(c)}</li>`).join("")}</ol>` : ""}`);
  // Our ship herself at the top, as on Admin's Accounts (shipview.ts).
  engSide.querySelector("[data-hull]")?.replaceWith(...hullNodes());
  content.append(b, engSide);
  return () => {};
}
