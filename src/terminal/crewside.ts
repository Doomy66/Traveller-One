/**
 * Admin's side panel for the crew: one's record, their ageing, and every skill aboard.
 */
import { contractPay } from "../shared/payroll";
import { cr, signed, esc, errText, possessive, plural, cap } from "../shared/text";
import { appFiles } from "../shared/appfiles";
import type { GameState } from "../shared/game";
import { termsDue, ageNow, defaultPlan, ageingRolls, ownAnagathics, ANAGATHICS_CR, termEnds, termsOf, aimOptions, TERM_DAYS, termPension, SKILL_CHOICES, skillLevel, CAREER_CHOICES, tablesFor, LOSE_ORDERS, DOSES_A_TERM, DOSE_CR, aimedPlan, type TermPlan, type AnagathicsPay } from "../shared/ageing";
import { bestStat, shareCount, shipEquity, statScore, postStat, standardRoles, rolesText, skillChips, skillStatOf, aboardText, type CrewMember, type SkillChip } from "../shared/crew";
import { S } from "./session";
import { memberKey, sharesLeft, SHARE_CR, holdingOf, ownCash, worth } from "../shared/funds";
import { readSettings } from "../shared/settings";
import { headOf, runningIn } from "../shared/jacks";
import { augmentedSkill, bookStats, canAct, lends, outCold, ownExpert, type Stat } from "../shared/skills";
import { show, showMessage } from "./shell";
import { portraitOf } from "./portrait";
import { saveCharacter, editInCharGen } from "./chargen";
import { dayOf, addDays } from "../shared/calendar";
import { processAgeing } from "../shared/tick";
import { ANAGATHICS_PREF } from "../shared/keys";

/** Each crew member's choices for their terms aboard (Admin, Ageing), by name: none, ageing.ts defaultPlan. */
const ageingPlans = new Map<string, TermPlan>();

/** What the last ageing did, to show under it until the station is left. */
let ageingDone: { name: string; lines: string[]; died: boolean }[] | null = null;

/** Whether the last ageing's results are still to be shown (the station was drawn again by it). */
export const ageingShown = (): boolean => ageingDone !== null;

/** Done with them: another tab, or the station left. */
export function dropAgeing(): void { ageingDone = null; }

const readAnagathics = (): AnagathicsPay => { try { const v = localStorage.getItem(ANAGATHICS_PREF); return v === "own" || v === "ship" ? v : "none"; } catch { return "none"; } };

/** "2 ship shares, Cr10,000, Cr4,000 a year pension, TAS member, Blade, ..." */
export function benefitText(m: CrewMember): string {
  const b = m.benefits;
  if (!b) return "none recorded";
  // Ship shares spent on a ship (pooled when it was paid off, sold or repossessed) are gone.
  const spent = S.game?.ship.spentShares?.[memberKey(m)] ?? 0;
  const left = S.game ? sharesLeft(S.game, m) : shareCount(m);
  const parts = [
    spent ? (left ? `${plural(left, "ship share")} left` : "") : b.shipShares ? `${plural(b.shipShares, "ship share")}` : "",
    spent ? `${plural(spent, "ship share")} spent on a ship` : "",
    // A stake in the paid-off ship (funds.ts): paid out from the account on leaving.
    S.game?.ship.paidShares?.[memberKey(m)] ? `a stake of ${plural(S.game.ship.paidShares[memberKey(m)], "share")} in this ship: ${cr(S.game.ship.paidShares[memberKey(m)]! * SHARE_CR)} from the account on leaving` : "",
    b.cash ? `${cr(b.cash)}` : "",
    b.pension ? `pension ${cr(b.pension)} a year` : "",
    b.tas ? "TAS member" : "",
    ...shipEquity(m).map((e) => e.shares && !spent ? `${e.text}: ${plural(e.shares, "ship share")}` : e.text), ...b.possessions,
  ].filter(Boolean);
  return parts.join(", ") || "none";
}

