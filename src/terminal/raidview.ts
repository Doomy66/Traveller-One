/**
 * A raid on a corsair base, or on a place a job is about (the user's, 25 December 2026): who goes, then the ground
 * (groundview.ts) at Sensors until it is settled. Begun from Piloting, down on the base's field (courses.ts) or where the
 * job has the ship go (pilotevents.ts).
 */
import { goOpenly } from "../shared/ground/quiet";
import { andList, cr, cap, errText, esc, signed } from "../shared/text";
import type { GameState } from "../shared/game";
import { writeGame } from "../shared/store";
import type { CrewMember } from "../shared/crew";
import { armourOf, type Kit } from "../shared/ground/kit";
import { fighterOf, fightingWorth } from "../shared/ground/people";
import { PARTY, wouldSend } from "../shared/ground/strength";
import { FOES } from "../shared/ground/practice";
import { beginRaid, begun, cameToNothing, lootSeen, prospect, raidable, raiders, raidNow, raidOver, raidUnderWay, type Prospect } from "../shared/ground/raid";
import { baseDanger } from "../shared/basedefence";
import { baseShipsText } from "../shared/combat/game";
import { bringing, spoiled, siteCameToNothing, beginSite, leftUp, otherSeen, siteGround, siteResult, wardAway, siteOver, siteProspect, siteStop, siteUnderWay, type SiteProspect } from "../shared/ground/siteraid";
import { scanOffer, siteBand } from "../shared/ground/shipscan";
import type { RangeBand } from "../shared/distance";
import { GRADES, howMany, isMany, sitesHere, withSite, type Charted, type Site, type SiteJob } from "../shared/sitejobs";
import { ruinNow } from "../shared/ground/dwellers";
import { isAnimal, isRobot } from "../shared/ground/breeds";
import { type Fight, placeDMs, skillDMs, type Ground } from "../shared/ground/fight";
import type { Built } from "../shared/ground/layout";
import type { Body } from "../shared/bodies";
import { netTriangle } from "../shared/icosanet";
import { landingTarget } from "../shared/landing";
import { powerName } from "../shared/polity";
import { rng } from "../shared/seeded";
import type { StarSystem } from "@planethex/gen/system";
import { placeHtml, probeSpot, type ChartedSpot } from "./planetview";
import { peoplesAt } from "../shared/peoples";
import { totalDM } from "../shared/skills";
import { hereOf, systemNow } from "../shared/whereabouts";
import { page } from "./boardview";
import { cameThrough } from "./fightview";
import { goersHtml, groundHelp } from "./groundsetup";
import { beginGround, dropGround, groundIs, groundSide, mountGround, type Real } from "./groundview";
import { actButton } from "./html";
import { S } from "./session";
import { current, show } from "./shell";

/** Whether we are choosing who goes: the base's seed, or the job's id; who, by name; and anything that went wrong. */
let choosing: { of: string; going: Set<string> | null; note: string } | null = null;

/** Choose who goes. */
export function planRaid(): void {
  const base = S.game && raidable(S.game);
  if (base) { choosing = { of: base.seed, going: null, note: "" }; show("sensors"); }
}

/** The same for a job's (sitejobs.ts). */
export function planSite(id: string): void { choosing = { of: id, going: null, note: "" }; show("sensors"); }

/** One of these places in orbit or at a port on a panel of Sensors, with the button to go in. */
export const placeAndGo = (q: Site, bodies: readonly Body[]): string => placeHtml(q, !siteStop(S.game!, S.crew, q, bodies)) + (q.site.got ? "" : goInButton(q, bodies));
/** Its button, wherever one of these places is shown, and what makes them work. */
export const goInButton = (q: Site, bodies: readonly Body[]): string => { const why = siteStop(S.game!, S.crew, q, bodies); return `<div class="acts"><button type="button" class="act" data-site-plan="${esc(q.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Choose who goes</button></div>`; };
export function wireGoIn(root: HTMLElement): void {
  for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-site-plan]")) b.addEventListener("click", () => planSite(b.dataset.sitePlan!));
}

