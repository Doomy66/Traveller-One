/**
 * Refitting the ship at a yard, from Engineering.
 */
import { appError, onButton } from "./html";
import { appFiles } from "../shared/appfiles";
import { cr, signed, esc, possessive, plural } from "../shared/text";
import { courtFirst } from "../shared/tasks";
import { fitOf, quoteRefit, freeKit, kitDue, kitBy, MOUNT_KINDS, MOUNTS, TURRET_WEAPON_KINDS, TURRET_WEAPONS, BARBETTE_KINDS, BARBETTES, SENSOR_GRADES, SENSORS, computersFor, CAT_LABEL, moveMount, orderRefit, type Fit, type RefitContext } from "../shared/refit";
import { type GameState } from "../shared/game";
import type { World } from "../shared/universe";
import { berthsOf, aboard, inBrigs, podsInHold } from "../shared/trade/passengers";
import { S } from "./session";
import { compartmentsOf } from "../shared/trade/contraband";
import { atMarket, portAt, cargoTons, canTrade } from "../shared/trade/market";
import { atCorsairBase } from "../shared/corsair";
import { portEffects, shipyardLacking, portFeature } from "../shared/ports";
import { worldTL } from "../shared/software";
import { surchargeAt } from "../shared/mortgage";
import { dockedBase, SURPLUS_PRICE } from "../shared/bases";
import { SHIP, readShipChoice, writeShipChoice, thrustOf, jumpOf } from "../shared/ship";
import type { OtherCat } from "../shared/redesign";
import type { FaultKind } from "../shared/upkeep";
import { starportOf } from "../shared/starport";
import { showMessage } from "./shell";
import { parse as parseDesign, serialise as serialiseDesign } from "@shipdesign/io/save";
import { FLAT_SYSTEMS, type MountKind, type TurretWeapon, type BarbetteWeapon } from "@shipdesign/rules/index";
import type { Design } from "@shipdesign/engine/design";
import { authorityOf } from "../shared/law";
import { realmName } from "../shared/polity";
import { periodOf } from "../shared/calendar";
import { writeGame } from "../shared/store";
import { hasShipyard } from "../shared/services";

/** The refit being planned, over the design it was planned on (dropped if the design changes), and her as drawn again in the Ship Designer (shipReturned), if she was. */
let refitDraft: { base: string; fit: Fit; drawn?: Design } | null = null;

/** The ship opened in the Ship Designer, in a window of the game's (electron main.cjs edit-in-shipdesigner; the user's, 22 December 2026). */
async function editInShipDesigner(): Promise<void> {
  const choice = readShipChoice();
  try {
    if (await appFiles()?.editInShipDesigner?.(choice.design, choice.name)) showMessage(`The ${choice.name} is open in the Ship Designer. Save her there (its Save button) and she comes back here as a planned refit, priced; save as often as you like.`, false);
  } catch (err) {
    showMessage(appError("open the Ship Designer", err), true);
  }
}

/** The ship saved in the Ship Designer: a refit planned, for the player to price and order. False if it can't be one. */
export function shipReturned(r: { key: string; text: string }): boolean {
  const drawn = parseDesign(r.text), choice = readShipChoice();
  if (!drawn) { showMessage("What came back from the Ship Designer could not be read as a ship.", true); return false; }
  if (r.key !== choice.design) { showMessage(`The ${choice.name} has changed since she was sent to the Ship Designer: open her there again from Engineering, Refits.`, true); return false; }
  refitDraft = { base: choice.design, fit: fitOf(drawn), drawn };
  return true;
}