/** The whole Char-Gen record, folded away until wanted. */
export function fullRecord(m: CrewMember): string {
  if (!m.sheet) return "";
  return `<details class="record"><summary>Full record</summary>
    <pre>${esc(m.sheet)}</pre>
    ${m.history?.length ? `<h4>History</h4><ol class="history">${m.history.map((h) => `<li><span class="m">${h.age}</span> ${esc(h.text)}</li>`).join("")}</ol>` : ""}
  </details>`;
}

/** "paid in Cr10,000, now worth Cr11,200; 2 ship shares" */
function holdingText(g: GameState, m: CrewMember): string {
  const h = holdingOf(g, m);
  if (!h) return "";
  return [h.units ? `paid in ${cr(h.paidIn)}, now worth ${cr(worth(g, h))}` : "",
    h.shares ? `${plural(h.shares, "ship share")}` : ""].filter(Boolean).join("; ");
}

/** What hovering a skill shows: the characteristic paired with it, its score (and what `boost` adds to it, battle dress say, already in `m.dm`) and DM, and the two together. `stats`, where only some will do. */
export function skillTip(m: CrewMember, c: SkillChip, postId: string, boost?: Partial<Record<string, number>>, stats?: readonly Stat[]): string {
  const own = stats && bestStat(m, stats), ss = own ? { stat: own } : skillStatOf(m, c.name, c.spec, c.post, postId), st = ss?.stat;
  if (!st) return /^Jack/.test(c.name) ? "Never rolled on its own: it softens the penalty for untrained checks" : "No usual characteristic: the check decides";
  const imp = c.level >= 0 && augmentedSkill(m as CrewMember) === c.name ? 1 : 0, ex = ownExpert(m, c.name, c.spec, st), score = statScore(m, st), d = m.dm[st] ?? 0, sum = c.level + d + imp + (ex ? 1 : 0);
  return `${st}${score !== null ? ` ${score}` : ""}${boost?.[st] ? ` +${boost[st]}` : ""}, DM ${signed(d)}: ${c.text.replace(/ -?\d+$/, "")}${imp ? ", Skill Augmentation +1" : ""}${ex ? `, Expert/${ex} +1` : ""} ${signed(sum)} in all${ss && "fallback" in ss ? " (the role's characteristic: the book gives the skill none)" : ""}`;
}
/** The skills the programs in their jack lend them (jacks.ts), as chips after their own. */
export const lentHtml = (m: CrewMember): string => Object.entries(runningIn(m)).filter(([k]) => lends(m, k))
  .map(([k, l]) => `<span class="chip" title="Not theirs: an Expert program running in their ${esc(headOf(m).jack!.name)}">${esc(k)} ${l - 1} <span class="dm">Expert/${l}</span></span>`).join("");
/** Skills as chips, the post's own first and marked, with the characteristic DM that goes with them. */
export function skillsHtml(m: CrewMember, postId: string): string {
  const stat = postStat(m, postId);
  return `<p class="chips">${skillChips(m, postId).map((c) =>
    `<span class="chip${c.post ? " post" : ""}" title="${esc(skillTip(m, c, postId))}">${esc(c.text)}${c.post && stat ? ` <span class="dm">${stat}</span>` : ""}</span>`).join("")}${lentHtml(m)}</p>`;
}