/** Jobs whose landing is being looked for. */
const looking = new Set<string>();
/** Points tried before the best of them will do. */
const TRIES = 40;
/** Where the installations on the ground are, by their seeds, as they are found (chartedSpots). */
const spots = new Map<number, { x: number; y: number }>(), reading = new Set<number>();
/** Those on the ground of a body that have been placed on its map; `then` is called once any not yet placed has been. */
export function chartedSpots(all: readonly Charted[], system: StarSystem, then: () => void): ChartedSpot[] {
  for (const c of all) if (c.from === "ground" && !spots.has(c.seed) && !reading.has(c.seed)) {
    reading.add(c.seed);
    void levelGround(c.seed, c.body, system).then((at) => { reading.delete(c.seed); if (at) { spots.set(c.seed, at); then(); } });
  }
  return all.flatMap((c) => { const at = spots.get(c.seed); return at && c.from === "ground" ? [{ ...c, x: at.x, y: at.y }] : []; });
}

/** A place out in the wilds by its seed, always the same: dry land, as level as can be found, read as the Planet map's marks are. */
async function levelGround(seed: number, b: Body, system: StarSystem): Promise<{ x: number; y: number; target: 8 | 10 | 12 } | null> {
  const r = rng("site landing", seed);
  let best: { x: number; y: number; target: 8 | 10 | 12; rank: number } | null = null;
  for (let i = 0; i < TRIES && !(best && best.rank === 8); i++) {
    const [p0, p1, p2] = netTriangle(Math.floor(r() * 20)), a = Math.sqrt(r()), c = r(), at = (k: 0 | 1) => (1 - a) * p0[k] + a * (1 - c) * p1[k] + a * c * p2[k], x = at(0), y = at(1), t = await probeSpot(b, system, x, y);
    if (!t) continue;
    const target = landingTarget(t) as 8 | 10 | 12, rank = target + (t.water ? 20 : t.iced ? 10 : 0);
    if (!best || rank < best.rank) best = { x, y, target, rank };
  }
  return best;
}
/** Somewhere for the ship to set down near the place of a job, put in the job. Whether it found any. */
export async function findLanding(p: Site, b: Body, system: StarSystem): Promise<boolean> {
  if (looking.has(p.id)) return false;
  looking.add(p.id);
  try {
    const best = await levelGround(p.site.seed, b, system);
    if (best && S.game) { const { x, y, target } = best; writeGame(withSite(S.game, p.id, (s) => ({ ...s, x, y, target }))); return true; }
    return false;
  } finally { looking.delete(p.id); }
}

/** The raid, or the choice of who is in it, if there is one: false to show Sensors as usual. */
export function showRaid(): boolean {
  const g = S.game!;
  if (g.ship.raid) {
    const on = raidUnderWay(g), job = siteUnderWay(g);
    choosing = null;
    if (job) { siteDeck(job); return true; }
    // The ground isn't what it was when it was saved: called off, nobody hurt.
    if (!on) { dropGround(); setTimeout(() => { if (S.game?.ship.raid === g.ship.raid) settle(S.game!); }); return false; }
    deck(on);
    return true;
  }
  const job = choosing && sitesHere(g).find((p) => p.id === choosing!.of);
  if (job) {
    const { bodies } = systemNow(g, S.universe!), body = bodies.find((b) => b.key === job.site.body);
    if (!body || siteStop(g, S.crew, job, bodies)) { choosing = null; return false; }
    // Ruins of our own finding have in them what would be a match for us, until we have been in.
    const site = job.p ? job.site : ruinNow(g, S.crew, job.site, body.uwp ?? "");
    choose(sitePlan(siteProspect(g, { ...job, site }, body), bodies));
    return true;
  }
  const base = choosing && raidable(g);
  if (!base || base.seed !== choosing?.of) { choosing = null; return false; }
  const body = systemNow(g, S.universe!).bodies.find((b) => b.key === base.body);
  choose(basePlan(prospect(g, base, body?.uwp ?? "", S.crew)));
  return true;
}

/** The raid settled: what it came to in the game and on the crew's records, and told at Local. */
function settle(before: GameState): void {
  const raid = before.ship.raid, fought = !raid || !(raid.job ? siteCameToNothing(before) : cameToNothing(before, raid)), here = hereOf(S.universe!, before);
  const r = raid?.job ? siteOver(before, S.crew, S.universe!, here) : raidOver(before, S.crew, here);
  S.crew = r.crew;
  if (fought) cameThrough(raid?.job ? "Back from it" : "The raid is over", before, r.g);
  writeGame(r.g, r.crew);
}