/** What the refit checks against: the yard here (or this world's TL, to plan by), the hold, the berths, the account, and the kit owed in this polity (fitted free). */
function refitContext(g: GameState, here: World, design: Design): RefitContext {
  const be = berthsOf(g, S.crew);
  const comp = compartmentsOf(g);
  // The yard's prices here (ports.ts): dearer at a private port, or with piracy in the region.
  const yardK = atMarket(g) && !atCorsairBase(g) && S.universe ? portEffects(here, periodOf(g.date), portAt(S.universe, g, here)).yard : 1;
  const broken: Partial<Record<FaultKind, OtherCat>> = { mdrive: "thrust", jdrive: "jump", power: "plant" };
  return { tl: worldTL(here.uwp ?? ""), classA: starportOf(here.uwp, here.seed).cls === "A", driveFaults: (g.ship.faults ?? []).flatMap((f) => broken[f.kind] ?? []), credits: g.ship.credits, surcharge: surchargeAt(g, here) * yardK, cargo: cargoTons(g), fuel: g.ship.fuel,
    ...(dockedBase(g) === "naval" ? { surplus: SURPLUS_PRICE } : {}),
    ...(S.universe ? { free: freeKit(g, design, authorityOf(here).id) } : {}),
    inConcealed: comp.inConcealed, inFuel: comp.inFuel, quirkConcealed: comp.concealed - SHIP.concealedTons,
    crewInRooms: be.crewInRooms, marines: S.crew.filter((m) => m.post === "marine").length, passengerRooms: be.passengerRooms, low: aboard(g).low - podsInHold(g), weaponFaults: (g.ship.faults ?? []).filter((f) => f.kind === "weapon").length, inBrig: inBrigs(g) };
}

/** Why no refit can be ordered here and now, if it can't. */
function refitBar(g: GameState, here: World): string | null {
  const court = courtFirst(g);
  if (court) return `${court}.`;
  if (g.ship.trip || g.ship.jump) return "Not while under way.";
  // A naval base fits navy-surplus weapons (bases.ts): no shipyard needed for those.
  const naval = dockedBase(g) === "naval";
  if (!naval && !(atMarket(g) && canTrade(here) && hasShipyard(here.profile.starport))) return "Refits are done at a shipyard: docked or landed at a class A or B starport (or navy-surplus weapons at a naval base).";
  if (!naval && shipyardLacking(here)) return `${possessive(here.name)} starport has no shipyard (${portFeature(here)?.name}).`;
  return null;
}

