/**
 * Piloting's map: what it shows besides the system's bodies.
 */
import { kmBetween } from "../shared/distance";
import { identified } from "../shared/sensing";
import type { GameState } from "../shared/game";
import { areaRel } from "../shared/missions";
import { contactsKey, running, areaCentre, rivalOf, areaKm, MISSION_COLOUR } from "../shared/missionplay";
import { S } from "./session";
import { V } from "./view";
import { clockHours } from "../shared/calendar";
import { AU_KM } from "@planethex/gen/jump";
import { shipPlace, positionOf, pathState } from "../shared/travel";
import { sitesOnMap, fieldsOnMap } from "./prospectview";
import { DERELICT_COLOUR, contactColour } from "./contacts";
import { contactAt, contactsIn, type Contact } from "../shared/traffic";
import { scannedClosely } from "../shared/corsair";
import { BASE_MARK } from "../shared/bases";
import { ruinKnown } from "../shared/ruins";
import { chartedBodies } from "../shared/corsair";
import { JOB_MARK, ruinSvg } from "./ruinmark";
import { chartedPlaces, jobsIn, siteWhere } from "../shared/sitejobs";
import { ancientSite, INSTALLATION_MARK, installationsAt, isReserve, type InstallationKind } from "../shared/installations";
import type { Universe, World } from "../shared/universe";
import { NOBLES } from "../shared/survey";
import { bodyByKey, type Body } from "../shared/bodies";
import { esc, signed } from "../shared/text";
import { trackEnd, trackState, type Vec } from "../shared/track";
import { whenOf, later, now } from "../shared/gameclock";
import { pickOnMap, type SystemViewOptions } from "./systemview";
import type { Chart } from "./courses";

/** What the map shows besides the bodies: the ships about, search areas, sites, what has been scanned, and the courses. */
/**
 * What we know of a system's bodies, for its map here or viewed from afar (systembrowser.ts): those scanned closely
 * enough to count (corsair.ts scannedClosely; the user's, 15 December 2026), and those with a corsair base we found
 * (the user's, 20 December 2026).
 */
export const knownMarks = (at: string, bodies: readonly Body[]): Pick<SystemViewOptions, "scanned" | "corsairs" | "ruins" | "jobs" | "charted"> => ({
  scanned: () => { const sc = S.game!.ship.scans ?? []; return new Set(bodies.filter((b) => b.seed && sc.some((x) => x.seed === b.seed && scannedClosely(b, x))).map((b) => b.key)); },
  corsairs: () => new Set((S.game!.ship.corsairs ?? []).filter((c) => c.at === at).map((c) => c.body)),
  ruins: () => new Map((S.game!.ship.ruins ?? []).filter((r) => r.site.at === at).map((r) => [r.site.body, !!r.site.got])),
  charted: () => { const w = S.universe!.byHex.get(at), out = new Map<string, InstallationKind[]>(); for (const c of w ? chartedPlaces(w, bodies) : []) out.set(c.body.key, [...(out.get(c.body.key) ?? []), c.it.kind]); return out; },
  jobs: () => new Set(jobsIn(S.game!, at).map((s) => s.body)),
});

/** What else is at a world (shared/installations.ts), a row for each; and that the Ancients left something in the system, until it is found. */
export function installationRows(w: World): string {
  // A research station is somewhere else in the system: where, said too.
  const lab = installationsAt(w).some((x) => x.kind === "research") ? chartedPlaces(w, chartedBodies(S.universe!, S.game!, w)).find((c) => c.it.kind === "research") : undefined, where = lab ? `${lab.body.kind === "belt" ? "in" : lab.from === "orbit" ? "in orbit round" : "on"} ${lab.body.name} ` : "";
  return (isReserve(w) ? `<dt>Reserve</dt><dd>set aside <span class="m">nobody may land away from its port</span></dd>` : "") + installationsAt(w).map((x) => { const m = INSTALLATION_MARK[x.kind]; return `<dt>${esc(m.name)}</dt><dd><span style="color:${m.ink}">${m.glyph}</span> ${x.kind === "research" && !x.name.startsWith("the ") ? `${esc(x.name)}, ` : ""}${x.kind === "research" ? esc(where) : ""}<span class="m">${esc(x.kind === "research" ? "secret work, and guarded" : m.text)}</span></dd>`; }).join("")
    + (ancientSite(w) && !ruinKnown(S.game!, w.at) ? `<dt>Ancients</dt><dd>${ruinSvg(false)} <span class="m">the charts have a site of theirs in the system: a detailed scan of the right world finds it</span></dd>` : "");
}