const AIM = "Take their power plant, down on the lower level, and hold it: three rounds in a row that end with some of us in there and none of them in it who can still fight, and the base is ours. They will all come for it. Or beat them all.";
function deck({ raid, ground }: NonNullable<ReturnType<typeof raidUnderWay>>): void {
  onGround(ground, `The corsair base on ${raid.name}`, AIM, {
    home: "Back aboard our ship", laden: () => !!S.game && lootSeen(S.game, { ...raid, s: ground.s }), stands: () => "Their power plant is still in their hands.",
    off: { label: "Call them back", back: true, ask: "Call them back? They make for our ship's ramp. Anyone who can't walk is carried if somebody near can manage the weight; whoever isn't got out is lost." },
    after: (won) => (won ? "The base is ours. Load what we want from it, and be gone before their ships come." : "The base is still theirs, and its ships will be coming. Those who got back are aboard; the rest are lost."),
  });
}
/** The ground, real: kept in the game as it goes on, and settled when it is over. */
function onGround(ground: Ground, title: string, aim: string, o: Pick<Real, "home" | "slip" | "off" | "laden" | "stands" | "after">): void {
  const { seed, body, job } = S.game!.ship.raid!, id = `raid|${seed}|${body}|${job ?? ""}`;
  const now = () => hereOf(S.universe!, S.game!);
  if (!groundIs(id)) beginGround(ground, title, aim, false, () => {}, { ...o, id,
    keep: () => { if (S.game?.ship.raid) writeGame(raidNow(S.game, ground.s, now())); },
    done: () => { dropGround(); if (S.game?.ship.raid) settle(raidNow(S.game, ground.s, now())); },
  });
  const { sheet, strip, side } = page(title);
  sheet.classList.add("on-deck");
  groundSide(side, strip, () => {});
  mountGround(sheet);
}

