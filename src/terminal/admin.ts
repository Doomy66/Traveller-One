/**
 * Admin: the accounts, the crew and hiring, the law, the log and Help.
 */
import { termsDue, ageNow, defaultPlan, ageingRolls, ownAnagathics, ANAGATHICS_CR, termEnds, termsOf, aimOptions, TERM_DAYS, termPension, SKILL_CHOICES, skillLevel, CAREER_CHOICES, tablesFor, LOSE_ORDERS, DOSES_A_TERM, DOSE_CR, aimedPlan, type TermPlan, type AnagathicsPay } from "../shared/ageing";
import { shareCount, shipEquity, rosterOf, levelFor, postStatOf, statScore, postStat, standardRoles, rolesText, writeCrew, skillChips, skillStatOf, aboardText, HAND_SKILLS, takeRole, forPost, writePool, fromSaved, updatedFrom, rollLeaning, leanFor, hireDM, poolKey, weekOf, beltersAt, readPool, rollApplicants, applicantCount, BELTER, giveRole, type CrewMember } from "../shared/crew";
import { S } from "./session";
import { memberKey, sharesLeft, SHARE_CR, holdingOf, worth, canLeave, crewPooledShares, stakeOf, pooledShares, crewPart, unitValue, rekeyMember, moveFunds } from "../shared/funds";
import { esc, body, sidePanel, errText, moneyInput } from "./html";
import { writeGame, logDate, type GameState } from "../shared/game";
import { logLine } from "./logicons";
import { LOG_KEEP, searchArchive, archivedLog, LOG_CAP } from "../shared/logarchive";
import { hereOf } from "../shared/whereabouts";
import { readSettings } from "../shared/settings";
import { atStarport } from "../shared/bases";
import { cantGo } from "../shared/crewlife";
import { readShipChoice, SHIP } from "../shared/ship";
import { playerShip, marinesOnDuty } from "../shared/combat/ships";
import { hullLost, maintState, upkeepCost } from "../shared/upkeep";
import { runningSoftware } from "../shared/software";
import { rolesOf, seatsFor, roleStation, rollFor, FILL_ORDER, type SeatId } from "../shared/looks";
import { untrainedDM, jackOf, augmentedSkill, bookStats } from "../shared/skills";
import { payState, owedText, moraleDM, payCrew } from "../shared/payroll";
import { V, type OfficeTab } from "./view";
import { ledgerHtml, booksHtml, shipsHtml, mortgageHtml, wireLedger } from "./accounts";
import { mortgageState, payMortgage, payoffAmount, payOffMortgage, refinanceTerms, refinance } from "../shared/mortgage";
import { SPARE_SEATS, bridgeOf } from "../shared/bridges";
import { station, type StationId } from "../shared/stations";
import { lawSection, wireLaw } from "./lawview";
import { helpHtml, helpContents } from "./help";
import { show, content, showMessage } from "./shell";
import { portraitOf } from "./portrait";
import { saveCharacter, editInCharGen } from "./chargen";
import { dayOf, addDays } from "../shared/calendar";
import { processAgeing, poolFunds, crewPaid } from "../shared/tick";
import { handSearchers, handsHere, askingRound, withoutFound, lookForHand, type HandAsk } from "../shared/hands";
import { hullNodes } from "./shipview";
import { currentPhys, physOf, unconscious } from "../shared/injury";
import { sineSeed } from "../shared/seeded";

/** Who goes asking round for someone to hire (Admin), each with the skill they ask for: empty, the crew's best. */
const handPicked = new Map<string, string>();

/** Each crew member's choices for their terms aboard (Admin, Ageing), by name: none, ageing.ts defaultPlan. */
const ageingPlans = new Map<string, TermPlan>();

/** What the last ageing did, to show under it until the station is left. */
let ageingDone: { name: string; lines: string[]; died: boolean }[] | null = null;

/** Who pays for anagathics, for the whole crew (the user's pick 6b, 12 December 2026); kept as last chosen. */
const ANAGATHICS_PREF = "traveller1.anagathics";

const readAnagathics = (): AnagathicsPay => { try { const v = localStorage.getItem(ANAGATHICS_PREF); return v === "own" || v === "ship" ? v : "none"; } catch { return "none"; } };

// ---- Admin: the crew ------------------------------------------------

/** "2 ship shares, Cr10,000, Cr4,000 a year pension, TAS member, Blade, ..." */
function benefitText(m: CrewMember): string {
  const b = m.benefits;
  if (!b) return "none recorded";
  // Ship shares spent on a ship (pooled when it was paid off, sold or repossessed) are gone.
  const spent = S.game?.ship.spentShares?.[memberKey(m)] ?? 0;
  const left = S.game ? sharesLeft(S.game, m) : shareCount(m);
  const parts = [
    spent ? (left ? `${left} ship share${left === 1 ? "" : "s"} left` : "") : b.shipShares ? `${b.shipShares} ship share${b.shipShares === 1 ? "" : "s"}` : "",
    spent ? `${spent} ship share${spent === 1 ? "" : "s"} spent on a ship` : "",
    // A stake in the paid-off ship (funds.ts): paid out from the account on leaving.
    S.game?.ship.paidShares?.[memberKey(m)] ? `a stake of ${S.game.ship.paidShares[memberKey(m)]} share${S.game.ship.paidShares[memberKey(m)] === 1 ? "" : "s"} in this ship: Cr${(S.game.ship.paidShares[memberKey(m)]! * SHARE_CR).toLocaleString()} from the account on leaving` : "",
    b.cash ? `Cr${b.cash.toLocaleString()}` : "",
    b.pension ? `pension Cr${b.pension.toLocaleString()} a year` : "",
    b.tas ? "TAS member" : "",
    ...shipEquity(m).map((e) => e.shares && !spent ? `${e.text}: ${e.shares} ship share${e.shares === 1 ? "" : "s"}` : e.text), ...b.possessions,
  ].filter(Boolean);
  return parts.join(", ") || "none";
}

/** The whole Char-Gen record, folded away until wanted. */
function fullRecord(m: CrewMember): string {
  if (!m.sheet) return "";
  return `<details class="record"><summary>Full record</summary>
    <pre>${esc(m.sheet)}</pre>
    ${m.history?.length ? `<h4>History</h4><ol class="history">${m.history.map((h) => `<li><span class="m">${h.age}</span> ${esc(h.text)}</li>`).join("")}</ol>` : ""}
  </details>`;
}

/** The Admin tab shown: kept while the station is redrawn or revisited. */
/** Where the Help page was read to, kept while other tabs and stations are shown, so it opens there again. */
let helpScroll = 0;

/** How long crew let go stay at the port looking for a berth, to be hired back (house rule): four weeks. */
const FORMER_DAYS = 28;

/** Whether the hiring screen's Ask round block is open: folded to start with (the user's, 11 December 2026). */
let askRoundOpen = false;

/** The Ship's log tab's search and how many archived entries are shown (logarchive.ts). */
let logQuery = "", logOlder = 0, logFill = 0;

/** The Ship's log tab's entries: the newest, matching any search, then the archive's (fetched, so filled in after). */
function fillLog(b: HTMLElement, g: GameState): void {
  const box = b.querySelector<HTMLElement>("#logbody");
  if (!box) return;
  const q = logQuery.trim().toLowerCase(), seed = g.ship.crewSeed, archived = g.ship.logArchived ?? 0;
  const recent = (g.ship.log ?? []).filter((l) => !q || l.toLowerCase().includes(q));
  const list = (lines: string[]) => `<ol class="log full">${lines.map((l) => logLine(l, esc)).join("")}</ol>`;
  box.innerHTML = (recent.length ? list(recent) : `<p class="note">${q ? "Nothing in the newest entries matches." : "Nothing logged yet."}</p>`)
    + (archived ? `<div id="logarch"></div>` : "");
  const arch = box.querySelector<HTMLElement>("#logarch");
  if (!arch) return;
  const mine = ++logFill;
  const more = (shown: number) => (shown < archived
    ? `<p><button type="button" class="small" id="logolder">Show older entries</button> <span class="m">${(archived - shown).toLocaleString()} more archived</span></p>` : "");
  const wire = () => arch.querySelector("#logolder")?.addEventListener("click", () => { logOlder += LOG_KEEP; fillLog(b, g); });
  if (q) {
    arch.innerHTML = `<p class="note">Searching the archive…</p>`;
    void searchArchive(seed, q).then((hits) => {
      if (mine !== logFill) return;
      arch.innerHTML = `<h4>Archived</h4>${hits.length ? list(hits) : `<p class="note">Nothing archived matches.</p>`}`;
    });
  } else if (logOlder) {
    void archivedLog(seed, 0, logOlder).then((r) => {
      if (mine !== logFill) return;
      arch.innerHTML = `<h4>Archived</h4>${list(r.lines)}${more(r.lines.length)}`;
      wire();
    });
  } else { arch.innerHTML = more(0); wire(); }
}