const HEX = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";
/** How a survey's figure stands among those there are, in a word. */
const among = (x: string, most: number, words: readonly string[]): string => words[Math.min(words.length - 1, Math.floor((Math.max(0, HEX.indexOf(x)) / (most + 1)) * words.length))]!;
/** What the charts say of a world besides (shared/survey.ts): whose it is and what it owns, who lives there, and the survey's figures. */
export function chartRows(u: Universe, w: World): string {
  const row = (name: string, text: string, m = "") => `<dt>${name}</dt><dd>${esc(text)}${m ? ` <span class="m">${esc(m)}</span>` : ""}</dd>`;
  const lord = w.owner && (w.owner.name ?? u.byHex.get(w.owner.at)?.name ?? `a world off our charts, ${w.owner.at}`), owns = u.worlds.filter((x) => x.owner?.at === w.at).map((x) => x.name), s = w.survey, ex = s?.economy, cx = s?.culture;
  const folk = (w.peoples ?? []).map((p) => (p.gone ? `${p.name}, who died out here` : `${p.name === "native" ? "a native race" : p.name}${p.home ? " (their home world)" : ""}${p.share >= 1 ? "" : p.share < 0.1 ? ", a few" : `, ${Math.round(p.share * 100)}%`}`));
  const ix = s?.importance;
  return (lord ? row("Owned by", lord, "its governor answers to them") : "") + (owns.length ? row("Owns", owns.join(", ")) : "") + (folk.length ? row("Peoples", folk.join("; ")) : "")
    + (ix !== undefined ? row("Importance", signed(ix), ix >= 4 ? "important" : ix <= 0 ? "unimportant" : "ordinary") : "")
    + (ex ? row("Economy", ex, `resources ${among(ex[0]!, 18, ["few", "some", "good", "rich"])}, infrastructure ${among(ex[2]!, 17, ["poor", "fair", "good", "excellent"])}, ${Number(ex.slice(3)) > 0 ? "efficient" : "inefficient"}`) : "")
    + (cx && cx !== "0000" ? row("Culture", cx, `${among(cx[0]!, 16, ["all alike", "much alike", "mixed", "of every kind"])}, ${among(cx[1]!, 15, ["hostile to strangers", "wary of strangers", "open to strangers", "welcoming"])}, ${among(cx[2]!, 10, ["ordinary ways", "odd ways", "strange ways"])}`) : "")
    + (s?.nobles ? row("Nobles", [...s.nobles].map((n) => NOBLES[n]).join(", ")) : "") + (s?.worlds ? row("Worlds", String(s.worlds), "in the system, by the survey") : "");
}

/** And the ruins (shared/ruins.ts): "" if none. */
export function ruinRow(at: string, bodies: readonly Body[], here: boolean): string {
  return (S.game!.ship.ruins ?? []).filter((r) => r.site.at === at).map(({ site: s, date }) => `<dt>Ruins</dt><dd>${ruinSvg(!!s.got)} on ${esc(bodyByKey(bodies, s.body)?.name ?? s.bodyName)} <span class="m">${s.got ? `empty: we had what was in them on ${s.got}` : `found ${date}${here ? "; go in from the courses" : ""}`}</span></dd>`).join("");
}

/** And the places our jobs on foot are at: "" if none. */
export const jobRow = (at: string): string => jobsIn(S.game!, at).map((s) => `<dt>Job on foot</dt><dd><span style="color:${JOB_MARK.ink}">${JOB_MARK.glyph}</span> ${esc(s.name)} <span class="m">${esc(siteWhere(s))}</span></dd>`).join("");

/** The corsair bases we found in a system, as a row for its Piloting panel ("" if none). */
export function corsairRow(at: string, bodies: readonly Body[], here: boolean): string {
  const cb = (S.game!.ship.corsairs ?? []).filter((x) => x.at === at);
  return cb.length ? `<dt>Corsair base</dt><dd><span style="color:${BASE_MARK.corsair.ink}">◆</span> ${cb.map((x) => `on ${esc(bodyByKey(bodies, x.body)?.name ?? x.name)}`).join(", ")} <span class="m">found ${cb.map((x) => x.date).join(", ")}${!here ? "" : cb.some((x) => x.x !== undefined) ? "; land at its field from the courses" : `; show ${esc(bodyByKey(bodies, cb[0]!.body)?.name ?? cb[0]!.name)} on Sensors' Planet tab to find its field, and it joins the courses`}</span></dd>` : "";
}

/** The Piloting map's kept view, one for each system. */
const pilotKeep = (g: GameState): string => `pilot|${g.at}`;