/** What is to be done there, and what a place is called at the head of a page. */
const siteAim = (s: SiteJob, b: Built, job: boolean): string => {
  const where = b.goals[s.room]!.name, back = "and get back to the way in with";
  const They = `${s.what} is in ${where}`, out = b.ways.length > 1 ? " by another way than ours" : "";
  return s.does === "kill" ? `${They}, or was when we were told. Kill them, and get back to the way in. Whoever of ours gets to them once they are down makes sure of it. Once they know of us they make for the way out${out}, and two of theirs stay with them: if they get away, the job has failed.`
    : s.does === "sabotage" ? `Get somebody into ${where} with nobody of theirs there to stop them, and the charge is set. Then everybody back to the way in.`
    : s.does === "defend" ? (s.ward ? `${s.grade! >= 2 ? "They come in two waves. " : ""}Keep ${s.what} alive until the ${s.them} have had enough. They are no fighter: keep them out of sight, and ours between them and the doors. If they die, or are taken away from here, the job has failed.` : `${s.grade! >= 2 ? "They come in two waves. " : ""}Hold ${where} until the ${s.them} have had enough. If a round ends with some of them in it, and none of ours in it with them who can still fight, it is lost. Ours anywhere else don't count.`)
    : s.does === "take" ? `Take ${where} and hold it: three rounds in a row that end with some of us in there and none of them in it who can still fight, and the rest give up. They will all come for it. Or beat them all.${job ? " Whoever leads them is wanted alive: left to themselves, ours leave them till last, then try to stun them or take hold of them." : ""}`
    : s.does === "rescue" ? `${s.what} is in ${where}. Get to them, and bring them out by the way in. They are no fighter, and have nothing on them: keep them between ours. If they go down they must be carried, if they are taken again they must be got to again, and if they are killed the job has failed.`
    : `${cap(s.what!)} ${isMany(s.what!) ? "are" : "is"} in ${where}. Get there, ${back} ${isMany(s.what!) ? "them" : "it"}. If whoever has ${isMany(s.what!) ? "them" : "it"} falls, another of us must take ${isMany(s.what!) ? "them" : "it"} up.${job && s.does === "explore" ? ` Have a look into ${b.goals[1 - s.room]!.name} as well: a record of it is worth something.` : ""}`;
};
/** How the job stands in the middle of it. */
function siteStands(q: Site, b: Built, s: Fight): string {
  const { site } = q, where = b.goals[site.room]!.name, what = site.what ? cap(site.what) : "", are = isMany(site.what ?? "") ? "are" : "is", x = s.fetch, has = x?.by && s.fighters.find((f) => f.id === x.by), other = b.goals[1 - site.room]!, record = q.p?.mission.goals?.find((o) => o.id === "seen" && !o.done);
  const now = site.does === "kill" ? (s.mark?.done ? `${what} is dead: they have only to get back to the way in.` : `${what} is still alive.`)
    : site.does === "defend" ? `${site.ward ? `${what} is still alive` : `${cap(where)} is still ours`}.${s.waves?.length ? " There are more of them to come." : ""}`
    : site.does === "take" ? `${cap(where)} is still theirs.`
    : site.does === "sabotage" ? (x?.out ? "The charge is set: they have only to get back to the way in." : `The charge isn't set yet, in ${where}.`)
    : x?.lost ? `${what} is dead: they have only to get back to the way in.`
    : x?.who && has ? `${what} is with us${has.down ? ", and can't walk: they have to be carried" : ""}, and has to be got back to the way in.`
    : has ? `${has.name} has ${site.what}, and has only to get back to the way in.` : x?.at !== undefined ? `${what} ${are} lying where it was dropped.` : `${what} ${are} still in ${where}.`;
  return record && site.does === "explore" ? `${now}\n${otherSeen(q, b, s) ? `${cap(other.name)} has been looked into: ${cr(record.pay)} for the record of it.` : `Nobody has looked into ${other.name} yet, worth ${cr(record.pay)}. Left to themselves they won't, and there is no coming back for it.`}` : now;
}
function siteDeck({ q, b, ground }: NonNullable<ReturnType<typeof siteUnderWay>>): void {
  const s = q.site, ship = s.from !== "port", home = ship ? "Back aboard our ship" : "Back to the starport";
  const away = () => { const l = bringing(q, b, ground.s), bad = spoiled(q, ground.s); return `${l.length ? ` We bring away ${andList(l)}.` : ""}${bad && ` ${bad}`} Press ${home} to finish${q.p ? ": what is done is ticked off in Comms then" : ""}.`; };
  onGround(ground, cap(s.name), siteAim(s, b, !!q.p), {
    home, slip: s.does === "defend" ? "Leave them to it" : s.from === "port" ? "Slip away" : "Slip back aboard",
    stands: () => siteStands(q, b, ground.s),
    laden: () => otherSeen(q, b, ground.s),
    off: { label: "Call them back", back: true, ask: "Call them back? They make for the way in. Anyone who can't walk is carried if somebody near can manage the weight; whoever isn't got out is lost." },
    after: () => `${s.does === "defend" ? (ground.s.over === 0 ? "They have had enough. It is safe." : `${s.ward && !wardAway(ground.s) ? `${s.what} is dead` : "It is lost"}. ${leftUp(ground.s) ? `The ${s.them} have what they came for, and are gone. We bring our people away.` : "Those who got off are with us; the rest are lost."}`)
      : s.does === "kill" ? (siteResult(s, ground.s).got ? "It is done." : ground.s.mark!.lost ? `${s.what} has got away from us.` : `${s.what} is still alive. Those who got back are with us; the rest are lost.`)
      : s.does === "sabotage" ? (ground.s.fetch!.out ? "The charge is set, and goes off behind us." : ground.s.over === 0 ? "There is nobody left to stop us: the charge is set at leisure." : "No charge was set. Those who got back are with us; the rest are lost.")
      : s.does === "take" ? (ground.s.over === 0 ? "It is ours, and the rest give up." : "It is still theirs. Those who got back are with us; the rest are lost.")
      : s.does === "rescue" ? (siteResult(s, ground.s).got ? `${s.what} is safe with us.` : ground.s.fetch!.lost ? `${s.what} is dead. Those who got back are with us.` : `${s.what} is still in there. Those who got back are with us; the rest are lost.`)
      : ground.s.fetch?.out ? "We have what we came for, and are away." : ground.s.over === 0 ? "There is nobody left to stop us: we have what we came for." : "It is still in there. Those who got back are with us; the rest are lost."}${away()}`,
  });
}