/** A crew member's record; the skills highlighted are those of the role they were picked in (else their main one). */
export function showMember(side: HTMLElement, m: CrewMember, role = m.post): void {
  ageingDone = null;
  // The dead (crew.ts dead): greyed, a skull, their UPP all zeros; Replace and Assign are on the crew list.
  side.innerHTML = `<h2>Admin</h2>
    ${m.dead ? `<p class="loss"><span class="skull">&#x2620;</span> Dead since ${esc(m.dead)}. Replace them from the crew list, or remove them at a starport.</p>` : ""}
    <div class="${m.dead ? "dead-card " : ""}who-head${readSettings().showAvatars ? "" : " no-pic"}">
      ${readSettings().showAvatars ? `<img class="portrait" alt="${esc(m.name)}">` : ""}
      <div>
        <p class="world"><b>${esc(m.name)}</b> <span class="uwp">${m.dead ? "000000" : m.upp}</span></p>
        <p class="where">${esc(rolesText(m))}<br>${esc(m.species)} · ${esc(m.gender)} · age ${ageNow(m, S.game!.date)}</p>
        <dl><dt>Salary</dt><dd>${cr(m.salary)} every four weeks</dd>
          ${m.joined && S.crew.includes(m) ? `<dt>Aboard</dt><dd>${aboardText(m.joined, S.game!.date)} <span class="m">since ${esc(m.joined)}</span></dd>` : ""}${m.contract && !m.dead && S.crew.includes(m) && contractPay(S.game!, m) ? `<dt>Contract</dt><dd>to ${esc(m.contract)} <span class="m">${cr(contractPay(S.game!, m))} to let them go now</span></dd>` : ""}</dl>
      </div>
    </div>
    <h3>Skills${role ? ` <span class="m">for ${esc((() => { try { return standardRoles().find((r) => r.id === role)?.name ?? role; } catch { return role; } })())}</span>` : ""}</h3>${skillsHtml(m, role)}
    <h3>Careers</h3><p>${esc(m.careers)}</p>
    ${m.medals?.length ? `<h3>Medals</h3><ul class="medals">${m.medals.map((x) => `<li>${esc(cap(x.name))} <span class="m">pinned on ${esc(x.date)} by ${esc(x.from)}</span></li>`).join("")}</ul>` : ""}
    ${m.foot ? `<h3>Work on foot</h3><p>${plural(m.foot.jobs, "job")} that came off, worth ${plural(m.foot.points, "point")} to our name while they are aboard</p>` : ""}
    <h3>Mustering-out benefits</h3><p>${esc(benefitText(m))}</p>
    ${holdingText(S.game!, m) ? `<p class="m">Pooled into the ship: ${holdingText(S.game!, m)}.</p>` : ""}
    ${fullRecord(m)}
    ${S.crew.includes(m) ? `<div class="acts">${appFiles()?.editInCharGen && !m.dead ? `<button type="button" class="small" id="edit-chargen" title="Opens them in Char-Gen, in a window of the game's. Save them there and their record here is updated">Edit in Char-Gen…</button> ` : ""}<button type="button" class="small" id="save-chargen" title="A .traveller file Traveller-Char-Gen opens: their record as it stands in this game">Save as a Char-Gen character…</button></div>` : ""}`;
  const img = side.querySelector<HTMLImageElement>("img.portrait");
  if (img) void portraitOf(m).then((url) => { img.src = url; }).catch(() => img.remove());
  side.querySelector<HTMLButtonElement>("#save-chargen")?.addEventListener("click", () => void saveCharacter(m));
  side.querySelector<HTMLButtonElement>("#edit-chargen")?.addEventListener("click", () => void editInCharGen(m));
}

/**
 * Ageing (ageing.ts, the user's design of 12 December 2026): each crew member with a term aboard ended, their
 * choices for it, the anagathics, and one button that sees to them all. `fresh`: the last one's results put away first.
 */
export function showAgeing(side: HTMLElement, fresh = false): void {
  if (fresh) ageingDone = null;
  const g = S.game!, today = g.date, pay = readAnagathics(), credits = g.ship.credits;
  const due = S.crew.filter((m) => termsDue(m, today) > 0);
  const planOf = (m: CrewMember) => ageingPlans.get(m.name) ?? defaultPlan(m);
  const rolls = (m: CrewMember) => ageingRolls(m, termsDue(m, today));
  // Paid from their own cash, a term at a time while it lasts, each term's pension in first (pick 7a: those who can't
  // afford it go without).
  const ownTerms = (m: CrewMember) => ownAnagathics(m, termsDue(m, today), ownCash(g, m));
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
      : ownTerms(m) >= r ? `Anagathics: ${cr(r * ANAGATHICS_CR)} of their own ${cr(ownCash(g, m) + n * termPension(m))}, no ageing roll.`
      : `<span class="bad">Can't afford anagathics${ownTerms(m) ? ` for every term` : ""}: ${cr(ownCash(g, m))} of their own${termPension(m) ? ` and ${cr(termPension(m))} of pension a term` : ""}, ${cr(ANAGATHICS_CR)} a term.</span>`;
    const pension = termPension(m) ? `Pension: ${cr(n * termPension(m))} into their own cash (${cr(termPension(m) / 4)} a year${n > 1 ? `, ${n} terms` : ""}).` : "";
    const opt = (v: string, label: string, sel: boolean) => `<option value="${esc(v)}"${sel ? " selected" : ""}>${esc(label)}</option>`;
    return `<div class="age-card">
      <p><b>${esc(m.name)}</b> <span class="m">${esc(m.postName || "no post")} · age ${ageNow(m, today)} · ${plural(terms, "term")}</span></p>
      <p class="m">${n === 1 ? "A term" : `${n} terms`} aboard ended${n > 1 ? `, the last` : ""} on ${ended}. ${r ? `${r === n ? (n === 1 ? "It ends" : "Each ends") : `${r} of them end`} with an ageing roll, 2D DM−${terms + 1 + n - r}${r > 1 ? " and worse" : ""}.` : "No ageing roll yet: under four terms."}</p>
      <label class="row">Aim for <select data-ageaim="${k}">${opt("", "Nothing: I'll choose the service and table", !p.aim)}${SKILL_CHOICES.map((s) => { const l = skillLevel(m, s); return opt(s, `${s}${l >= 0 ? ` (now ${l})` : ""}`, s === p.aim); }).join("")}</select></label>
      ${p.aim ? (() => { const a = aims.find((x) => x.career === p.career && x.table === p.table) ?? aims[0]; return a ? `<p class="m">${a.rows === 1 ? "One" : a.rows} of the six rows of ${possessive(esc(a.label))} ${esc(a.table)} give${a.rows === 1 ? "s" : ""} ${esc(p.aim)}; advancement (${a.advancement}, ${Math.round(a.pass * 100)}%) gives another roll.${skillLevel(m, p.aim) >= 4 ? ` <span class="bad">${esc(p.aim)} is at 4 already: no more.</span>` : ""}</p>` : ""; })() : ""}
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
  const set = (k: number, change: Partial<TermPlan>) => { const m = due[k]!; ageingPlans.set(m.name, { ...planOf(m), ...change }); showAgeing(side); };
  side.querySelector<HTMLSelectElement>("#age-pay")?.addEventListener("change", (e) => {
    try { localStorage.setItem(ANAGATHICS_PREF, (e.target as HTMLSelectElement).value); } catch { /* no storage */ }
    showAgeing(side);
  });
  // A skill aimed for picks the service and table (ageing.ts aimOptions); either can then be changed among those
  // that give it, the aim kept. With no aim, any.
  for (const s of side.querySelectorAll<HTMLSelectElement>("select[data-ageaim]")) s.addEventListener("change", () => { const m = due[Number(s.dataset.ageaim)]!; ageingPlans.set(m.name, aimedPlan(m, planOf(m), s.value)); showAgeing(side); });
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
    for (const b of side.querySelectorAll<HTMLButtonElement>("button")) b.disabled = true;
    btn.disabled = true;
    try { ageingDone = await processAgeing(S, who.map((m) => ({ m, plan: planOf(m) })), pay); }
    catch (err) { showAgeing(side); showMessage(`Could not see to the ageing: ${errText(err)}`, true); return; }
    show("admin");
  };
  side.querySelector<HTMLButtonElement>("#age-go")?.addEventListener("click", (e) => void go(e.currentTarget as HTMLButtonElement, due));
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-agego]")) b.addEventListener("click", () => void go(b, [due[Number(b.dataset.agego)]!]));
}

/**
 * Every skill aboard (the user's, 2026-12-03), each speciality on its own: who has it, best first by level plus the DM
 * of their best of the characteristics the book's examples use with the skill (skillStatOf, as the record's tooltips
 * have it). The dead are left off, and those who can't do a job now (skills.ts canAct) come after those who can, so
 * the best named is whoever a check would use. A name opens that crew member's record.
 */
/** The skills opened in Skills aboard: each folded to its best to start with (the user's, 21 December 2026). */
const skillsOpen = new Set<string>();

export function assessSkills(side: HTMLElement): void {
  ageingDone = null;
  const bySkill = new Map<string, { stats: readonly string[]; who: { i: number; level: number; dm: number; stat: string }[] }>();
  S.crew.forEach((m, i) => {
    if (m.dead) return;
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
    const able = (w: { i: number }) => Number(canAct(S.crew[w.i]!));
    who.sort((a, b) => able(b) - able(a) || b.level + b.dm - (a.level + a.dm) || b.level - a.level || S.crew[a.i]!.name.localeCompare(S.crew[b.i]!.name));
    const best = able(who[0]!) ? who[0]! : null, open = skillsOpen.has(name);
    return `<tbody data-skill="${esc(name)}"${open ? "" : ` class="shut"`}><tr class="skill-head" aria-expanded="${open}" title="Show or hide who has it"><th colspan="3"><span class="caret"></span>${esc(name)} <span class="mi">${stat ?? (/^Jack/.test(name) ? "softens untrained checks" : "no usual characteristic")} · ${best ? `best ${esc(S.crew[best.i]!.name)}` : "nobody fit to use it now"}${who.length > 1 ? `, ${who.length} have it` : ""}</span></th><th class="num">${stat && best ? signed(best.level + best.dm) : ""}</th></tr>
      ${who.map((w) => { const m = S.crew[w.i]!; return `<tr data-assess="${w.i}"><td>${esc(m.name)}${m.away ? ` <span class="mi">away</span>` : ""}${m.refusing ? ` <span class="mi">refusing duty</span>` : ""}${outCold(m) ? ` <span class="mi">unconscious</span>` : ""}</td><td class="num">${w.level}</td><td class="num">${stat ? `${signed(w.dm)}${stats.length > 1 || w.stat.endsWith("implant") ? ` <span class="mi">${w.stat}</span>` : ""}` : ""}</td><td class="num"><b>${signed(w.level + w.dm)}</b></td></tr>`; }).join("")}</tbody>`;
  }).join("");
  side.innerHTML = `<h2>Admin</h2><h3 class="top">Skills aboard</h3>
    <p class="note">Each skill the crew have, and who has it, best first (anyone who can't work now comes last): their level plus their best DM of the characteristics the book's own example checks use with the skill. A check uses those and any its task calls for, whichever is best. Click a skill to see everyone who has it, and a name for their record.</p>
    ${skills.length ? `<table class="trade assess"><thead><tr><th>Crew member</th><th class="num">Level</th><th class="num">DM</th><th class="num">In all</th></tr></thead>${rows}</table>` : `<p class="note">Nobody aboard has a skill.</p>`}`;
  for (const tr of side.querySelectorAll<HTMLElement>("tr[data-assess]")) tr.addEventListener("click", () => showMember(side, S.crew[Number(tr.dataset.assess)]!));
  for (const head of side.querySelectorAll<HTMLElement>("tr.skill-head")) head.addEventListener("click", () => {
    const body = head.closest("tbody")!, k = body.dataset.skill!, open = !skillsOpen.delete(k);
    if (open) skillsOpen.add(k);
    body.classList.toggle("shut", !open);
    head.setAttribute("aria-expanded", String(open));
  });
}