/** A body picked elsewhere (the Sensors Planet tab's list) picked on Piloting's map too: its panel up there next time. */
export const pickForPiloting = (g: GameState, body: string): void => { pickOnMap(pilotKeep(g), body); V.sensorsTarget = V.pilotContact = null; };

export function mapOptions(c: Chart): Omit<SystemViewOptions, "onSelect"> {
  const { u, g, shipNow, here, system, bodies } = c;
  // Other ships in the system, this watch (traffic.ts), placed where they are now.
  let shownWatch = "", contacts: Contact[] = [];
  const contactsNow = () => {
    // The clock as it is now (a trip's fast-forward moves it): the watch's ships, each where it has got to.
    const gNow = now(S.game!), hr = clockHours(gNow);
    const key = contactsKey(gNow, hr);
    if (key !== shownWatch) { shownWatch = key; contacts = contactsIn(u, here, bodies, gNow); }
    return contacts.map((c) => {
      const p = contactAt(S.game!, c, system, bodies, hr);
      const known = identified(c, kmBetween(shipNow(), p), gNow, S.crew) || !!c.job;
      if (c.derelict) return { ...p, id: c.id, label: `${c.name} · ${c.mission === "struck to us" ? "prize" : "salvage"}`, colour: DERELICT_COLOUR };
      return { ...p, id: c.id, label: known ? `${c.name} · ${c.kind}${c.job ? (rivalOf(gNow, c.id) ? " · rival" : " · mission") : ""}` : "unidentified", colour: contactColour(gNow, u, here, c, known) };
    });
  };
  // A search area here (missionplay.ts): its patches still to cover shaded in the mission colour.
  const areasNow = () => running(S.game!).filter((p) => p.mission.rescue?.at === S.game!.at && !p.mission.rescue.found).map((p) => {
    const r = p.mission.rescue!, c = areaCentre(r, bodies, areaRel(u, here, r)) ?? { x: 0, y: 0 };
    return { ...c, km: areaKm(r), patches: r.patches, covered: [...r.covered, ...(r.rival?.covered ?? [])], colour: MISSION_COLOUR, label: `Search: the ${r.ship.name}` };
  });
  return { ship: shipNow, contacts: contactsNow, keep: pilotKeep(g), areas: areasNow, ...knownMarks(here.at, bodies),
    sites: () => sitesOnMap(S.game!, bodies),
    fields: () => fieldsOnMap(S.game!, bodies, S.game!.ship.trip ? null : shipPlace(S.game!.ship.loc, system, bodies)),
    contact: V.pilotContact, chased: g.ship.target?.at === g.at ? g.ship.target.id : null,
    courses: () => {
      const gNow = S.game!, tg = gNow.ship.target;
      if (!tg || tg.at !== gNow.at) return [];
      const hr = clockHours(now(gNow)), F = positionOf({ mode: "orbit", body: tg.track.frame }, system, bodies);
      const au = (p: Vec) => ({ x: F.x + p[0] / AU_KM, y: F.y + p[1] / AU_KM });
      const ch = gNow.ship.chase, meetAt = ch?.path && ch.start !== undefined && ch.hours !== undefined ? ch.start + ch.hours : null;
      const until = Math.min(trackEnd(tg.track), hr + Math.max(2, meetAt !== null ? (meetAt - hr) * 1.15 : 12));
      const her = Array.from({ length: 61 }, (_, i) => trackState(tg.track, hr + ((until - hr) * i) / 60)).filter((s) => !!s).map((s) => au(s!.p));
      const out: ReturnType<NonNullable<SystemViewOptions["courses"]>> = [{ points: her, colour: "#ffc96b", dash: true }];
      if (ch?.path && meetAt !== null && (ch.stage === "to-range" || ch.stage === "to-meet")) {
        const from = Math.max(0, hr - ch.start!), path = { ...ch.path, t0: 0 };
        const ours = Array.from({ length: 61 }, (_, i) => au(pathState(path, ch.hours!, from + ((ch.hours! - from) * i) / 60).p));
        const meet = trackState(tg.track, meetAt);
        out.push({ points: ours, colour: "#7dffb0", ...(meet ? { mark: { ...au([meet.p[0] + ch.off[0], meet.p[1] + ch.off[1]]), label: `meet ${whenOf(later(now(gNow), Math.max(0, meetAt - hr)))}` } } : {}) });
        if (ch.stage === "to-range" && ch.rangeAt !== undefined) out.push({ points: [], colour: "#5fd4ff", mark: { ...au(pathState(path, ch.hours!, ch.rangeAt).p), label: "in range" } });
      }
      return out;
    },
  };
}