/** One raid or another, as the page to choose who goes shows it. */
interface Going { title: string; /** How far off the ship is, for her sensors. */ band: RangeBand; outdoors: boolean; /** Whether some of it is under the ground, out of their reach. */ deep: boolean; /** Fought in the corridors of a station or a ship. */ aboard: boolean; ready: boolean; air: string; airless: boolean; gravity: number; lead: string; aim: string; them: string; loss: string; go: (names: readonly string[]) => Promise<GameState | string>; still: () => boolean; /** We are there first, and wait for them. */ waits: boolean }
/** How good they are, by skill. */
const TRAINED = ["untrained", "few of them trained", "mostly trained", "veterans", "the best there are"];
/** Which ships the base has, and when they come (basedefence.ts). */
const theirShips = (p: Prospect): string => (S.game!.ship.baseRoused?.met ? "Their ships have been out for us already." : `Their ships: ${baseShipsText(S.game!, S.crew, baseDanger(S.game!, p.base.at))}. They come 1D hours after the alarm, and don't catch us if we are on our way to somewhere else by then; Piloting shows how long we have. If we have killed any of theirs, and they know it was us, they come to kill us, not to rob us, and there is no giving in.`);
const basePlan = (p: Prospect): Going => ({ ...p, band: "Adjacent", outdoors: true, deep: true, aboard: false, title: `Raid the corsair base on ${p.base.name}`, aim: AIM, waits: false,
  lead: p.ready ? "They know us for an enemy, and they are ready: there is no slipping off the ship." : "They take us for a customer. We can slip off the ship and be on them before they know it: most of them will be unarmed, or asleep.",
  them: `It looks ${GRADES[p.grade]!.text}. ${cap(howMany(p.n))} corsairs, ${TRAINED[p.skill + 1]}, with ${FOES[p.foe].text}. ${theirShips(p)}`,
  loss: "Whoever doesn't get back is lost, unless we take the base. The corsairs won't forget it, unless none of them ever sees us.",
  go: (names) => beginRaid(S.game!, S.crew, p, names, peoplesAt(S.universe!, hereOf(S.universe!, S.game!))), still: () => !!S.game && !!raidable(S.game) });
/** What is known of whoever is in ruins of our own finding, from outside. Robots and nobody look the same from there. */
function ruinsThem(q: SiteProspect): string {
  const s = q.q.site, who = isAnimal(s) ? "animals" : isRobot(s) ? "robots" : s.n ? "looters" : "nobody", some = q.n === 1 ? "one" : howMany(q.n);
  return who === "animals" ? `Animals have their lair in it: ${s.them}, by the tracks, ${some} of them. Hurt one badly enough and it runs. ${q.n === 1 ? "It stays" : "Some of them stay"} by whatever is in there, and won't come out for a noise.`
    : who === "looters" ? `Somebody is there before us: ${s.them}, ${some} of them.` : s.roused && who === "robots" ? `Old robots are still on guard in there: ${s.them}, ${some} of them. They don't lose their nerve, and a stunner does nothing to them.`
    : "No tracks, no lights, and nothing moving that we can see from here. That doesn't mean there is nothing in there.";
}
const sitePlan = (q: SiteProspect, bodies: readonly Body[]): Going => {
  const s = q.q.site, id = q.q.id, ruins = !q.q.p, ground = siteGround(s, q);
  return { ...q, band: siteBand(S.game!, s), outdoors: s.from !== "orbit", deep: !!ground.field.deep, aboard: ground.field.aboard, title: cap(s.name), aim: siteAim(s, ground, !ruins), waits: s.does === "defend",
    lead: s.does === "defend" ? "They will come within six days, and in time for the job to count; the game goes on to when they do. We are there first: put everybody where you want them, then let them come. We can't tell which way that will be." : q.ready ? "They have seen us here before, and they are ready for us: there is no slipping in." : ruins ? `${s.grade === undefined ? "Nobody has ever looked into these. " : ""}We go in quietly, and with luck we are out again before anything in there knows of us.` : `Nobody expects us. We can slip in and be ${s.does === "take" ? "on them" : "out again"} before they know it.`,
    them: ruins ? ruinsThem(q) : `${q.n === 1 ? `Only one of the ${s.them} left` : `${cap(howMany(q.n))} ${s.them}`}, ${TRAINED[s.skill + 1]}, with ${FOES[s.foe].text}.`,
    loss: s.does === "defend" ? `If they get what they came for, they go, and those of ours still on their feet bring the rest away. If nobody is on their feet, whoever hasn't got off is lost. There is no second try.` : `Whoever doesn't get back is lost, unless nobody is left to stop us.${ruins ? " What we bring out is ours to sell." : ""}${s.crime ? ` It is a crime${s.enemy ? ` to ${powerName(s.enemy)}` : ""}: once the alarm is given it is reported, and worse for anyone hurt or killed.` : ""}`,
    go: (names) => beginSite(S.game!, S.crew, q, names, bodies, hereOf(S.universe!, S.game!), peoplesAt(S.universe!, hereOf(S.universe!, S.game!))), still: () => !!S.game && sitesHere(S.game).some((x) => x.id === id) && !S.game.ship.raid };
};

