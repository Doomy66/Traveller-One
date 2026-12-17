/**
 * Hiring: the applicants at a port, asking round for someone, and those let go here.
 */
import { cr, signed, esc, errText, possessive } from "../shared/text";
import { peoplesAt } from "../shared/peoples";
import type { GameState } from "../shared/game";
import { levelFor, postStat, rolesText, HAND_SKILLS, takeRole, forPost, writePool, fromSaved, updatedFrom, rollLeaning, leanFor, hireDM, poolKey, weekOf, beltersAt, readPool, rollApplicants, applicantCount, BELTER, type CrewMember, changedText } from "../shared/crew";
import { S } from "./session";
import { memberKey, holdingOf, worth, canLeave, rekeyMember } from "../shared/funds";
import { hereOf } from "../shared/whereabouts";
import { cantGo } from "../shared/crewlife";
import { rolesOf } from "../shared/looks";
import { moraleDM } from "../shared/payroll";
import { show, showMessage, written } from "./shell";
import { dayOf } from "../shared/calendar";
import { poolFunds } from "../shared/tick";
import { handSearchers, handsHere, askingRound, withoutFound, lookForHand, type HandAsk } from "../shared/hands";
import { sineSeed } from "../shared/seeded";
import { logged } from "../shared/shiplog";
import { writeGame } from "../shared/store";
import { berthsOf } from "../shared/trade/passengers";
import { benefitText, fullRecord, skillsHtml, showMember } from "./crewside";

/** Who goes asking round for someone to hire (Admin), each with the skill they ask for: empty, the crew's best. */
const handPicked = new Map<string, string>();

/** How long crew let go stay at the port looking for a berth, to be hired back (house rule): four weeks. */
const FORMER_DAYS = 28;

/** Whether the hiring screen's Ask round block is open: folded to start with (the user's, 11 December 2026). */
let askRoundOpen = false;

/** Crew let go at this port in the last FORMER_DAYS, still looking for a berth here (ShipState.formerCrew). */
const formerHere = () => (S.game!.ship.formerCrew ?? []).filter((f) => f.at === S.game!.at && dayOf(S.game!.date) - dayOf(f.date) <= FORMER_DAYS);

/** Someone let go, or replaced: they stay at the port, and the stale entries go. */
export function withFormer(g1: GameState, m: CrewMember): GameState {
  const kept = (g1.ship.formerCrew ?? []).filter((f) => dayOf(g1.date) - dayOf(f.date) <= FORMER_DAYS);
  return { ...g1, ship: { ...g1.ship, formerCrew: [...kept, { at: g1.at, date: g1.date, m }] } };
}

const withoutFormer = (g1: GameState, f: NonNullable<GameState["ship"]["formerCrew"]>[number]): GameState =>
  ({ ...g1, ship: { ...g1.ship, formerCrew: (g1.ship.formerCrew ?? []).filter((x) => x.m.name !== f.m.name || x.date !== f.date || x.at !== f.at) } });

/** This week's applicants at this port for a post: as rolled (seeded by port, week and post), or as hiring has left them. */
async function applicantsFor(g: GameState, post: string) {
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
  const hdm = hireDM(w.profile.population, w.profile.starport), peoples = peoplesAt(S.universe!, w);
  const list = readPool(key) ?? await rollApplicants(post, seed, peoples, applicantCount(w.profile.population, w.profile.starport), hdm);
  const belters = beltN ? readPool(beltKey) ?? await rollLeaning(post, BELTER, seed ^ 0x5bd1e995, peoples, beltN, hdm) : [];
  return { key, list, beltKey, belters };
}

/** Applicants for a post at this port this week, from Char-Gen: hire one in place of a crew member (i), or into a vacant post. */
export async function showApplicants(side: HTMLElement, g: GameState, post: string, postName: string, i: number | null): Promise<void> {
  const m = i === null ? null : S.crew[i]!;
  side.innerHTML = `<h2>Admin</h2><p class="note">Looking for a ${esc(postName.toLowerCase())} at the port…</p>`;
  const { key, list, beltKey, belters } = await applicantsFor(g, post);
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
      : `<p class="note">Tick who goes and pick the skill each asks for. Each asks round ${esc(here.name)} on their own, all at once: Admin (EDU) or Streetwise (INT or SOC), 8+, 1D days${pop ? `, ${esc(pop.label)} ${signed(pop.dm)}` : ""}. Each success finds one, Effect 4+ two. The search ends when the last of them is back; whoever is found can take any post here for four weeks.</p>
    <table class="ask-table"><thead><tr><th></th><th>Who</th><th>Asks with</th><th class="num">DM</th><th class="num">Chance</th><th>Asks for</th></tr></thead><tbody>
    ${searchers.map((s, k) => `<tr><td><input type="checkbox" id="askwho${k}" data-handwho="${esc(s.m.name)}" ${picks.has(s.m.name) ? "checked" : ""}></td>
      <td><label for="askwho${k}">${esc(s.m.name)}</label></td><td class="m">${esc(s.hand.skill)}</td><td class="num m">${signed(s.dm)}</td><td class="num m">${Math.round(s.chance * 100)}%</td>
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
    // One more aboard needs a bed, as a passenger does (playtest, 16 December 2026: 44 staterooms' worth in 40).
    if (i === null || keeps) {
      const b = berthsOf(S.game!, [...S.crew, who]);
      if (b.crewRooms + b.passengerRooms > b.staterooms) { showMessage(`No berth for ${who.name}: the crew and passengers have all ${b.staterooms} staterooms.`); return; }
    }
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
    next = { ...next, ship: { ...next.ship, log: logged(next, `${who.name} ${back ? "came back aboard" : "joined the crew"} as ${postName.toLowerCase()}, at ${cr(who.salary)} every four weeks.`) } };
    writeGame(next, S.crew);
    poolFunds(S);
    show("admin");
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
        const line = `${possessive(now.name)} record was updated from a saved character${changedText(was, now)}. Their roles stay as they were.`;
        const moved = rekeyMember(S.game, memberKey(was), memberKey(now));
        S.game = { ...moved, ship: { ...moved.ship, log: logged(moved, line) } };
        writeGame(S.game, S.crew);
      }
      poolFunds(S);
      show("admin");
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
        asks.push({ who, skill, pool: await rollLeaning(post, leanFor(name!, spec), seed, peoplesAt(S.universe!, here), 2, hireDM(here.profile.population, here.profile.starport)) });
      }
      if (written(lookForHand(S.game!, here, S.crew, asks))) return;
    } catch (err) { showMessage(errText(err)); }
    btn.disabled = false; btn.textContent = "Ask round · 1D days";
  });
  for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-belter]")) {
    btn.addEventListener("click", () => hire(belters[Number(btn.dataset.belter)]!));
  }
  for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-rehire]")) {
    btn.addEventListener("click", () => hire(former[Number(btn.dataset.rehire)]!.m));
  }
  side.querySelector<HTMLButtonElement>("#keep")?.addEventListener("click", () => (m ? showMember(side, m) : show("admin")));
}
