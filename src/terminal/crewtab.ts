/**
 * Admin's Crew tab: the roles and who fills them, and who sits at each console.
 */
import { writeCrew } from "../shared/crewstore";
import { ourShip } from "../shared/combat/ourship";
import { signed, esc, possessive } from "../shared/text";
import type { GameState } from "../shared/game";
import { termsDue, ageNow } from "../shared/ageing";
import { rosterOf, levelFor, postStatOf, statScore, postStat, standardRoles, rolesText, takeRole, giveRole, type CrewMember } from "../shared/crew";
import { S } from "./session";
import { canLeave } from "../shared/funds";
import { hereOf } from "../shared/whereabouts";
import { readSettings } from "../shared/settings";
import { atStarport } from "../shared/bases";
import { cantGo } from "../shared/crewlife";
import { SHIP } from "../shared/ship";
import { marinesOnDuty } from "../shared/combat/ships";
import { rolesOf, seatsFor, roleStation, rollFor, FILL_ORDER, type SeatId } from "../shared/looks";
import { untrainedDM, jackOf } from "../shared/skills";
import { payrollOf } from "../shared/payroll";
import { V } from "./view";
import { SPARE_SEATS, bridgeOf } from "../shared/bridges";
import { station, type StationId } from "../shared/stations";
import { show, showMessage } from "./shell";
import { portraitOf } from "./portrait";
import { poolFunds } from "../shared/tick";
import { currentPhys, physOf, unconscious } from "../shared/injury";
import { logged } from "../shared/shiplog";
import { writeGame } from "../shared/store";
import { showMember, showAgeing, assessSkills } from "./crewside";
import { withFormer, showApplicants } from "./hiring";

/** The crew's roles as they stand: who fills each, who is on duty, and what can be done about each here. */
type Roster = ReturnType<typeof rosterView>;

function rosterView(g: GameState) {
  // Crew avatars (Settings): pictures in the crew list and record, or none.
  const avatars = readSettings().showAvatars;
  // Hiring needs a port: docked at the highport or down at a starport.
  const atPort = atStarport(g.ship.loc);
  /** Letting a member go (or replacing them in their only role): a port, and their stake in the ship paid out (funds.ts). */
  const goOnly = (m: CrewMember, leaves: boolean) => (leaves && !canLeave(g, m) ? `disabled title="${esc(cantGo(g, m))}"` : portOnly);
  // The tooltip only: written under every Hire, Replace and Let go it cluttered the list (showWhyNot skips data-quiet).
  const portOnly = atPort ? "" : "disabled data-quiet title=\"Only at a starport: docked at the highport or landed\"";
  const extraRoles = g.ship.extraRoles ?? [];
  const roster = rosterOf(S.crew, extraRoles);
  const spareSet = new Set(roster.spare);
  // The marines on duty, ready to board or repel boarders, a shield by their name; one at a gun, the shield greyed
  // (the user's, 11 December 2026). With none on duty, a defender takes DM-2 (Core p175).
  const gunsNow = ourShip(g, S.crew).crew.gunners;
  const atGuns = gunsNow.filter((h) => !!h).map((h) => h!.name), aboardNow = S.crew.filter((m) => !m.away && !m.dead);
  const onDuty = new Set(marinesOnDuty(aboardNow, atGuns).map((m) => m.name));
  const marinesAboard = aboardNow.filter((m) => rolesOf(m).includes("marine")).length;
  const marineMark = (m: CrewMember, post: string) => post !== "marine" || m.away || m.dead ? ""
    : onDuty.has(m.name) ? ` <span class="duty" title="On duty: ready to board or repel boarders">\u26E8</span>`
    : ` <span class="duty off" title="At a gun: not on duty as a marine">\u26E8</span>`;
  // Who can be put in role k: everyone but those already filling a role of this kind. Someone who holds it but fills
  // none (crew with no role, left over from another ship with more of their trade) is offered: they take the holder's
  // place. The list is filled when the menu is opened (crewOptions), not drawn for every role: with 800 aboard that was
  // 650,000 options, and Admin took many seconds to open.
  const crewOptions = (k: number) => {
    const s = roster.slots[k]!;
    const filling = new Set(roster.slots.filter((x) => x.post === s.post && x.member !== null).map((x) => x.member));
    return S.crew.map((m, i) => ({ m, i })).filter(({ m, i }) => !filling.has(i) && !m.dead)
      .map(({ m, i }) => {
        // The skill, the post's characteristic DM, and the two together, as a check for the post would have them.
        // Untrained, -3 softened by Jack-of-all-Trades (skills.ts untrainedDM).
        const lv = levelFor(m, s.post), st = postStatOf(m, s.post), d = m.dm[st] ?? 0, un = untrainedDM(m), total = (lv < 0 ? un : lv) + d;
        return `<option value="${i}">${esc(m.name)} (${lv < 0 ? `untrained${jackOf(m) ? `, Jack-of-all-Trades ${jackOf(m)}` : ""} ${signed(un)}` : `skill ${lv}`}, ${st} ${signed(d)}: ${signed(total)})</option>`;
      }).join("");
  };
  // Blank to start with; on a filled role "Nobody" takes the holder off it; Assign waits for someone to be picked.
  const crewChoice = (k: number) => {
    const s = roster.slots[k]!;
    const filled = s.member !== null;
    return `<select class="assign" data-slotpick="${k}" data-filled="${filled ? 1 : ""}"><option value="" selected>Choose…</option>${filled ? `<option value="none">Nobody</option>` : ""}</select><button type="button" class="small" data-slotassign="${k}" disabled title="Pick someone first">Assign</button>`;
  };
  const roleCell = (s: (typeof roster.slots)[number]) => `${esc(s.postName)}${s.locked ? ` <span class="m lock" title="The ship design's own role: it can't be removed">&#x1F512;</span>` : ""}`;
  return { g, avatars, atPort, goOnly, portOnly, extraRoles, roster, spareSet, onDuty, marinesAboard, marineMark, crewOptions, crewChoice, roleCell };
}