function choose(p: Going): void {
  const g = S.game!, { title } = p, { sheet, strip, side } = page(title);
  side.innerHTML = groundHelp();
  strip.innerHTML = `<p class="m">Whatever happens to them out there is real: wounds, and deaths. The game waits while it is fought.</p>`;
  const people = [...raiders(g, S.crew, null, false).fit].sort((x, y) => fightingWorth(y) - fightingWorth(x)), stealth = (m: CrewMember, k: Kit) => { const f = fighterOf(m, 0, 0, k); return totalDM([...skillDMs(f, "Stealth"), ...placeDMs(p, f, true)]); };
  if (!choosing!.going) {
    // The strongest who can go out there as they are armed (strength.ts: whoever has the fusion gun goes), somebody left aboard; with nobody trained, the toughest.
    const sent = wouldSend(g, S.crew, p.airless, p.aboard).map((x) => x.m), fitted = raiders(g, S.crew, null, p.airless, p.aboard).kits;
    choosing!.going = new Set((sent.length ? sent : people.filter((m) => !p.airless || armourOf(fitted.get(m)?.armour)?.sealed).slice(0, Math.min(PARTY, S.crew.filter((m) => !m.dead && !m.away).length - 1))).map((m) => m.name));
  }
  const draw = () => {
    const { going, kits, why } = raiders(g, S.crew, [...choosing!.going!], p.airless, p.aboard);
    const sneaks = (m: CrewMember) => `Stealth DM${signed(stealth(m, kits.get(m)!))}`;
    sheet.innerHTML = `<h3 class="top">${esc(title)}</h3>
      <p>${esc(p.lead)}</p>
      <p>${esc(p.aim)}</p>
      <fieldset><legend>Them</legend><p>${esc(p.them)}</p></fieldset>
      <fieldset><legend>Out there</legend><p>${p.airless || p.air ? esc(p.air) : ""} ${p.gravity ? `Gravity ${p.gravity < 0.1 ? `next to nothing, ${p.gravity.toFixed(2)} G` : `${p.gravity.toFixed(2)} G`}.` : "No gravity to speak of: a blow, a throw, or a gun without the Zero-G trait takes an Athletics (dexterity) check, or it misses and sets them spinning."}</p></fieldset>
      <fieldset><legend>Us</legend>${goersHtml(people, going, (m) => kits.get(m), sneaks)}
      <p class="m">${esc(scanOffer(g, S.crew, going, p.band, p.outdoors, p.deep))}</p>
      <p class="m">${p.ready ? "" : "Once there, tick which of them sneak ahead: the rest wait out of sight by the way in, and join in if the alarm goes. "}Whoever isn't ticked here stays aboard. Kit as they are fitted out (Admin, Kit). ${esc(p.loss)}</p></fieldset>
      ${choosing!.note ? `<p class="note">${esc(choosing!.note)}</p>` : ""}
      ${p.ready || p.waits ? "" : `<p class="m"><b>Sneak in:</b> they don't know we are there, and there are no turns until they do. Send some ahead to take guards down quietly. <b>Go in fighting:</b> everybody takes turns from the first step.</p>`}
      <p>${actButton({ label: `${p.ready ? "Go in" : p.waits ? "Take post" : "Sneak in"} with ${going.length}`, data: "data-raid-go", why })} ${p.ready || p.waits ? "" : `${actButton({ label: `Go in fighting with ${going.length}`, data: `data-raid-go="loud"`, why })} `}${actButton({ label: "Not now", data: "data-raid-no" }, true)}</p>`;
  };
  sheet.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement, going = choosing?.going;
    if (el.dataset.gsWho === undefined || !going) return;
    if (el.checked) going.add(el.dataset.gsWho); else going.delete(el.dataset.gsWho);
    draw();
  });
  sheet.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b || !choosing) return;
    if (b.dataset.raidNo !== undefined) { choosing = null; show(current); return; }
    if (b.dataset.raidGo === undefined) return;
    b.disabled = true;
    const loud = b.dataset.raidGo === "loud";
    const failed = (why: string) => { if (choosing) { choosing.note = why; draw(); } };
    p.go([...choosing.going!]).then((r) => { if (typeof r === "string") failed(r); else if (p.still()) { const on = loud ? siteUnderWay(r) ?? raidUnderWay(r) : null; if (on) goOpenly(on.ground); writeGame(begun(S.game!, r)); } else show(current); }, (x: unknown) => failed(`It could not be set up: ${errText(x)}`));
  });
  draw();
}