export function refitHtml(g: GameState, here: World): string {
  const choice = readShipChoice(), design = parseDesign(choice.design)!;
  if (!refitDraft || refitDraft.base !== choice.design) refitDraft = { base: choice.design, fit: fitOf(design) };
  const f = refitDraft.fit, ctx = refitContext(g, here, design), q = quoteRefit(design, f, ctx, refitDraft.drawn), bar = refitBar(g, here), free = q.changed && !q.jobs.length;
  const mcr = (n: number) => cr(n * 1_000_000);
  // The services' kit owed here is fitted whatever the yard's tech level (refit.ts freeKit): no "not here" on it.
  const tlHere = (id: string, tl: number) => (ctx.free?.has(id) ? undefined : tl);
  const opt = (v: string, label: string, on: boolean, tl?: number) => `<option value="${v}"${on ? " selected" : ""}>${esc(label)}${tl && tl > ctx.tl ? ` (TL${tl}: not here)` : ""}</option>`;
  const others = (design.weapons ?? []).filter((w) => w.kind !== "turret" && w.kind !== "barbette");
  const hp = q.after.hardpoints;
  // Moving a hardpoint up or down: free and at once, the ship's own order (refit.ts moveMount). Not with turrets added,
  // taken out or changed in the plan (the rows would not be the ship's), nor while the drills are mining.
  const why = moveBlocked(g, design, f);
  const arrows = (i: number) => {
    const btn = (dir: "up" | "down", sym: string, tip: string) => `<button type="button" class="small arrow" data-rf="${dir}:${i}" ${why ? `disabled title="${esc(why)}"` : `title="${tip}"`}>${sym}</button>`;
    return `${i > 0 ? btn("up", "▲", "Move up a place: its gunner is picked before the one above it now") : ""}${i < f.mounts.length - 1 ? btn("down", "▼", "Move down a place: its gunner is picked after the one below it now") : ""}`;
  };
  const rows = f.mounts.map((m, i) => {
    const kind = m.kind === "turret" ? m.mount : "barbette";
    const mountSel = `<select data-rf="mount:${i}">${MOUNT_KINDS.map((k) => opt(k, `${MOUNTS[k].label} · ${mcr(MOUNTS[k].cost)}`, kind === k, MOUNTS[k].tl)).join("")}${opt("barbette", "Barbette (5 t)", kind === "barbette")}</select>`;
    const weapons = m.kind === "turret"
      ? Array.from({ length: MOUNTS[m.mount].weapons }, (_, k) => `<select data-rf="w:${i}:${k}">${opt("", "empty", !m.weapons[k])}${TURRET_WEAPON_KINDS.map((w) => opt(w, `${TURRET_WEAPONS[w].label} · ${mcr(TURRET_WEAPONS[w].cost)}`, m.weapons[k] === w, TURRET_WEAPONS[w].tl)).join("")}</select>`).join(" ")
      : `<select data-rf="bw:${i}">${BARBETTE_KINDS.map((w) => opt(w, `${BARBETTES[w].label} · ${mcr(BARBETTES[w].cost)}`, m.weapon === w, BARBETTES[w].tl)).join("")}</select>`;
    const pop = m.kind === "turret" ? `<label class="m"><input type="checkbox" data-rf="pop:${i}"${m.popUp ? " checked" : ""}> pop-up</label>` : "";
    return `<tr><td class="order">${i + 1} ${arrows(i)}</td><td>${mountSel}</td><td>${weapons}</td><td>${pop}</td><td class="num"><button type="button" class="small" data-rf="del:${i}">Remove</button></td></tr>`;
  }).join("");
  const num = (id: string, v: number, max?: number) => `<input type="number" class="tons" data-rf="${id}" min="0" step="1"${max !== undefined ? ` max="${max}"` : ""} value="${v}">`;
  const row = (label: string, a: string | number, b: string | number) => `<tr><td>${label}</td><td class="num">${a}</td><td class="num">${a === b ? b : `<b>${b}</b>`}</td></tr>`;
  const roles = [...new Set([...q.before.crew, ...q.after.crew].map((c) => c.label))];
  const crewOf = (s: typeof q.before, l: string) => s.crew.filter((c) => c.label === l).reduce((t, c) => t + c.count, 0);
  const dm = (n: number) => `DM${signed(n)}`;
  return `
    <details class="why how"><summary>How this works</summary><p class="note">Minor refits (High Guard) at a class A or B starport's shipyard: turrets and barbettes, sensors, computer, prospecting and boarding gear, fuel kit and accommodation. Fitting something costs 1.1 times its price; only taking something out, a tenth of what it cost. Each job takes a day for each MCr1 it costs (the book's build rate), less at a yard of TL12 and up (90% of the time at TL12, down to 50% at TL16), at least a day, one after another; the yard works on one ship's order at a time, so a refit waits its turn behind repairs and parts being replaced, and runs alongside the annual overhaul (house rule: the book's tenth of the ship's build time, however little is done, ran to weeks). Hull, armour, drives and power plant can't be changed.</p></details>
    ${appFiles()?.editInShipDesigner ? `<p><button type="button" class="small" data-rf="designer">Edit her in the Ship Designer</button>
      <span class="m">opens her in a window of its own · anything but the hull and armour can change · Save there brings her back here as a planned refit</span></p>` : ""}
    ${refitDraft.drawn ? `<p class="gain">Planned from the Ship Designer: what she comes to is at the foot of this page. Her software and ammunition stay as they are.</p>` : ""}
    <fieldset class="group"><legend>Hardpoints <span class="m">${hp.used} of ${hp.available} ${hp.firmpoints ? "firmpoints" : "hardpoints"} in use after</span></legend>
    ${f.mounts.length ? `<table class="trade refit"><tr><th>#</th><th>Mount</th><th>Weapons</th><th></th><th></th></tr>${rows}</table>
      <p class="m">The gunners take the guns in this order, the best gunner the first. Moving one up or down costs nothing and takes no time.</p>` : `<p class="note">No turrets or barbettes.</p>`}
    <p><button type="button" class="small" data-rf="add" ${hp.used >= hp.available ? `disabled title="Every hardpoint is in use"` : ""}>Add a turret</button>
      ${others.length ? `<span class="m">Also aboard, not refitted here: ${others.map((w) => esc(w.kind === "bay" ? `${w.size} bay` : w.kind === "pointDefence" ? "point defence" : w.kind === "blackGlobe" ? "black globe" : w.kind)).join(", ")}</span>` : ""}</p>
    </fieldset><fieldset class="group"><legend>Sensors and computer</legend>
    <p>Sensors <select data-rf="sensors">${SENSOR_GRADES.map((s) => opt(s, `${SENSORS[s].label} · ${dm(SENSORS[s].dm)} · ${SENSORS[s].tons} t, ${SENSORS[s].power} power · ${mcr(SENSORS[s].cost)}`, f.sensors === s, tlHere(`sensors:${s}`, SENSORS[s].tl))).join("")}</select></p>
    ${design.computer ? `<p>Computer <select data-rf="proc">${computersFor(design).map((c) => opt(String(c.processing), `${c.label} · ${mcr(c.cost)}`, f.processing === c.processing, c.tl)).join("")}</select>
      <label class="m"><input type="checkbox" data-rf="fib"${f.fib ? " checked" : ""}> hardened (fib) against ion weapons, +50%</label></p>` : ""}
    <p>Countermeasures <select data-rf="cm">${opt("0", "None", !f.countermeasures)}${([4, 6] as const).map((n) => { const id = n === 4 ? "countermeasuresSuite" : "militaryCountermeasuresSuite", r = FLAT_SYSTEMS[id];
      return opt(String(n), `${r.label} · ${dm(n)} · ${r.tons} t, ${r.power} power · ${mcr(r.cost)}`, f.countermeasures === n, tlHere(id, r.tl ?? 0)); }).join("")}</select>
      <span class="m">DM on all jamming and electronic warfare (High Guard p54)</span></p>
    ${(() => { const owed = kitDue(g, design);
      return owed.length ? `<p class="gain">Owed us: ${owed.map((k) => `${esc(k.what)}, fitted free by ${esc(kitBy(g, k))} at any shipyard in ${esc(realmName(k.auth, S.universe))}, whatever its tech level`).join("; ")}. The yard's time as usual; room and power as for any refit.</p>` : ""; })()}
    <p><label><input type="checkbox" data-rf="drones"${f.repairDrones ? " checked" : ""}> Repair drones</label> <span class="m">1% of the hull, MCr0.2 a ton, TL10 · Auto-Repair software needs them</span></p>
    </fieldset><fieldset class="group"><legend>Prospecting and boarding</legend>
    <p><label><input type="checkbox" data-rf="suite"${f.mineralSuite ? " checked" : ""}> Mineral detection suite</label> <span class="m">1 t, MCr5, TL12 · a Prospect scan shows tonnage and traces, DM+2 with a densitometer (Improved or Advanced sensors)</span></p>
    <p>Mining drones ${num("mdrones", f.miningDrones)} sets <span class="m">10 t, MCr1, TL12 a set of five · they mine what prospecting finds</span></p>
    <p>Armoury ${num("armoury", f.armoury)} t <span class="m">MCr0.25 a ton · boarding or repelling boarders, DM+1 for armour and DM+1 for weapons against a ship without one</span></p>
    <p><label><input type="checkbox" data-rf="tube"${f.breachingTube ? " checked" : ""}> Breaching tube</label> <span class="m">3 t, MCr3 · DM+1 boarding a ship that can't manoeuvre</span></p>
    <p class="note">High Guard pp55-59.</p>
    </fieldset><fieldset class="group"><legend>Fuel kit</legend>
    <p><label><input type="checkbox" data-rf="scoops"${f.scoops ? " checked" : ""}> Fuel scoops</label> <span class="m">${design.hull.configuration === "streamlined" ? "free on a streamlined hull" : "MCr1, no tons"}</span></p>
    <p>Fuel processor ${num("processor", f.processorTons)} t <span class="m">each ton refines 20 t a day · MCr0.05 and 1 power a ton</span></p>
    <p>Extra tankage ${num("tank", f.extraFuelTons)} t <span class="m">over what the drives and plant need · only the tons</span></p>
    </fieldset><fieldset class="group"><legend>Accommodation</legend>
    <p>Staterooms ${num("staterooms", f.staterooms)} <span class="m">4 t, MCr0.5 each</span></p>
    <p><label><input type="checkbox" data-rf="double"${f.doubleOccupancy ? " checked" : ""}> Double occupancy</label> <span class="m">bunks in the staterooms, two crew to a room · free, and no time in the yard on its own (High Guard p24)</span></p>
    <p>Low berths ${num("low", f.lowBerths)} <span class="m">0.5 t, MCr0.05 each</span></p>
    <p>Barracks ${num("barracks", f.barracksTons)} t <span class="m">a ton sleeps a marine, MCr0.05 a ton · a marine post for each berth added or taken out (High Guard p51)</span></p>
    <p>Medical bays ${num("med", f.medicalBays, 3)} <span class="m">4 t, MCr2, 1 power each: the wounded get care in flight</span></p>
    <p>Brigs ${num("brigs", f.brigs)} <span class="m">4 t, MCr0.25 each, six prisoners · captives taken for a mission go there first (High Guard p52)</span></p>
    </fieldset><fieldset class="group"><legend>Hidden compartments</legend>
    <p>Concealed ${num("concealed", f.concealedTons, Math.floor(SHIP.tons * 0.05))} t <span class="m">up to 5% of the hull (${Math.floor(SHIP.tons * 0.05)} t) · Cr20,000 a ton · DM−4 to a search for what is stowed there</span></p>
    <p>In the fuel tanks ${num("fuelcomp", f.fuelCompartmentTons)} t <span class="m">their tons come out of the fuel tanks · Cr4,000 a ton · DM−6 to a search · reached only with the tanks a quarter full or less</span></p>
    <p class="note">High Guard pp50 and 62. Stow contraband in them from the hold, at Comms.</p>
    </fieldset><fieldset class="group"><legend>The refit</legend>
    ${free ? `${q.why.map((w) => `<p class="loss">${esc(w)}</p>`).join("")}<p>No work for a yard: only how she is written up has changed (her crew list, floor plan, name of design or description).</p>
      <p><button type="button" class="act" data-rf="keep" ${q.why.length ? `disabled title="${esc(q.why.join(" "))}"` : ""}>Save the changes · free</button>
        <button type="button" class="small" data-rf="reset">Clear the changes</button></p>`
    : q.jobs.length ? `<table class="trade"><tr><th>Work</th><th>In</th><th>Out</th><th class="num">Cost</th></tr>
      ${q.jobs.map((j) => `<tr><td>${CAT_LABEL[j.cat]}</td><td>${j.fit.map(esc).join(", ") || "none"}</td><td>${j.out.map(esc).join(", ") || "none"}</td><td class="num">${cr(j.cost)}</td></tr>`).join("")}
      <tr><td colspan="3"><b>${q.days ? `${plural(q.days, "day")} in the yard${(g.ship.busy?.tasks ?? []).some((k) => k.yard) ? ", after the work already ordered" : ""}` : "No time in the yard"}</b>${ctx.surcharge > 1 ? ` <span class="loss">(this yard's prices are up ${Math.round((ctx.surcharge - 1) * 100)}%)</span>` : ""}</td><td class="num"><b>${cr(q.cost)}</b></td></tr></table>
      <table class="trade"><tr><th>The ship</th><th class="num">Now</th><th class="num">After</th></tr>
        ${refitDraft.drawn ? `${row("Thrust", `${thrustOf(design)} G`, `${thrustOf(q.design)} G`)}${row("Jump", `J-${jumpOf(design)}`, `J-${jumpOf(q.design)}`)}` : ""}
        ${row("Cargo hold", `${q.hold[0]} t`, `${q.hold[1]} t`)}
        ${row("Fuel tanks", `${q.tanks[0]} t`, `${q.tanks[1]} t`)}
        ${row("Power, running (the plant makes)", `${q.power[0]} (${q.before.powerAvailable})`, `${q.power[1]} (${q.after.powerAvailable})`)}
        ${row("Staterooms · low berths", `${design.staterooms ?? 0} · ${design.lowBerths ?? 0}`, `${q.design.staterooms ?? 0} · ${q.design.lowBerths ?? 0}`)}
        ${row("Double occupancy", design.doubleOccupancy ? "yes" : "no", q.design.doubleOccupancy ? "yes" : "no")}
        ${(design.marines ?? 0) !== (q.design.marines ?? 0) ? row("Marine posts", design.marines ?? 0, q.design.marines ?? 0) : ""}
        ${roles.filter((l) => crewOf(q.before, l) !== crewOf(q.after, l)).map((l) => row(`Crew: ${esc(l)}`, crewOf(q.before, l), crewOf(q.after, l))).join("")}
        ${row("Worth", mcr(q.before.purchaseCost), mcr(q.after.purchaseCost))}
        ${row("Maintenance, four weeks", cr(q.before.maintenanceCost), cr(q.after.maintenanceCost))}
      </table>
      ${q.why.map((w) => `<p class="loss">${esc(w)}</p>`).join("")}${q.notes.map((w) => `<p class="m">${esc(w)}</p>`).join("")}
      ${bar ? `<p class="note">${esc(bar)}</p>` : ""}
      <p><button type="button" class="act" data-rf="order" ${bar || q.why.length ? `disabled title="${esc(bar || q.why.join(" "))}"` : ""}>Order the refit · ${cr(q.cost)}</button>
        <button type="button" class="small" data-rf="reset">Clear the changes</button></p>
      <p class="note">The mortgage stays on what the ship was bought for; what the refit adds to her worth counts when she is traded in. New posts (another gunner) show as vacant in Admin.</p>`
      : `${q.why.map((w) => `<p class="loss">${esc(w)}</p>`).join("")}${refitDraft.drawn ? `<p><button type="button" class="small" data-rf="reset">Clear the ship from the Ship Designer</button></p>` : ""}<p class="note">Change something above to see what it costs. ${bar ? esc(bar) : ""}</p>`}</fieldset>`;
}

/** Why the hardpoints can't be moved up or down now, if they can't. */
function moveBlocked(g: GameState, design: NonNullable<ReturnType<typeof parseDesign>>, f: Fit): string | null {
  if (refitDraft?.drawn) return "Order or clear the ship from the Ship Designer first";
  if (JSON.stringify(fitOf(design).mounts) !== JSON.stringify(f.mounts)) return "Order or clear the changes to the hardpoints first";
  if ((g.ship.busy?.tasks ?? []).some((t) => t.prospect?.kind === "mine")) return "Not while the drills are mining";
  return null;
}

/** Faults that name a mount, renamed as the mounts move (refit.ts moveMount): its name, and in its text. */
function renameMounts<T extends { mount?: string; text?: string }>(faults: T[], labels: ReadonlyMap<string, string>): T[] {
  if (!labels.size || !faults.some((x) => x.mount && labels.has(x.mount))) return faults;
  const lower = new Map([...labels].map(([a, b]) => [a.toLowerCase(), b.toLowerCase()]));
  const re = new RegExp([...labels.keys(), ...lower.keys()].map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  return faults.map((x) => x.mount && labels.has(x.mount)
    ? { ...x, mount: labels.get(x.mount)!, ...(x.text ? { text: x.text.replace(re, (s) => labels.get(s) ?? lower.get(s) ?? s) } : {}) }
    : x);
}

/** Wire the refit planner: every change redraws it; ordering pays, books the yard, saves the design and reloads. */
export function wireRefit(b: HTMLElement, here: World): void {
  const box = b.querySelector<HTMLElement>("#refit");
  if (!box) return;
  const redraw = () => { box.innerHTML = refitHtml(S.game!, here); };
  const change = (el: HTMLInputElement | HTMLSelectElement | HTMLButtonElement) => {
    const key = el.dataset.rf;
    if (!key || !refitDraft) return;
    const f = refitDraft.fit, [k, a, c] = key.split(":"), i = Number(a), v = el.value;
    const n = Math.max(0, Math.floor(Number(v) || 0));
    if (k === "mount") {
      const m = f.mounts[i]!;
      if (v === "barbette") f.mounts[i] = { kind: "barbette", weapon: "pulseLaser" };
      else { const was = m.kind === "turret" ? m.weapons : []; f.mounts[i] = { kind: "turret", mount: v as MountKind, weapons: was.slice(0, MOUNTS[v as MountKind].weapons), popUp: m.kind === "turret" && m.popUp }; }
    } else if (k === "w") {
      const m = f.mounts[i]!;
      if (m.kind === "turret") { const w: (TurretWeapon | "")[] = [...m.weapons]; w[Number(c)] = v as TurretWeapon | ""; m.weapons = w.filter((x): x is TurretWeapon => !!x); }
    } else if (k === "bw") f.mounts[i] = { kind: "barbette", weapon: v as BarbetteWeapon };
    else if (k === "pop") { const m = f.mounts[i]!; if (m.kind === "turret") m.popUp = (el as HTMLInputElement).checked; }
    else if (k === "del") f.mounts.splice(i, 1);
    else if (k === "add") f.mounts.push({ kind: "turret", mount: "single", weapons: [], popUp: false });
    else if (k === "sensors") f.sensors = v as Fit["sensors"];
    else if (k === "proc") f.processing = Number(v);
    else if (k === "cm") f.countermeasures = Number(v) as Fit["countermeasures"];
    else if (k === "fib") f.fib = (el as HTMLInputElement).checked;
    else if (k === "drones") f.repairDrones = (el as HTMLInputElement).checked;
    else if (k === "scoops") f.scoops = (el as HTMLInputElement).checked;
    else if (k === "processor") f.processorTons = n;
    else if (k === "tank") f.extraFuelTons = n;
    else if (k === "staterooms") f.staterooms = n;
    else if (k === "double") f.doubleOccupancy = (el as HTMLInputElement).checked;
    else if (k === "low") f.lowBerths = n;
    else if (k === "med") f.medicalBays = Math.min(3, n);
    else if (k === "brigs") f.brigs = n;
    else if (k === "barracks") f.barracksTons = n;
    else if (k === "suite") f.mineralSuite = (el as HTMLInputElement).checked;
    else if (k === "mdrones") f.miningDrones = n;
    else if (k === "armoury") f.armoury = n;
    else if (k === "tube") f.breachingTube = (el as HTMLInputElement).checked;
    else if (k === "concealed") f.concealedTons = Math.min(Math.floor(SHIP.tons * 0.05), n);
    else if (k === "fuelcomp") f.fuelCompartmentTons = n;
    else if (k === "designer") { void editInShipDesigner(); return; }
    else if (k === "reset") refitDraft = null;
    else if (k === "up" || k === "down") {
      const choice = readShipChoice(), design = parseDesign(choice.design)!, g = S.game!;
      if (moveBlocked(g, design, f)) return;
      const r = moveMount(design, i, k === "up" ? i - 1 : i + 1);
      writeShipChoice({ design: serialiseDesign(r.design) });
      // The plan keeps its other changes, over the ship as she is now.
      refitDraft = { base: readShipChoice().design, fit: { ...f, mounts: fitOf(r.design).mounts } };
      const faults = renameMounts(g.ship.faults ?? [], r.labels);
      if (faults !== g.ship.faults) { writeGame({ ...g, ship: { ...g.ship, faults } }); return; }
    }
    else if (k === "keep") {
      const q = quoteRefit(parseDesign(readShipChoice().design)!, f, refitContext(S.game!, here, parseDesign(readShipChoice().design)!), refitDraft.drawn);
      if (q.why.length || q.jobs.length) return;
      refitDraft = null;
      writeShipChoice({ design: serialiseDesign(q.design) }); location.reload();
      return;
    }
    else if (k === "order") {
      const design = parseDesign(readShipChoice().design)!, g = S.game!;
      const q = quoteRefit(design, f, refitContext(g, here, design), refitDraft.drawn);
      if (refitBar(g, here) || q.why.length || !q.jobs.length) return;
      if (!confirm(`Order the refit?

${q.jobs.map((j) => `${CAT_LABEL[j.cat]}: ${[...j.fit.map((x) => `in ${x}`), ...j.out.map((x) => `out ${x}`)].join(", ")}`).join("\n")}

${q.cost ? `${cr(q.cost)}` : "No charge"}, and ${q.days ? `${plural(q.days, "day")} in the yard` : "no time in the yard"}. Both windows reload with the refitted ship.`)) return;
      writeGame(orderRefit(g, q, SHIP.cost, here.name));
      refitDraft = null;
      writeShipChoice({ design: serialiseDesign(q.design) }); location.reload();
      return;
    }
    redraw();
  };
  box.addEventListener("change", (e) => { const el = (e.target as HTMLElement).closest<HTMLInputElement | HTMLSelectElement>("[data-rf]"); if (el && el.tagName !== "BUTTON") change(el); });
  onButton(box, change, "button[data-rf]");
}