/** One role's row: who fills it, their skill for it, and putting someone else in it. */
function roleRow(r: Roster, k: number): string {
  const { goOnly, portOnly, roster, marineMark, crewChoice, roleCell, avatars, g } = r;
  const s = roster.slots[k]!;
  const remove = s.locked ? "" : `<button type="button" class="small" data-removerole="${s.extra}" title="Remove this added role">Remove role</button>`;
  if (s.member === null) {
    return `<tr class="vacant"><td>${roleCell(s)}</td><td colspan="5"><i>Vacant</i></td><td></td>
      <td class="num"><div class="crew-acts">${crewChoice(k)}<button type="button" class="small" data-fill="${k}" ${portOnly}>Hire</button>${remove}</div></td></tr>`;
  }
  const i = s.member, m = S.crew[i]!, lv = levelFor(m, s.post);
  // The design's crew list expects a person to each of its roles: a gentle warning when one fills several.
  const lockedHeld = roster.slots.filter((y) => y.locked && y.member === i).length;
  const warn = s.locked && lockedHeld > 1 ? ` <span class="soon" title="${esc(m.name)} fills ${lockedHeld} of the ${esc(SHIP.type)} design's own roles; the crew rules expect one person to each">⚠ ${lockedHeld} design roles</span>` : "";
  const others = rolesOf(m).length > 1 ? `<span class="m">also ${esc(rolesOf(m).filter((x) => x !== s.post).map((x) => roster.slots.find((y) => y.post === x)?.postName ?? x).join(", "))}</span>` : "";
  // The dead (crew.ts dead): a skull, their details greyed and their UPP all zeros; Replace and Assign still work.
  const skull = m.dead ? `<span class="skull" title="Dead since ${esc(m.dead)}">&#x2620;</span> ` : "";
  return `<tr data-i="${i}" data-post="${s.post}"${m.dead ? ` class="dead"` : ""}><td>${roleCell(s)}</td><td class="who">${avatars ? `<img class="face" data-face="${i}" alt="">` : ""}${skull}${esc(m.name)}${marineMark(m, s.post)}${warn}${others}${woundText(m)}${awayText(m)}</td><td>${esc(m.species)}</td><td class="num">${ageNow(m, g.date)}</td>
    <td><span class="uwp">${m.dead ? "000000" : m.upp}</span></td><td class="num" title="${(() => { const st = postStatOf(m, s.post), sc = statScore(m, st), d = m.dm[st] ?? 0;
      return `${st}${sc !== null ? ` ${sc}` : ""}, DM ${signed(d)}${lv >= 0 ? `: ${lv + d >= 0 ? "+" : "−"}${Math.abs(lv + d)} in all` : ""}`; })()}">${lv < 0 ? "untrained" : lv}${postStat(m, s.post) ? ` <span class="m">${postStat(m, s.post)}</span>` : ""}</td><td class="num">${s.post === m.post ? m.salary.toLocaleString() : ""}</td>
    <td class="num"><div class="crew-acts">${crewChoice(k)}<button type="button" class="small" data-replace="${k}" ${m.dead ? portOnly : goOnly(m, rolesOf(m).length <= 1)}>Replace</button>${remove}</div></td></tr>`;
}