export function office(): () => void {
  const g = S.game!;
  const lawHere = S.universe ? hereOf(S.universe, g) : null;
  const pay = S.crew.reduce((s, m) => s + m.salary, 0);
  const shares = S.crew.reduce((s, m) => s + sharesLeft(g, m), 0);
  const settings = readSettings();
  // Crew avatars (Settings): pictures in the crew list and record, or none.
  const avatars = settings.showAvatars;
  /** "paid in Cr10,000, now worth Cr11,200; 2 ship shares" */
  const holdingText = (m: CrewMember) => {
    const h = holdingOf(g, m);
    if (!h) return "";
    return [h.units ? `paid in Cr${h.paidIn.toLocaleString()}, now worth Cr${worth(g, h).toLocaleString()}` : "",
      h.shares ? `${h.shares} ship share${h.shares === 1 ? "" : "s"}` : ""].filter(Boolean).join("; ");
  };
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
  const choiceNow = readShipChoice(), gunsNow = playerShip(choiceNow.design, choiceNow.name, S.crew, { hullLost: hullLost(g), faults: g.ship.faults ?? [], software: runningSoftware(g) }).crew.gunners;
  const atGuns = gunsNow.filter((h) => !!h).map((h) => h!.name), aboardNow = S.crew.filter((m) => !m.away);
  const onDuty = new Set(marinesOnDuty(aboardNow, atGuns).map((m) => m.name));
  const marinesAboard = aboardNow.filter((m) => rolesOf(m).includes("marine")).length;
  const marineMark = (m: CrewMember, post: string) => post !== "marine" || m.away ? ""
    : onDuty.has(m.name) ? ` <span class="duty" title="On duty: ready to board or repel boarders">\u26E8</span>`
    : ` <span class="duty off" title="At a gun: not on duty as a marine">\u26E8</span>`;
  /**
   * Who to put in a role: blank to start with, then everyone who could take it, with their skill for it. On a
   * filled role, Assign with blank takes the holder off it; on a vacant one, Assign waits for someone to be picked.
   */
  // Who can be put in role k: everyone but those already filling a role of this kind. Someone who holds it but fills
  // none (crew with no role, left over from another ship with more of their trade) is offered: they take the holder's
  // place. The list is filled when the menu is opened (crewOptions), not drawn for every role: with 800 aboard that was
  // 650,000 options, and Admin took many seconds to open.
  const crewOptions = (k: number) => {
    const s = roster.slots[k]!;
    const filling = new Set(roster.slots.filter((x) => x.post === s.post && x.member !== null).map((x) => x.member));
    return S.crew.map((m, i) => ({ m, i })).filter(({ i }) => !filling.has(i))
      .map(({ m, i }) => {
        // The skill, the post's characteristic DM, and the two together, as a check for the post would have them.
        // Untrained, -3 softened by Jack-of-all-Trades (skills.ts untrainedDM).
        const lv = levelFor(m, s.post), st = postStatOf(m, s.post), d = m.dm[st] ?? 0, un = untrainedDM(m), total = (lv < 0 ? un : lv) + d;
        const sign = (n: number) => `${n < 0 ? "−" : "+"}${Math.abs(n)}`;
        return `<option value="${i}">${esc(m.name)} (${lv < 0 ? `untrained${jackOf(m) ? `, Jack-of-all-Trades ${jackOf(m)}` : ""} ${sign(un)}` : `skill ${lv}`}, ${st} ${sign(d)}: ${sign(total)})</option>`;
      }).join("");
  };
  const crewChoice = (k: number) => {
    const s = roster.slots[k]!;
    const filled = s.member !== null;
    return `<select class="assign" data-slotpick="${k}" data-filled="${filled ? 1 : ""}"><option value="" selected>${filled ? "Nobody" : "Choose…"}</option></select><button type="button" class="small" data-slotassign="${k}" ${filled ? `title="Blank takes ${esc(S.crew[s.member!]!.name)} off this role"` : `disabled title="Pick someone first"`}>Assign</button>`;
  };
  const roleCell = (s: (typeof roster.slots)[number]) => `${esc(s.postName)}${s.locked ? ` <span class="m lock" title="The ship design's own role: it can't be removed">&#x1F512;</span>` : ""}`;
  const ps = payState(g, pay);
  const payHtml = ps.months
    ? `<p class="pay due">Pay due${ps.days < 0 ? ` since ${ps.due} (${-ps.days} day${ps.days === -1 ? "" : "s"} overdue)` : " today"}: <b>${owedText(ps)}</b>
        <button type="button" class="act" id="paycrew" ${ps.canPay ? "" : "disabled"}>Pay the crew</button></p>
       ${ps.canPay ? "" : `<p class="note">The account is Cr${(ps.owed - g.ship.credits).toLocaleString()} short.</p>`}
       <p class="loss">The crew are unhappy: DM−${Math.min(2, ps.months)} on every check they make for the ship${ps.months >= 2 ? `, and arriving at a starport each may walk off (2D + ${ps.months} months owed, 12+)` : ""}.</p>`
    : `<p class="pay">Next pay day ${ps.due}, in ${ps.days} day${ps.days === 1 ? "" : "s"}: Cr${pay.toLocaleString()}.</p>`;
  // Three tabs: the accounts, the crew, and the ship's log (newest first).
  const tab = (id: OfficeTab, label: string) => `<button type="button" data-otab="${id}" class="${V.officeTab === id ? "on" : ""}">${label}</button>`;
  const shown = (id: OfficeTab) => (V.officeTab === id ? "" : " hidden");
  const b = body(`<nav class="subtabs">${tab("accounts", "Accounts")}${tab("crew", "Crew")}${tab("law", "Law")}${tab("log", "Ship's log")}${tab("help", "Help")}</nav>
    <div class="otab" data-otab-panel="accounts"${shown("accounts")}>
    <h3 class="top">Account</h3>
    ${ledgerHtml(g)}
    <p class="funds"><input type="text" inputmode="numeric" class="money" id="fundsamt" placeholder="0" aria-label="Credits to pay in or take out">
      <button type="button" class="small" id="deposit">Deposit</button>
      <button type="button" class="small" id="withdraw" ${g.ship.credits > 0 ? "" : "disabled"}>Withdraw</button>
      <span class="m">payments and expenses outside the game's own</span></p>
    ${booksHtml(g)}
    ${shipsHtml(g)}
    <h3>Mortgage</h3>
    ${mortgageHtml(g)}
    <h3>Salaries</h3>
    ${payHtml}
    <p class="note">Salaries fall due every four weeks. Automatic payment is ${readSettings().autoPaySalaries ? "on" : "off"} (Settings).</p>
    <h3>Ship shares and pooled funds</h3>
    <p>${(() => {
      // Paid off, the shares pooled into her are spent: they became their owners' stake in her (funds.ts spendShares).
      const pooledNow = crewPooledShares(g);
      if (!mortgageState(g).paidOff) return `The crew mustered out with <b>${shares}</b> ship share${shares === 1 ? "" : "s"} between them.
        ${settings.poolShipShares ? `<b>${pooledNow}</b> are pooled into the ship, counting against its mortgage while their owners are aboard. A ship someone owns a part of counts as shares: its price times the part paid off, a share to each MCr1.` : "They keep them: pooling ship shares is off."}`;
      const stake = S.crew.reduce((s, m) => s + stakeOf(g, m), 0);
      return `The ship is paid off. ${stake ? `<b>${stake}</b> ship share${stake === 1 ? " was" : "s were"} spent on her: ${stake === 1 ? "its owner's" : "their owners'"} stake in the ship, paid out at Cr${SHARE_CR.toLocaleString()} a share from the account when ${stake === 1 ? "they leave" : "each leaves"}.` : "No ship shares were spent on her."}
        ${shares ? `The crew hold <b>${shares}</b> more ship share${shares === 1 ? "" : "s"} of their own${settings.poolShipShares && pooledNow ? `, ${pooledNow} of them pooled towards the next ship` : ""}.` : ""}`;
    })()}
      ${g.ship.extraShares ? `The ship also counts <b>${g.ship.extraShares.toLocaleString()}</b> additional share${g.ship.extraShares === 1 ? "" : "s"} (Settings), <b>${pooledShares(g).toLocaleString()}</b> in all.` : ""}</p>
    <p>${settings.poolCredits ? `The crew's mustering-out cash bought them <b>${Math.round(crewPart(g) * 100)}%</b> of the ship's account (a unit is worth Cr${unitValue(g).toFixed(2)}). Each takes their part of the account with them when they leave, profit or loss.` : "The crew keep their mustering-out cash: pooling credits is off."}</p>
    </div>
    <div class="otab" data-otab-panel="crew"${shown("crew")}>
    <h3 class="top">Crew <button type="button" class="small" id="assess-skills">Assess skills</button> ${(() => { const n = S.crew.filter((m) => termsDue(m, g.date) > 0).length; return `<button type="button" class="small${n ? " due" : ""}" id="ageing" title="Terms aboard ended, with their skills and the Ageing table">Ageing${n ? ` (${n} due)` : ""}</button>`; })()} <button type="button" class="small" data-app="chargen">Open CharGen</button></h3>
    <table class="crew"><tr><th>Post</th><th>Name</th><th>Species</th><th class="num">Age</th><th>UPP</th><th class="num">Post skill</th><th class="num">Cr / 4 weeks</th><th></th></tr>
      ${roster.slots.map((s, k) => {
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
            return `${st}${sc !== null ? ` ${sc}` : ""}, DM ${d >= 0 ? "+" : "−"}${Math.abs(d)}${lv >= 0 ? `: ${lv + d >= 0 ? "+" : "−"}${Math.abs(lv + d)} in all` : ""}`; })()}">${lv < 0 ? "untrained" : lv}${postStat(m, s.post) ? ` <span class="m">${postStat(m, s.post)}</span>` : ""}</td><td class="num">${s.post === m.post ? m.salary.toLocaleString() : ""}</td>
          <td class="num"><div class="crew-acts">${crewChoice(k)}<button type="button" class="small" data-replace="${k}" ${m.dead ? portOnly : goOnly(m, rolesOf(m).length <= 1)}>Replace</button>${remove}</div></td></tr>`;
      }).join("")}
      ${roster.spare.length ? `<tr><td colspan="8" class="spare-head">No role: assign them to one above, or let them go at a starport</td></tr>` : ""}
      ${roster.spare.map((i) => {
        const m = S.crew[i]!;
        return `<tr data-i="${i}" class="spare${m.dead ? " dead" : ""}"><td><i>${m.post ? `was ${esc(m.postName)}` : "No role"}</i></td><td class="who">${avatars ? `<img class="face" data-face="${i}" alt="">` : ""}${m.dead ? `<span class="skull" title="Dead since ${esc(m.dead)}">&#x2620;</span> ` : ""}${esc(m.name)}${woundText(m)}${awayText(m)}</td><td>${esc(m.species)}</td><td class="num">${ageNow(m, g.date)}</td>
          <td><span class="uwp">${m.dead ? "000000" : m.upp}</span></td><td class="num"></td><td class="num">${m.salary.toLocaleString()}</td>
          <td class="num"><button type="button" class="small" data-letgo="${i}" ${m.dead ? portOnly : goOnly(m, true)}>${m.dead ? "Remove" : "Let go"}</button></td></tr>`;
      }).join("")}
      <tr><td colspan="6"><b>Payroll</b></td><td class="num"><b>${pay.toLocaleString()}</b></td><td></td></tr></table>
    ${marinesAboard && !onDuty.size ? `<p class="m">No marines on duty: every one is at a gun, so if we are boarded it is at DM−2.</p>` : ""}
    <p><select id="addrole">${standardRoles().map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join("")}</select>
      <button type="button" class="small" id="addrolebtn">Add a role</button>
      ${SHIP.armed ? `<button type="button" class="small" id="gunnersbtn" title="Sensors' Local tab: each mount and the gunner on it">Gunners</button>` : ""}</p>
    <h3>Who sits where</h3>
    ${(() => {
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
    })()}
    <details class="why how"><summary>How this works</summary><p class="note">Automatic puts the best of a console's own post at it, among those not sat elsewhere. Sensors, with no sensor operator aboard, goes to the best free hand trained in Electronics (sensors) who has no console of their own, and only then to a gunner or a marine. Broker, with no steward, administrator, officer or captain free, goes to the best free hand trained in Broker who isn't a gunner, a marine or someone the Admin console takes. A spare console is empty until someone is put at it, and then works as the console for their role (a second pilot's is a Piloting console): its screen lights, the station's badge goes on the chair, and clicking it opens the station. Anyone can be put at any console. Seating is for show: the checks (the jump plot, the jump drive, docking and landing, the duties in a fight) are made by the best of each post's holders, else the best aboard, wherever they sit. "At its work" is the console's skill plus the characteristic DM that goes with it (untrained is −3): Pilot and DEX, Astrogation and EDU, Engineer (j-drive) and EDU, Electronics (sensors) and INT, Broker and EDU or SOC, Admin and EDU.</p>
    <p class="note">The ${esc(SHIP.type)} design's own roles are locked (&#x1F512;). Roles can be added from the standard list, and removed again. One crew member can fill several roles, each a different one (a pilot who is also the astrogator); a combined role such as Pilot/Astrogator needs both skills in one person. Hiring is always into a role; someone whose role goes to another, or whose added role is removed, stays aboard with no role until assigned again or let go. Pay follows their main role.</p></details>
    <p class="note">Rolled by Traveller-Char-Gen: full lifepath characters for the posts the ${esc(SHIP.type)} design calls for. Click a crew member for their record. ${atPort ? "" : "Crew can be replaced only at a starport."}</p>
    </div>
    <div class="otab" data-otab-panel="law"${shown("law")}>${lawHere ? lawSection(g, S.universe!, lawHere) : `<p class="note">The galaxy isn't loaded yet.</p>`}</div>
    <div class="otab" data-otab-panel="log"${shown("log")}>
    <h3 class="top">Ship's log</h3>
    <p><input type="search" id="logq" placeholder="Search the whole log" value="${esc(logQuery)}" autocomplete="off"></p>
    <div id="logbody"></div>
    <p class="note">Most recent first. The newest ${LOG_KEEP} entries are kept with the game; older ones are archived (${(g.ship.logArchived ?? 0).toLocaleString()} so far), to page back through or search.</p>
    </div>
    <div class="otab" data-otab-panel="help"${shown("help")}>${helpHtml()}</div>`);
  // The ship's log: the newest kept with the game, the archive (logarchive.ts) paged back through or searched.
  fillLog(b, g);
  b.querySelector<HTMLInputElement>("#logq")?.addEventListener("input", (e) => {
    logQuery = (e.target as HTMLInputElement).value;
    logOlder = 0;
    fillLog(b, g);
  });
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
      show("office");
    });
  }
  // Switching tabs just shows another part of the page, and is remembered.
  for (const t of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-otab]")) {
    t.addEventListener("click", () => {
      V.officeTab = t.dataset.otab as OfficeTab;
      for (const x of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-otab]")) x.classList.toggle("on", x === t);
      for (const panel of b.querySelectorAll<HTMLElement>("[data-otab-panel]")) panel.hidden = panel.dataset.otabPanel !== V.officeTab;
      // Help opens where it was left; the other tabs at their tops.
      b.scrollTop = V.officeTab === "help" ? helpScroll : 0;
      sideForTab();
    });
  }
  const side = sidePanel("Admin", `<p class="note">Select a crew member.</p>`);
  // Admin's side panel is wider: a crew member's record and the applicants need the room.
  content.classList.add("wide-side");
  /** Skills as chips, the post's own first and marked, with the characteristic DM that goes with them. */
  const skillsHtml = (m: CrewMember, postId: string) => {
    const stat = postStat(m, postId);
    // Hovering a skill shows the characteristic paired with it, its score and DM, and the two together.
    const tip = (c: ReturnType<typeof skillChips>[number]) => {
      const ss = skillStatOf(m, c.name, c.spec, c.post, postId), st = ss?.stat;
      if (!st) return /^Jack/.test(c.name) ? "Never rolled on its own: it softens the penalty for untrained checks" : "No usual characteristic: the check decides";
      const imp = c.level >= 0 && augmentedSkill(m as CrewMember) === c.name ? 1 : 0, score = statScore(m, st), d = m.dm[st] ?? 0, sum = c.level + d + imp;
      const sign = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n)}`;
      return `${st}${score !== null ? ` ${score}` : ""}, DM ${sign(d)}: ${c.text.replace(/ -?\d+$/, "")}${imp ? ", Skill Augmentation +1" : ""} ${sign(sum)} in all${ss!.fallback ? " (the role's characteristic: the book gives the skill none)" : ""}`;
    };
    return `<p class="chips">${skillChips(m, postId).map((c) =>
      `<span class="chip${c.post ? " post" : ""}" title="${esc(tip(c))}">${esc(c.text)}${c.post && stat ? ` <span class="dm">${stat}</span>` : ""}</span>`).join("")}</p>`;
  };
  /** A crew member's record; the skills highlighted are those of the role they were picked in (else their main one). */
  const showMember = (m: CrewMember, role = m.post) => {
    ageingDone = null;
    // The dead (crew.ts dead): greyed, a skull, their UPP all zeros; Replace and Assign are on the crew list.
    side.innerHTML = `<h2>Admin</h2>
      ${m.dead ? `<p class="loss"><span class="skull">&#x2620;</span> Dead since ${esc(m.dead)}. Replace them from the crew list, or remove them at a starport.</p>` : ""}
      <div class="${m.dead ? "dead-card " : ""}who-head${avatars ? "" : " no-pic"}">
        ${avatars ? `<img class="portrait" alt="${esc(m.name)}">` : ""}
        <div>
          <p class="world"><b>${esc(m.name)}</b> <span class="uwp">${m.dead ? "000000" : m.upp}</span></p>
          <p class="where">${esc(rolesText(m))}<br>${esc(m.species)} · ${esc(m.gender)} · age ${ageNow(m, S.game!.date)}</p>
          <dl><dt>Salary</dt><dd>Cr${m.salary.toLocaleString()} every four weeks</dd>
            ${m.joined && S.crew.includes(m) ? `<dt>Aboard</dt><dd>${aboardText(m.joined, S.game!.date)} <span class="m">since ${esc(m.joined)}</span></dd>` : ""}</dl>
        </div>
      </div>
      <h3>Skills${role ? ` <span class="m">for ${esc((() => { try { return standardRoles().find((r) => r.id === role)?.name ?? role; } catch { return role; } })())}</span>` : ""}</h3>${skillsHtml(m, role)}
      <h3>Careers</h3><p>${esc(m.careers)}</p>
      <h3>Mustering-out benefits</h3><p>${esc(benefitText(m))}</p>
      ${holdingText(m) ? `<p class="m">Pooled into the ship: ${holdingText(m)}.</p>` : ""}
      ${fullRecord(m)}
      ${S.crew.includes(m) ? `<div class="acts">${window.traveller?.editInCharGen ? `<button type="button" class="small" id="edit-chargen" title="Opens them in Char-Gen, in a window of the game's. Save them there and their record here is updated">Edit in Char-Gen…</button> ` : ""}<button type="button" class="small" id="save-chargen" title="A .traveller file Traveller-Char-Gen opens: their record as it stands in this game">Save as a Char-Gen character…</button></div>` : ""}`;
    const img = side.querySelector<HTMLImageElement>("img.portrait");
    if (img) void portraitOf(m).then((url) => { img.src = url; }).catch(() => img.remove());
    side.querySelector<HTMLButtonElement>("#save-chargen")?.addEventListener("click", () => void saveCharacter(m));
    side.querySelector<HTMLButtonElement>("#edit-chargen")?.addEventListener("click", () => void editInCharGen(m));
  };
  /**
   * Ageing (ageing.ts, the user's design of 12 December 2026): each crew member with a term aboard ended, their
   * choices for it, the anagathics, and one button that sees to them all.
   */
  const showAgeing = () => {
    const today = S.game!.date, pay = readAnagathics(), credits = S.game!.ship.credits;
    const cr = (n: number) => `Cr${Math.round(n).toLocaleString()}`;
    const due = S.crew.filter((m) => termsDue(m, today) > 0);
    const planOf = (m: CrewMember) => ageingPlans.get(m.name) ?? defaultPlan(m);
    const rolls = (m: CrewMember) => ageingRolls(m, termsDue(m, today));
    // Paid from their own cash, a term at a time while it lasts, each term's pension in first (pick 7a: those who can't
    // afford it go without).
    const ownTerms = (m: CrewMember) => ownAnagathics(m, termsDue(m, today));
    const shipTotal = pay === "ship" ? due.reduce((n, m) => n + rolls(m) * ANAGATHICS_CR, 0) : 0;
    const short = shipTotal > credits;
    const next = S.crew.map((m) => ({ m, at: termEnds(m) })).filter((x): x is { m: CrewMember; at: string } => !!x.at).sort((a, b) => dayOf(a.at) - dayOf(b.at))[0];
    const card = (m: CrewMember, k: number) => {
      const n = termsDue(m, today), r = rolls(m), p = planOf(m), terms = termsOf(m);
      // Aimed at a skill: only the services and tables that give it, the best first (the user's, 16 December 2026).
      const aims = p.aim ? aimOptions(m, p.aim) : [];
      const ended = addDays(m.joined!, ((m.termsAboard ?? 0) + n) * TERM_DAYS);
      const ana = !r || pay === "none" ? ""
        : pay === "ship" ? `Anagathics: ${cr(r * ANAGATHICS_CR)} from the ship's account, no ageing roll.`
        : ownTerms(m) >= r ? `Anagathics: ${cr(r * ANAGATHICS_CR)} of their own ${cr(m.benefits.cash + n * termPension(m))}, no ageing roll.`
        : `<span class="bad">Can't afford anagathics${ownTerms(m) ? ` for every term` : ""}: ${cr(m.benefits?.cash ?? 0)} of their own${termPension(m) ? ` and ${cr(termPension(m))} of pension a term` : ""}, ${cr(ANAGATHICS_CR)} a term.</span>`;
      const pension = termPension(m) ? `Pension: ${cr(n * termPension(m))} into their own cash (${cr(termPension(m) / 4)} a year${n > 1 ? `, ${n} terms` : ""}).` : "";
      const opt = (v: string, label: string, sel: boolean) => `<option value="${esc(v)}"${sel ? " selected" : ""}>${esc(label)}</option>`;
      return `<div class="age-card">
        <p><b>${esc(m.name)}</b> <span class="m">${esc(m.postName || "no post")} · age ${ageNow(m, today)} · ${terms} term${terms === 1 ? "" : "s"}</span></p>
        <p class="m">${n === 1 ? "A term" : `${n} terms`} aboard ended${n > 1 ? `, the last` : ""} on ${ended}. ${r ? `${r === n ? (n === 1 ? "It ends" : "Each ends") : `${r} of them end`} with an ageing roll, 2D DM−${terms + 1 + n - r}${r > 1 ? " and worse" : ""}.` : "No ageing roll yet: under four terms."}</p>
        <label class="row">Aim for <select data-ageaim="${k}">${opt("", "Nothing: I'll choose the service and table", !p.aim)}${SKILL_CHOICES.map((s) => { const l = skillLevel(m, s); return opt(s, `${s}${l >= 0 ? ` (now ${l})` : ""}`, s === p.aim); }).join("")}</select></label>
        ${p.aim ? (() => { const a = aims.find((x) => x.career === p.career && x.table === p.table) ?? aims[0]; return a ? `<p class="m">${a.rows === 1 ? "One" : a.rows} of the six rows of ${esc(a.label)}'s ${esc(a.table)} give${a.rows === 1 ? "s" : ""} ${esc(p.aim)}; advancement (${a.advancement}, ${Math.round(a.pass * 100)}%) gives another roll.${skillLevel(m, p.aim) >= 4 ? ` <span class="bad">${esc(p.aim)} is at 4 already: no more.</span>` : ""}</p>` : ""; })() : ""}
        <label class="row">Served as <select data-agecareer="${k}">${(p.aim ? [...new Map(aims.map((x) => [x.career, x.label]))].map(([value, label]) => ({ value, label })) : CAREER_CHOICES).map((c) => opt(c.value, c.label, c.value === p.career)).join("")}</select></label>
        <label class="row">Skill table <select data-agetable="${k}">${p.aim
          ? aims.filter((x) => x.career === p.career).map((x) => opt(x.table, `${x.table} (${x.rows} of 6)`, x.table === p.table)).join("")
          : `${opt("auto", "Auto: the best for their post", p.table === "auto")}${tablesFor(m, p.career).map((t) => opt(t, t, t === p.table)).join("")}`}</select></label>
        ${r ? `<label class="row">Ageing takes <select data-agelose="${k}">${LOSE_ORDERS.map((o) => opt(o.join(","), o.join(", "), o.join(",") === p.lose.join(","))).join("")}</select>
          and at −6 <select data-agemental="${k}">${opt("EDU", "EDU", p.mental === "EDU")}${opt("INT", "INT", p.mental === "INT")}</select></label>` : ""}
        ${pension ? `<p class="m">${pension}</p>` : ""}
        ${ana ? `<p class="m">${ana}</p>` : ""}
        ${due.length > 1 ? `<div class="acts"><button type="button" class="small" data-agego="${k}"${pay === "ship" && r * ANAGATHICS_CR > credits ? ` disabled title="The account holds ${cr(credits)}"` : ""}>See to ${esc(m.name)} only</button></div>` : ""}
      </div>`;
    };
    side.innerHTML = `<h2>Admin</h2><h3 class="top">Ageing</h3>
      <p class="note">Every four years aboard, from the day each came aboard, is a term: a roll on a skill table (the service and table chosen for the skill aimed for, their post's to start with), then an advancement roll (on a pass, a rank, any skill it brings and another skill roll), and four years of any pension into their own cash. From the fourth term in all, the Ageing table (Core p49): 2D minus their terms, the physical characteristics down in the order chosen. A characteristic at 0 is an ageing crisis: the ship pays the 1D × Cr10,000 of care if the account can, else they die. Skills stop at 4, and at 3 × (INT + EDU) levels in all.</p>
      <label class="row">Anagathics <select id="age-pay">
        <option value="none"${pay === "none" ? " selected" : ""}>None</option>
        <option value="own"${pay === "own" ? " selected" : ""}>Each pays from their own cash</option>
        <option value="ship"${pay === "ship" ? " selected" : ""}>The ship pays</option></select></label>
      <p class="m">${DOSES_A_TERM} doses a term at ${cr(DOSE_CR)} each (Core p115): ${cr(ANAGATHICS_CR)} a term, and no ageing roll for it.${pay === "ship" ? ` <b>${cr(shipTotal)}</b> in all from the account (${cr(credits)} in it).` : ""}</p>
      ${ageingDone ? `<h3>Done</h3>${ageingDone.map((d) => `<h4>${esc(d.name)}${d.died ? ` <span class="bad">died</span>` : ""}</h4><ul class="age-lines">${d.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`).join("")}` : ""}
      ${due.length ? `${due.map(card).join("")}
        <div class="acts"><button type="button" class="act" id="age-go"${short ? ` disabled title="The account holds ${cr(credits)}"` : ""}>See to ${due.length === 1 ? "the term" : `all ${due.length}`}</button></div>`
        : `<p class="note">Nobody has a term aboard ended.${next ? ` Next: ${esc(next.m.name)}, on ${next.at}.` : ""}</p>`}`;
    const set = (k: number, change: Partial<TermPlan>) => { const m = due[k]!; ageingPlans.set(m.name, { ...planOf(m), ...change }); showAgeing(); };
    side.querySelector<HTMLSelectElement>("#age-pay")?.addEventListener("change", (e) => {
      try { localStorage.setItem(ANAGATHICS_PREF, (e.target as HTMLSelectElement).value); } catch { /* no storage */ }
      showAgeing();
    });
    // A skill aimed for picks the service and table (ageing.ts aimOptions); either can then be changed among those
    // that give it, the aim kept. With no aim, any.
    for (const s of side.querySelectorAll<HTMLSelectElement>("select[data-ageaim]")) s.addEventListener("change", () => { const m = due[Number(s.dataset.ageaim)]!; ageingPlans.set(m.name, aimedPlan(m, planOf(m), s.value)); showAgeing(); });
    for (const s of side.querySelectorAll<HTMLSelectElement>("select[data-agecareer]")) s.addEventListener("change", () => {
      const k = Number(s.dataset.agecareer), m = due[k]!, p = planOf(m);
      set(k, { career: s.value, table: p.aim ? aimOptions(m, p.aim).find((x) => x.career === s.value)?.table ?? "auto" : "auto" });
    });
    for (const s of side.querySelectorAll<HTMLSelectElement>("select[data-agetable]")) s.addEventListener("change", () => set(Number(s.dataset.agetable), { table: s.value }));
    for (const s of side.querySelectorAll<HTMLSelectElement>("select[data-agelose]")) s.addEventListener("change", () => set(Number(s.dataset.agelose), { lose: s.value.split(",") as TermPlan["lose"] }));
    for (const s of side.querySelectorAll<HTMLSelectElement>("select[data-agemental]")) s.addEventListener("change", () => set(Number(s.dataset.agemental), { mental: s.value as TermPlan["mental"] }));
    // Everyone due at once, or one of them (the user's, 12 December 2026).
    const go = async (btn: HTMLButtonElement, who: CrewMember[]) => {
      const cost = pay === "ship" ? who.reduce((n, m) => n + rolls(m) * ANAGATHICS_CR, 0) : 0;
      if (!confirm(`See to the terms aboard of ${who.map((m) => m.name).join(", ")}?${cost ? `\n\nAnagathics: ${cr(cost)} from the ship's account.` : ""}\n\nThe skill, advancement and ageing rolls are made now and can't be undone.`)) return;
      btn.disabled = true;
      try { ageingDone = await processAgeing(S, who.map((m) => ({ m, plan: planOf(m) })), pay); }
      catch (err) { showMessage(`Could not see to the ageing: ${errText(err)}`, true); return; }
      show("office");
    };
    side.querySelector<HTMLButtonElement>("#age-go")?.addEventListener("click", (e) => void go(e.currentTarget as HTMLButtonElement, due));
    for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-agego]")) b.addEventListener("click", () => void go(b, [due[Number(b.dataset.agego)]!]));
  };
  /**
   * Every skill aboard (the user's, 2026-12-03), each speciality on its own: who has it, best first by level plus the DM
   * of their best of the characteristics the book's examples use with the skill (skillStatOf, as the record's tooltips
   * have it). A name opens that crew member's record.
   */
  const assessSkills = () => {
    ageingDone = null;
    const sign = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n)}`;
    const bySkill = new Map<string, { stats: readonly string[]; who: { i: number; level: number; dm: number; stat: string }[] }>();
    S.crew.forEach((m, i) => {
      for (const c of skillChips(m, "")) {
        const key = c.spec ? `${c.name} (${c.spec})` : c.name, stat = skillStatOf(m, c.name, c.spec, false, "")?.stat;
        const e = bySkill.get(key) ?? { stats: bookStats(c.name, c.spec), who: [] };
        // A Skill Augmentation for it (skills.ts augmentedSkill): DM+1, with the characteristic's.
        const imp = c.level >= 0 && augmentedSkill(m) === c.name ? 1 : 0;
        e.who.push({ i, level: c.level, dm: (stat ? m.dm[stat] ?? 0 : 0) + imp, stat: `${stat ?? ""}${imp ? " +implant" : ""}` });
        bySkill.set(key, e);
      }
    });
    const skills = [...bySkill.entries()].sort(([a], [b]) => a.localeCompare(b));
    const rows = skills.map(([name, { stats, who }]) => {
      const stat = stats.length ? stats.join(" or ") : null;
      who.sort((a, b) => b.level + b.dm - (a.level + a.dm) || b.level - a.level || S.crew[a.i]!.name.localeCompare(S.crew[b.i]!.name));
      return `<tr class="skill-head"><th colspan="4">${esc(name)} <span class="mi">${stat ?? (/^Jack/.test(name) ? "softens untrained checks" : "no usual characteristic")}</span></th></tr>
        ${who.map((w) => { const m = S.crew[w.i]!; return `<tr data-assess="${w.i}"><td>${esc(m.name)}${m.away ? ` <span class="mi">away</span>` : ""}${m.refusing ? ` <span class="mi">refusing duty</span>` : ""}</td><td class="num">${w.level}</td><td class="num">${stat ? `${sign(w.dm)}${stats.length > 1 || w.stat.endsWith("implant") ? ` <span class="mi">${w.stat}</span>` : ""}` : ""}</td><td class="num"><b>${sign(w.level + w.dm)}</b></td></tr>`; }).join("")}`;
    }).join("");
    side.innerHTML = `<h2>Admin</h2><h3 class="top">Skills aboard</h3>
      <p class="note">Each skill the crew have, and who has it, best first: their level plus their best DM of the characteristics the book's own example checks use with the skill. A check uses those and any its task calls for, whichever is best. Click a name for their record.</p>
      ${skills.length ? `<table class="trade assess"><tr><th>Crew member</th><th class="num">Level</th><th class="num">DM</th><th class="num">In all</th></tr>${rows}</table>` : `<p class="note">Nobody aboard has a skill.</p>`}`;
    for (const tr of side.querySelectorAll<HTMLElement>("tr[data-assess]")) tr.addEventListener("click", () => showMember(S.crew[Number(tr.dataset.assess)]!));
  };
  // Applicants for a post at this port this week, from Char-Gen: hire one in place of a crew member (i), or into a vacant post.
  const showApplicants = async (post: string, postName: string, i: number | null) => {
    const m = i === null ? null : S.crew[i]!;
    side.innerHTML = `<h2>Admin</h2><p class="note">Looking for a ${esc(postName.toLowerCase())} at the port…</p>`;
    const { key, list, beltKey, belters } = await applicantsFor(post);
    const here = hereOf(S.universe!, g), searchers = handSearchers(here, S.crew, moraleDM(g)), found = handsHere(g, here);
    // Who goes asking, and for what (the user's picks, 10 December 2026): any of the crew, each for a skill of their own;
    // the crew's best, for the skill last asked for, unless chosen.
    const lastSkill = g.ship.handsAsking?.party[0]?.skill ?? g.ship.handsFound?.find((f) => !f.batch)?.skill ?? HAND_SKILLS[0]!;
    const picks = handPicked.size ? handPicked : new Map(searchers.slice(0, 1).map((s) => [s.m.name, lastSkill] as const));
    const pop = searchers[0]?.dms.find((d) => d.label.startsWith("population"));
    const skillOptions = (sel: string) => HAND_SKILLS.map((s) => `<option value="${esc(s)}"${s === sel ? " selected" : ""}>${esc(s)}</option>`).join("");
    const card = (c: CrewMember, attr: string, k: number) => `<div class="applicant">
        <div class="applicant-head"><p class="world"><b>${esc(c.name)}</b> <span class="uwp">${c.upp}</span></p>
          <button type="button" class="act" data-${attr}="${k}">Hire ${esc(c.name)}</button></div>
        <p class="where">${esc(c.species)} · ${esc(c.gender)} · age ${c.age} · post skill ${c.level}${postStat(c, c.post) ? `, ${postStat(c, c.post)}` : ""} · Cr${c.salary.toLocaleString()} every four weeks</p>
        ${skillsHtml(c, post)}
        <p class="m">${esc(c.careers)}</p>
        <p class="m">Benefits: ${esc(benefitText(c))}</p>
        ${fullRecord(c)}</div>`;
    const former = formerHere();
    // Letting them go cashes in what they pooled, at what it is worth now.
    const h = m ? holdingOf(g, m) : undefined;
    const outText = h ? [h.units ? `Cr${worth(g, h).toLocaleString()} (they paid in Cr${h.paidIn.toLocaleString()})` : "", h.shares ? `${h.shares} ship share${h.shares === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ") : "";
    side.innerHTML = `<h2>Admin</h2>
      ${m ? `<p class="world"><b>Replace ${esc(m.name)}</b></p>
      <p class="where">${esc(postName)} · now Cr${m.salary.toLocaleString()} every four weeks · skill ${Math.max(0, levelFor(m, post))}${postStat(m, post) ? `, ${postStat(m, post)}` : ""}${rolesOf(m).length > 1 ? ` · keeps ${esc(rolesText(takeRole(m, post)))}` : ""}</p>` : `<p class="world"><b>Hire ${/^[aeiou]/i.test(postName) ? "an" : "a"} ${esc(postName.toLowerCase())}</b></p><p class="where">The role is vacant.</p>`}
      ${outText ? `<p class="m">Leaving, they take their part of the pot: ${outText}.</p>` : ""}
      <h3>Applicants at ${esc(hereOf(S.universe!, g).name)}</h3>
      ${list.length ? "" : `<p class="note">Nobody is looking for a berth.</p>`}
      ${list.map((c, k) => card(c, "hire", k)).join("")}
      ${belters.length ? `<h3>Belters off the rocks</h3><p class="note">Asteroid miners and salvage hands from the belt, looking for any berth: taken on for this post, at its pay.</p>${belters.map((c, k) => card(c, "belter", k)).join("")}` : ""}
      ${former.length ? `<h3>Recently let go here</h3>${former.map((f, k) => `<div class="applicant">
        <div class="applicant-head"><p class="world"><b>${esc(f.m.name)}</b> <span class="uwp">${f.m.upp}</span></p>
          <button type="button" class="act" data-rehire="${k}">Take ${esc(f.m.name)} back</button></div>
        <p class="where">was ${esc(f.m.postName || "crew")} · left ${f.date} · ${esc(postName.toLowerCase())} skill ${Math.max(0, levelFor(f.m, post))} · Cr${f.m.salary.toLocaleString()} every four weeks</p>
        ${skillsHtml(f.m, post)}</div>`).join("")}` : ""}
      <details class="ask-fold" id="askfold"${askRoundOpen ? " open" : ""}><summary><h3>Ask round for someone${askingRound(g) ? ` <span class="m">· asking now</span>` : ""}</h3></summary>
      ${askingRound(g) ? `<p class="note">Asking round ${esc(here.name)}: ${esc((g.ship.handsAsking?.party ?? []).map((p) => `${p.who} for someone with ${p.skill}`).join("; ") || `the crew, for someone with ${g.ship.handsFound?.find((f) => !f.batch)?.skill ?? "a skill"}`)}. Anyone found earlier is still listed below.</p>`
        : `<p class="note">Tick who goes and pick the skill each asks for. Each asks round ${esc(here.name)} on their own, all at once: Admin (EDU) or Streetwise (INT or SOC), 8+, 1D days${pop ? `, ${esc(pop.label)} ${pop.dm >= 0 ? "+" : "−"}${Math.abs(pop.dm)}` : ""}. Each success finds one, Effect 4+ two. The search ends when the last of them is back; whoever is found can take any post here for four weeks.</p>
      <table class="ask-table"><thead><tr><th></th><th>Who</th><th>Asks with</th><th class="num">DM</th><th class="num">Chance</th><th>Asks for</th></tr></thead><tbody>
      ${searchers.map((s, k) => `<tr><td><input type="checkbox" id="askwho${k}" data-handwho="${esc(s.m.name)}" ${picks.has(s.m.name) ? "checked" : ""}></td>
        <td><label for="askwho${k}">${esc(s.m.name)}</label></td><td class="m">${esc(s.hand.skill)}</td><td class="num m">${s.dm >= 0 ? "+" : "−"}${Math.abs(s.dm)}</td><td class="num m">${Math.round(s.chance * 100)}%</td>
        <td><select data-handskill="${esc(s.m.name)}">${skillOptions(picks.get(s.m.name) ?? lastSkill)}</select></td></tr>`).join("")}</tbody></table>
      <div class="acts"><button type="button" class="act" id="askround">Ask round · 1D days</button></div>`}
      </details>
      ${found.length ? `<h3>Found asking round</h3>${found.map((f, k) => `<p class="m">Asked for: ${esc(f.skill)}; here until ${f.until}.</p>${card(forPost(f.m, post), "found", k)}`).join("")}` : ""}
      <h3>Or someone you made</h3>
      <button type="button" class="act" id="load">Load a saved character…</button>
      <input type="file" id="loadfile" accept=".traveller,.json,application/json" hidden>
      <p class="note">A .traveller file saved from Traveller-Char-Gen.</p>
      <button type="button" class="act" id="keep">${m ? `Keep ${esc(m.name)}` : "Leave it vacant"}</button>`;
    const hire = (who: CrewMember) => {
      // The one hired leaves the list. Replacing someone: if this was their only role they leave, and stay at the
      // port looking for a berth; if they have others, they keep those and only lose this one.
      // The dead (crew.ts dead) go whatever roles they held, and nothing is paid out: that was seen to when they died.
      const keeps = m && !m.dead && rolesOf(m).length > 1;
      // A stakeholder in the paid-off ship goes only if the account can pay out their shares (funds.ts canLeave).
      if (m && !m.dead && !keeps && !canLeave(g, m)) { showMessage(cantGo(g, m)); return; }
      // Someone found asking round: taken on for this post, and off the list of those found.
      const fh = found.find((f) => f.m === who);
      if (fh) {
        writeGame(withoutFound(S.game!, fh));
        who = forPost(who, post);
      }
      if (list.includes(who)) writePool(key, list.filter((c) => c !== who));
      if (belters.includes(who)) writePool(beltKey, belters.filter((c) => c !== who));
      // One of the former crew back: into this post, and off the list of those let go here.
      const back = former.find((f) => f.m === who);
      if (back) who = { ...who, post, postName };
      // Aboard from today; one of the former crew back starts again.
      who = { ...who, joined: g.date };
      S.crew = i === null ? [...S.crew, who] : keeps ? [...S.crew.map((x, j) => (j === i ? takeRole(x, post) : x)), who] : S.crew.map((x, j) => (j === i ? who : x));
      // Hired, and whoever they replace let go, in one write.
      let next = S.game!;
      if (back) next = withoutFormer(next, back);
      if (m && !keeps && !m.dead) next = withFormer(next, m);
      if (next !== S.game) writeGame(next, S.crew); else writeCrew(g.ship.crewSeed, S.crew);
      poolFunds(S);
      show("office");
    };
    const file = side.querySelector<HTMLInputElement>("#loadfile")!;
    side.querySelector<HTMLButtonElement>("#load")?.addEventListener("click", () => file.click());
    file.addEventListener("change", async () => {
      const f = file.files?.[0];
      if (!f) return;
      try {
        const text = await f.text(), loaded = fromSaved(text, post);
        // The same name is the same person (the user's, 5 December 2026): their record updated in place, roles and all.
        const j = S.crew.findIndex((x) => x.name === loaded.name);
        if (j < 0) { hire(loaded); return; }
        const was = S.crew[j]!, now = updatedFrom(was, text, post);
        S.crew = S.crew.map((x, k) => (k === j ? now : x));
        if (S.game) {
          const line = `${now.name}'s record was updated from a saved character${now.upp !== was.upp || now.age !== was.age ? ` (${was.upp}, age ${was.age}, now ${now.upp}, age ${now.age})` : ""}. Their roles stay as they were.`;
          const moved = rekeyMember(S.game, memberKey(was), memberKey(now));
          S.game = { ...moved, ship: { ...moved.ship, log: [`${logDate(moved)} ${line}`, ...(moved.ship.log ?? [])].slice(0, LOG_CAP) } };
          writeGame(S.game, S.crew);
        }
        poolFunds(S);
        show("office");
      } catch (err) {
        showMessage(errText(err));
      }
    });
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-hire]")) {
      btn.addEventListener("click", () => hire(list[Number(btn.dataset.hire)]!));
    }
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-found]")) {
      btn.addEventListener("click", () => hire(found[Number(btn.dataset.found)]!.m));
    }
    // Who goes and for what, remembered as they are ticked and picked (handPicked).
    const readPicks = () => {
      handPicked.clear();
      for (const cb of side.querySelectorAll<HTMLInputElement>("input[data-handwho]")) {
        if (!cb.checked) continue;
        const who = cb.dataset.handwho!, sel = [...side.querySelectorAll<HTMLSelectElement>("select[data-handskill]")].find((s) => s.dataset.handskill === who);
        handPicked.set(who, sel?.value ?? lastSkill);
      }
    };
    for (const el of side.querySelectorAll<HTMLElement>("input[data-handwho], select[data-handskill]")) el.addEventListener("change", readPicks);
    // Folded until opened (the user's, 11 December 2026), and kept as it was left while the screen is drawn again.
    side.querySelector<HTMLDetailsElement>("#askfold")?.addEventListener("toggle", (e) => { askRoundOpen = (e.currentTarget as HTMLDetailsElement).open; });
    // Ask round: for each who goes, two people rolled leaning to their skill now, and their check says how many are found.
    side.querySelector<HTMLButtonElement>("#askround")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      readPicks();
      if (!handPicked.size) { showMessage("Tick at least one of the crew to go asking."); return; }
      btn.disabled = true; btn.textContent = "Asking…";
      try {
        const asks: HandAsk[] = [];
        for (const [who, skill] of handPicked) {
          const [, name, spec] = /^(.+?)(?: \((.+)\))?$/.exec(skill)!;
          const salt = [...who].reduce((h, c) => h * 31 + c.charCodeAt(0), 0) % 9973;
          const seed = sineSeed(g.ship.crewSeed + dayOf(g.date) * 17 + g.hour + skill.length * 131 + salt);
          asks.push({ who, skill, pool: await rollLeaning(post, leanFor(name!, spec), seed, 2, hireDM(here.profile.population, here.profile.starport)) });
        }
        writeGame(lookForHand(S.game!, here, S.crew, asks));
      } catch (err) {
        showMessage(errText(err));
        btn.disabled = false; btn.textContent = "Ask round · 1D days";
      }
    });
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-belter]")) {
      btn.addEventListener("click", () => hire(belters[Number(btn.dataset.belter)]!));
    }
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-rehire]")) {
      btn.addEventListener("click", () => hire(former[Number(btn.dataset.rehire)]!.m));
    }
    side.querySelector<HTMLButtonElement>("#keep")?.addEventListener("click", () => (m ? showMember(m) : show("office")));
  };
  /** Crew let go at this port in the last FORMER_DAYS, still looking for a berth here (ShipState.formerCrew). */
  const formerHere = () => (S.game!.ship.formerCrew ?? []).filter((f) => f.at === S.game!.at && dayOf(S.game!.date) - dayOf(f.date) <= FORMER_DAYS);
  /** Someone let go, or replaced: they stay at the port, and the stale entries go. */
  const withFormer = (g1: GameState, m: CrewMember): GameState => {
    const kept = (g1.ship.formerCrew ?? []).filter((f) => dayOf(g1.date) - dayOf(f.date) <= FORMER_DAYS);
    return { ...g1, ship: { ...g1.ship, formerCrew: [...kept, { at: g1.at, date: g1.date, m }] } };
  };
  const withoutFormer = (g1: GameState, f: NonNullable<GameState["ship"]["formerCrew"]>[number]): GameState =>
    ({ ...g1, ship: { ...g1.ship, formerCrew: (g1.ship.formerCrew ?? []).filter((x) => x.m.name !== f.m.name || x.date !== f.date || x.at !== f.at) } });
  /** This week's applicants at this port for a post: as rolled (seeded by port, week and post), or as hiring has left them. */
  const applicantsFor = async (post: string) => {
    const key = poolKey(g.at, g.date, post);
    const postHash = [...post].reduce((h, c) => h * 31 + c.charCodeAt(0), 0) % 997;
    // The port by its hex as text: Number() of a galaxy hex ("Beyo 0705") was NaN, so every port, week and post
    // rolled the same four applicants (all human, as it happened).
    const portHash = [...g.at].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1_000_003, 7);
    const seed = sineSeed(g.ship.crewSeed + portHash * 31 + weekOf(g.date) * 7 + postHash * 13);
    // More at bigger ports (applicantCount), and belters off the rocks where the system has a belt (beltersAt): their
    // own list, kept as the applicants are.
    const w = hereOf(S.universe!, g);
    const beltKey = `${key}|belters`, beltN = beltersAt(w.trade.some((t) => t.code === "As"), w.pbg.belts);
    // Each rolled for a skill level by the port (hireDM, hireLevel).
    const hdm = hireDM(w.profile.population, w.profile.starport);
    const list = readPool(key) ?? await rollApplicants(post, seed, applicantCount(w.profile.population, w.profile.starport), hdm);
    const belters = beltN ? readPool(beltKey) ?? await rollLeaning(post, BELTER, seed ^ 0x5bd1e995, beltN, hdm) : [];
    return { key, list, beltKey, belters };
  };
  b.querySelector<HTMLButtonElement>("#paycrew")?.addEventListener("click", () => { if (payCrew(S.game!, pay, false, (crew) => { S.crew = crew as CrewMember[]; })) crewPaid(S); });
  // Paying money into the account, or taking it out: a sum typed with thousands separators.
  const fundsBox = b.querySelector<HTMLInputElement>("#fundsamt");
  if (fundsBox) {
    moneyInput(fundsBox, () => {});
    const amount = () => Math.abs(Number(fundsBox.value.replace(/[^0-9]/g, "")) || 0);
    b.querySelector<HTMLButtonElement>("#deposit")?.addEventListener("click", () => { const next = moveFunds(S.game!, amount()); if (next) writeGame(next); });
    b.querySelector<HTMLButtonElement>("#withdraw")?.addEventListener("click", () => {
      const a = amount(), most = Math.max(0, S.game!.ship.credits);
      if (a > most) { showMessage(`The account holds Cr${most.toLocaleString()}.`); return; }
      const next = moveFunds(S.game!, -a); if (next) writeGame(next);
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
    // A vacant role needs someone picked; on a filled one, blank takes the holder off.
    if (btn) { const off = sel.value === "" && !sel.dataset.filled; btn.disabled = off; btn.title = off ? "Pick someone first" : sel.value === "" ? "Take them off this role" : ""; }
  });
  b.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const btn = el.closest("button") as HTMLButtonElement | null;
    if (btn?.disabled) return;
    if (btn?.dataset.replace) { const s = roster.slots[Number(btn.dataset.replace)]!; void showApplicants(s.post, s.postName, s.member); return; }
    if (btn?.dataset.fill) { const s = roster.slots[Number(btn.dataset.fill)]!; void showApplicants(s.post, s.postName, null); return; }
    if (btn?.dataset.slotassign !== undefined) {
      // Someone else takes the role: whoever filled it loses it (and may be left with none); someone with no role
      // takes it as their main one, at their level and pay for it; anyone else takes it as well as their own.
      const k = Number(btn.dataset.slotassign), s = roster.slots[k]!;
      const v = b.querySelector<HTMLSelectElement>(`select[data-slotpick="${k}"]`)?.value ?? "";
      // Blank: nobody, so whoever filled it comes off the role.
      const i = v === "" ? -1 : Number(v);
      if (i === s.member || (i === -1 && s.member === null)) return;
      const next = S.crew.map((x, j) => j === s.member ? takeRole(x, s.post) : j === i ? giveRole(x, s.post, spareSet.has(i)) : x);
      // Someone who already held the role without filling it takes the holder's place in the list: the roster fills
      // a role with the first who hold it, so they get it, not another spare of the same trade further down.
      if (i >= 0 && s.member !== null && rolesOf(S.crew[i]!).includes(s.post)) [next[i], next[s.member]] = [next[s.member]!, next[i]!];
      S.crew = next;
      writeCrew(g.ship.crewSeed, S.crew);
      show("office");
      return;
    }
    if (btn?.dataset.removerole !== undefined) {
      // An added role goes; whoever filled it loses it.
      const x = Number(btn.dataset.removerole), s = roster.slots.find((y) => y.extra === x)!;
      const crew = s.member !== null ? (S.crew = S.crew.map((m, j) => (j === s.member ? takeRole(m, s.post) : m))) : undefined;
      writeGame({ ...S.game!, ship: { ...S.game!.ship, extraRoles: extraRoles.filter((_, j) => j !== x) } }, crew);
      show("office");
      return;
    }
    // Who mans which mount is on Sensors' Local tab, under the range plot (weaponsStatusHtml): the user's, 10 December 2026.
    if (btn?.id === "gunnersbtn") {
      V.gunSheet = "plot";
      show("gunnery");
      return;
    }
    if (btn?.id === "addrolebtn") {
      const id = b.querySelector<HTMLSelectElement>("#addrole")!.value;
      writeGame({ ...S.game!, ship: { ...S.game!.ship, extraRoles: [...extraRoles, id] } });
      show("office");
      return;
    }
    if (btn?.dataset.letgo) {
      // Let go at the port: they take their pooled funds and look for a berth here.
      const i = Number(btn.dataset.letgo), m = S.crew[i]!;
      if (!m.dead && !canLeave(g, m)) { showMessage(cantGo(g, m)); return; }
      // They stay at the port looking for a berth, and can be hired back here for a while (formerHere); the dead are
      // given into the port's care.
      S.crew = S.crew.filter((_, j) => j !== i);
      if (m.dead) { S.game = { ...g, ship: { ...g.ship, log: [`${logDate(g)} ${m.name} (${rolesText(m)}), dead since ${m.dead}, given into the care of ${hereOf(S.universe!, g).name}'s port.`, ...(g.ship.log ?? [])].slice(0, LOG_CAP) } }; writeGame(S.game, S.crew); }
      else writeGame(withFormer(S.game!, m), S.crew);
      poolFunds(S);
      show("office");
      return;
    }
    if (btn?.id === "assess-skills") { assessSkills(); return; }
    if (btn?.id === "ageing") { ageingDone = null; showAgeing(); return; }
    if (el.closest("select")) return;
    const row = el.closest("tr[data-i]") as HTMLElement | null;
    if (row) showMember(S.crew[Number(row.dataset.i)]!, row.dataset.post);
  });
  b.querySelector<HTMLButtonElement>("#paymortgage")?.addEventListener("click", () => { const next = payMortgage(S.game!); if (next) writeGame(next); });
  b.querySelector<HTMLButtonElement>("#payoff")?.addEventListener("click", () => {
    const amount = payoffAmount(S.game!);
    if (!confirm(`Pay off the mortgage now?\n\nCr${amount.toLocaleString()} settles the loan: what is left of the sum lent, without the interest still to come. No more payments.`)) return;
    const next = payOffMortgage(S.game!);
    if (next) writeGame(next);
  });
  b.querySelector<HTMLButtonElement>("#refinance")?.addEventListener("click", () => {
    const t = refinanceTerms(S.game!);
    if (confirm(`Refinance the mortgage?\n\nA charge of Cr${t.charge.toLocaleString()} and any late fees are added to the loan. Payments become Cr${t.payment.toLocaleString()}, ${t.paymentsLeft} of them.`)) writeGame(refinance(S.game!));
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
  /** Accounts: the money at a glance, what is due now and what falls due next. */
  const accountsSide = () => {
    const mg = mortgageState(g), ms = maintState(g), upkeep = upkeepCost(g);
    const due = (amount: number, now: boolean, when: string) => (now ? `<span class="loss">Cr${amount.toLocaleString()} due now</span>` : `Cr${amount.toLocaleString()} on ${when}`);
    side.innerHTML = `<h2>Admin</h2>
      <h3>Money</h3>
      <dl><dt>In the account</dt><dd>Cr${g.ship.credits.toLocaleString()}</dd>
        <dt>Salaries</dt><dd>${ps.months ? `<span class="loss">${owedText(ps)} due now</span>` : due(pay, false, ps.due)}</dd>
        <dt>Maintenance</dt><dd>${due(ms.months ? ms.owed : upkeep, ms.months > 0, ms.due)}</dd>
        <dt>Mortgage</dt><dd>${mg.paidOff ? "paid off" : due(mg.months ? mg.owed : mg.payment, mg.months > 0, mg.due)}</dd>
        <dt>Every four weeks</dt><dd>Cr${(pay + upkeep + (mg.paidOff ? 0 : mg.payment)).toLocaleString()}</dd></dl>
      <p class="note">Salaries, maintenance and life support, and the mortgage: what the ship must earn every four weeks before any profit.</p>`;
    side.append(...hullNodes());
  };
  const logSide = () => {
    const all = (g.ship.log ?? []).length + (g.ship.logArchived ?? 0);
    side.innerHTML = `<h2>Admin</h2><p class="note">The ship's log, newest first: ${all.toLocaleString()} ${all === 1 ? "entry" : "entries"}, ${(g.ship.logArchived ?? 0).toLocaleString()} of them archived.</p>`;
  };
  /** Help: its contents, each a link to its section. */
  const helpSide = () => {
    side.innerHTML = `<h2>Admin</h2>${helpContents()}`;
    for (const a of side.querySelectorAll<HTMLAnchorElement>("a[data-help]")) a.addEventListener("click", (e) => {
      e.preventDefault();
      b.querySelector(`#help-${a.dataset.help}`)?.scrollIntoView({ block: "start" });
    });
  };
  const sideForTab = () => (V.officeTab === "accounts" ? accountsSide() : V.officeTab === "log" ? logSide() : V.officeTab === "help" ? helpSide() : S.crew[0] ? showMember(S.crew[0]) : undefined);
  wireLedger(b, g);
  if (lawHere) wireLaw(b, S.universe!, lawHere);
  content.append(b, side);
  // Drawn again after the ageing was seen to: its results stay in the side panel.
  if (ageingDone && V.officeTab === "crew") showAgeing();
  else { ageingDone = null; sideForTab(); }
  // Where the Help page is read to, remembered as it scrolls, and gone back to when Admin is opened on it again.
  b.addEventListener("scroll", () => { if (V.officeTab === "help") helpScroll = b.scrollTop; });
  if (V.officeTab === "help") b.scrollTop = helpScroll;
  return () => faces.disconnect();
}

/** A crew member away as a prize crew (marque.ts), for the crew list. */
const awayText = (m: CrewMember) => (m.away ? ` <span class="soon" title="Away: aboard the prize ${esc(m.away)}">&#x26F5; away</span><span class="m">aboard the prize ${esc(m.away)}: off the bridge and out of fights until she is delivered</span>` : "")
  + (m.refusing ? `<span class="m loss">wants to leave (since ${esc(m.refusing)}) but can't be paid out: refusing duty, on full pay</span>` : "");

/** A wounded member's state, for the crew list: what's left of STR, DEX and END. */
const woundText = (m: CrewMember) => {
  if (m.dead) return `<span class="m loss">dead since ${esc(m.dead)}: replace them, or remove them at a starport</span>`;
  if (!m.wounds) return "";
  const c = currentPhys(m), p = physOf(m);
  return `<span class="m loss">${unconscious(m) ? "unconscious, " : "wounded, "}STR ${c.STR}/${p.STR} DEX ${c.DEX}/${p.DEX} END ${c.END}/${p.END}</span>`;
};