/** Someone aboard with no role. */
function spareRow(r: Roster, i: number): string {
  const { goOnly, portOnly, avatars, g } = r;
  const m = S.crew[i]!;
  return `<tr data-i="${i}" class="spare${m.dead ? " dead" : ""}"><td><i>${m.post ? `was ${esc(m.postName)}` : "No role"}</i></td><td class="who">${avatars ? `<img class="face" data-face="${i}" alt="">` : ""}${m.dead ? `<span class="skull" title="Dead since ${esc(m.dead)}">&#x2620;</span> ` : ""}${esc(m.name)}${woundText(m)}${awayText(m)}</td><td>${esc(m.species)}</td><td class="num">${ageNow(m, g.date)}</td>
    <td><span class="uwp">${m.dead ? "000000" : m.upp}</span></td><td class="num"></td><td class="num">${m.salary.toLocaleString()}</td>
    <td class="num"><button type="button" class="small" data-letgo="${i}" ${m.dead ? portOnly : goOnly(m, true)}>${m.dead ? "Remove" : "Let go"}</button></td></tr>`;
}

/** Who sits at each console of the bridge. */
function seatsHtml(): string {
  const seats = seatsFor(S.crew);
  const at = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);
  // The spare consoles of the bridge the ship has now, and any taken on another bridge (so they can be cleared).
  const spareNames = SPARE_SEATS[bridgeOf(SHIP, readSettings().bridge)];
  const spares: { seat: SeatId; label: string }[] = spareNames.map((label, n) => ({ seat: `spare${n}` as SeatId, label }));
  for (const m of S.crew) {
    if (m.seat?.startsWith("spare") && !spares.some((x) => x.seat === m.seat)) spares.push({ seat: m.seat, label: "Spare console, not on this bridge" });
  }
  const row = (seat: SeatId, label: string, spare: boolean) => {
    const i = seats[seat], chosen = S.crew.findIndex((m) => m.seat === seat);
    // At a spare, the work is the sitter's own role's.
    const work = (m: CrewMember) => { const st = spare ? roleStation(m) : (seat as StationId); return st ? at(rollFor(m, st)) : "no role"; };
    const auto = spare ? "Nobody" : `Automatic${chosen < 0 && i !== undefined ? `: ${esc(S.crew[i]!.name)}` : chosen < 0 ? ": nobody" : ""}`;
    const opts = [`<option value="auto"${chosen < 0 ? " selected" : ""}>${auto}</option>`,
      ...S.crew.map((m, k) => `<option value="${k}"${chosen === k ? " selected" : ""}>${esc(m.name)}, ${esc(rolesText(m) || "no role")} (${spare ? `as ${esc(roleStation(m) ? station(roleStation(m)!).label : "nothing")}, ` : ""}${work(m)})</option>`)];
    const as = spare && i !== undefined ? roleStation(S.crew[i]!) : null;
    return `<tr><td>${esc(label)}${as ? `<span class="m">working as ${esc(station(as).label)}</span>` : ""}</td><td><select data-seat="${seat}">${opts.join("")}</select></td><td class="num">${i === undefined ? "" : work(S.crew[i]!)}</td></tr>`;
  };
  return `<table class="crew seats"><tr><th>Console</th><th>Sits there</th><th class="num">At its work</th></tr>
    ${FILL_ORDER.map((st) => row(st, station(st).label, false)).join("")}
    ${spares.map((x) => row(x.seat, x.label, true)).join("")}</table>`;
}

/** Admin's Crew tab: the roles, who fills them, and who sits where. */
export function crewHtml(g: GameState): string {
  const r = rosterView(g), pay = payrollOf(S.crew);
  const { atPort, roster, onDuty, marinesAboard } = r;
  return `
    <h3 class="top">Crew <button type="button" class="small" id="assess-skills">Assess skills</button> ${(() => { const n = S.crew.filter((m) => termsDue(m, g.date) > 0).length; return `<button type="button" class="small${n ? " due" : ""}" id="ageing" title="Terms aboard ended, with their skills and the Ageing table">Ageing${n ? ` (${n} due)` : ""}</button>`; })()} <button type="button" class="small" data-app="chargen">Open CharGen</button></h3>
    <table class="crew"><tr><th>Post</th><th>Name</th><th>Species</th><th class="num">Age</th><th>UPP</th><th class="num">Post skill</th><th class="num">Cr / 4 weeks</th><th></th></tr>
      ${roster.slots.map((_, k) => roleRow(r, k)).join("")}
      ${roster.spare.length ? `<tr><td colspan="8" class="spare-head">No role: assign them to one above, or let them go at a starport</td></tr>` : ""}
      ${roster.spare.map((i) => spareRow(r, i)).join("")}
      <tr><td colspan="6"><b>Payroll</b></td><td class="num"><b>${pay.toLocaleString()}</b></td><td></td></tr></table>
    ${marinesAboard && !onDuty.size ? `<p class="m">No marines on duty: every one is at a gun, so if we are boarded it is at DM−2.</p>` : ""}
    <p><select id="addrole">${standardRoles().map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join("")}</select>
      <button type="button" class="small" id="addrolebtn">Add a role</button>
      ${SHIP.armed ? `<button type="button" class="small" id="gunnersbtn" title="Sensors' Local tab: each mount and the gunner on it">Gunners</button>` : ""}</p>
    <h3>Who sits where</h3>
    ${seatsHtml()}
    <details class="why how"><summary>How this works</summary><p class="note">Automatic puts the best of a console's own post at it, among those not sat elsewhere. Sensors, with no sensor operator aboard, goes to the best free hand trained in Electronics (sensors) who has no console of their own, and only then to a gunner or a marine. Broker, with no steward, administrator, officer or captain free, goes to the best free hand trained in Broker who isn't a gunner, a marine or someone the Admin console takes. A spare console is empty until someone is put at it, and then works as the console for their role (a second pilot's is a Piloting console): its screen lights, the station's badge goes on the chair, and clicking it opens the station. Anyone can be put at any console. Seating is for show: the checks (the jump plot, the jump drive, docking and landing, the duties in a fight) are made by the best of each post's holders, else the best aboard, wherever they sit. "At its work" is the console's skill plus the characteristic DM that goes with it (untrained is −3): Pilot and DEX, Astrogation and EDU, Engineer (j-drive) and EDU, Electronics (sensors) and INT, Broker and EDU or SOC, Admin and EDU.</p>
    <p class="note">The ${esc(SHIP.type)} design's own roles are locked (&#x1F512;). Roles can be added from the standard list, and removed again. One crew member can fill several roles, each a different one (a pilot who is also the astrogator); a combined role such as Pilot/Astrogator needs both skills in one person. Hiring is always into a role; someone whose role goes to another, or whose added role is removed, stays aboard with no role until assigned again or let go. Pay follows their main role.</p></details>
    <p class="note">Rolled by Traveller-Char-Gen: full lifepath characters for the posts the ${esc(SHIP.type)} design calls for. Click a crew member for their record. ${atPort ? "" : "Crew can be replaced only at a starport."}</p>`;
}

/** The Crew tab's menus and buttons. The returned function stops the faces being drawn. */
export function wireCrew(b: HTMLElement, side: HTMLElement, g: GameState): () => void {
  const r = rosterView(g);
  const { extraRoles, roster, spareSet, crewOptions } = r;
  // Who sits where: putting someone at a console moves them from any other; Automatic hands it back to the game.
  for (const sel of b.querySelectorAll<HTMLSelectElement>("select[data-seat]")) {
    sel.addEventListener("change", () => {
      const st = sel.dataset.seat as SeatId, k = sel.value === "auto" ? -1 : Number(sel.value);
      S.crew = S.crew.map((m, j) => {
        if (j === k) return { ...m, seat: st };
        if (m.seat === st) { const { seat: _gone, ...rest } = m; return rest; }
        return m;
      });
      writeCrew(g.ship.crewSeed, S.crew);
      show("admin");
    });
  }
  // A role's menu of crew, filled the first time it is opened (crewOptions).
  const fillChoice = (e: Event) => {
    const sel = (e.target as HTMLElement).closest<HTMLSelectElement>("select[data-slotpick]");
    if (!sel || sel.dataset.listed) return;
    sel.dataset.listed = "1";
    sel.insertAdjacentHTML("beforeend", crewOptions(Number(sel.dataset.slotpick)));
  };
  b.addEventListener("mousedown", fillChoice);
  b.addEventListener("focusin", fillChoice);
  b.addEventListener("keydown", fillChoice);
  // Assign stays off until someone is picked.
  b.addEventListener("change", (e) => {
    const sel = (e.target as HTMLElement).closest<HTMLSelectElement>("select[data-slotpick]");
    if (!sel) return;
    const btn = b.querySelector<HTMLButtonElement>(`button[data-slotassign="${sel.dataset.slotpick}"]`);
    // "Nobody" takes the holder off.
    if (btn) { const off = sel.value === ""; btn.disabled = off; btn.title = off ? "Pick someone first" : sel.value === "none" ? "Take them off this role" : ""; }
  });
  b.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const btn = el.closest("button") as HTMLButtonElement | null;
    if (btn?.disabled) return;
    if (btn?.dataset.replace) { const s = roster.slots[Number(btn.dataset.replace)]!; void showApplicants(side, g, s.post, s.postName, s.member); return; }
    if (btn?.dataset.fill) { const s = roster.slots[Number(btn.dataset.fill)]!; void showApplicants(side, g, s.post, s.postName, null); return; }
    if (btn?.dataset.slotassign !== undefined) {
      // Someone else takes the role: whoever filled it loses it (and may be left with none); someone with no role
      // takes it as their main one, at their level and pay for it; anyone else takes it as well as their own.
      const k = Number(btn.dataset.slotassign), s = roster.slots[k]!;
      const v = b.querySelector<HTMLSelectElement>(`select[data-slotpick="${k}"]`)?.value ?? "";
      if (v === "") return;
      // Nobody: whoever filled it comes off the role.
      const i = v === "none" ? -1 : Number(v);
      if (i === s.member || (i === -1 && s.member === null)) return;
      const next = S.crew.map((x, j) => j === s.member ? takeRole(x, s.post) : j === i ? giveRole(x, s.post, spareSet.has(i)) : x);
      // Someone who already held the role without filling it takes the holder's place in the list: the roster fills
      // a role with the first who hold it, so they get it, not another spare of the same trade further down.
      if (i >= 0 && s.member !== null && rolesOf(S.crew[i]!).includes(s.post)) [next[i], next[s.member]] = [next[s.member]!, next[i]!];
      S.crew = next;
      writeCrew(g.ship.crewSeed, S.crew);
      show("admin");
      return;
    }
    if (btn?.dataset.removerole !== undefined) {
      // An added role goes; whoever filled it loses it.
      const x = Number(btn.dataset.removerole), s = roster.slots.find((y) => y.extra === x)!;
      const crew = s.member !== null ? (S.crew = S.crew.map((m, j) => (j === s.member ? takeRole(m, s.post) : m))) : undefined;
      writeGame({ ...S.game!, ship: { ...S.game!.ship, extraRoles: extraRoles.filter((_, j) => j !== x) } }, crew);
      show("admin");
      return;
    }
    // Who mans which mount is on Sensors' Local tab, under the range plot (weaponsStatusHtml): the user's, 10 December 2026.
    if (btn?.id === "gunnersbtn") {
      V.sensorsSheet = "plot";
      show("sensors");
      return;
    }
    if (btn?.id === "addrolebtn") {
      const id = b.querySelector<HTMLSelectElement>("#addrole")!.value;
      writeGame({ ...S.game!, ship: { ...S.game!.ship, extraRoles: [...extraRoles, id] } });
      show("admin");
      return;
    }
    if (btn?.dataset.letgo) {
      // Let go at the port: they take their pooled funds and look for a berth here.
      const i = Number(btn.dataset.letgo), m = S.crew[i]!;
      if (!m.dead && !canLeave(g, m)) { showMessage(cantGo(g, m)); return; }
      // Never an empty ship: she went on trading, flying and fighting with nobody aboard (playtest, 16 December 2026).
      if (!m.dead && !S.crew.some((x) => x !== m && !x.dead)) { showMessage(`${m.name} is the last of the crew: hire somebody else first.`); return; }
      if (!m.dead && !confirm(`Let ${m.name} go at ${hereOf(S.universe!, g).name}?\n\nThey take their part of anything pooled with them, and can be hired back here for four weeks.`)) return;
      // They stay at the port looking for a berth, and can be hired back here for a while (formerHere); the dead are
      // given into the port's care.
      S.crew = S.crew.filter((_, j) => j !== i);
      if (m.dead) { S.game = { ...g, ship: { ...g.ship, log: logged(g, `${m.name} (${rolesText(m)}), dead since ${m.dead}, given into the care of ${possessive(hereOf(S.universe!, g).name)} port.`) } }; writeGame(S.game, S.crew); }
      else writeGame(withFormer({ ...S.game!, ship: { ...S.game!.ship, log: logged(S.game!, `Let ${m.name} go at ${hereOf(S.universe!, g).name}.`) } }, m), S.crew);
      poolFunds(S);
      show("admin");
      return;
    }
    if (btn?.id === "assess-skills") { assessSkills(side); return; }
    if (btn?.id === "ageing") { showAgeing(side, true); return; }
    if (el.closest("select")) return;
    const row = el.closest("tr[data-i]") as HTMLElement | null;
    if (row) showMember(side, S.crew[Number(row.dataset.i)]!, row.dataset.post);
  });
  // Each crew member's face, as their portrait is ready: drawn when its row comes into view, not all at once. Each is a
  // small 3D render (portrait.ts), and with 800 aboard drawing every one held the terminal up for minutes.
  const faces = new IntersectionObserver((seen) => {
    for (const e of seen) {
      if (!e.isIntersecting) continue;
      const img = e.target as HTMLImageElement;
      faces.unobserve(img);
      const m = S.crew[Number(img.dataset.face)];
      if (m) void portraitOf(m).then((url) => { img.src = url; }).catch(() => img.remove());
    }
  }, { rootMargin: "200px" });
  for (const img of b.querySelectorAll<HTMLImageElement>("img.face")) faces.observe(img);
  return () => faces.disconnect();
}

/** A crew member away as a prize crew (marque.ts), for the crew list. */
const awayText = (m: CrewMember) => (m.away ? ` <span class="soon" title="Away: aboard the prize ${esc(m.away)}">&#x26F5; away</span><span class="m">aboard the prize ${esc(m.away)}: off the bridge and out of fights until she is delivered</span>` : "")
  + (m.refusing ? `<span class="m loss">wants to leave (since ${esc(m.refusing)}): ${canLeave(S.game!, m) ? "goes at the next starport we reach, now the account can pay them out" : "but can't be paid out"}; refusing duty, on full pay</span>` : "");

/** A wounded member's state, for the crew list: what's left of STR, DEX and END. */
const woundText = (m: CrewMember) => {
  if (m.dead) return `<span class="m loss">dead since ${esc(m.dead)}: replace them, or remove them at a starport</span>`;
  if (!m.wounds) return "";
  const c = currentPhys(m), p = physOf(m);
  return `<span class="m loss">${unconscious(m) ? "unconscious, " : "wounded, "}STR ${c.STR}/${p.STR} DEX ${c.DEX}/${p.DEX} END ${c.END}/${p.END}</span>`;
};
