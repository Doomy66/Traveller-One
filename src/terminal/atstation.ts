/**
 * Who is at a station's console, and their skill for it.
 */
import type { StationId } from "../shared/stations";
import { postStat, rolesText, type CrewMember } from "../shared/crew";
import { seatsFor, roleStation } from "../shared/looks";
import { S } from "./session";
import { SPARE_SEATS, bridgeOf } from "../shared/bridges";
import { SHIP } from "../shared/ship";
import { readSettings } from "../shared/settings";
import { esc } from "./html";
import { skillOf } from "../shared/skills";

/** Who works a station, and their skill for it, for the station's panel. */
const STATION_POST: Partial<Record<StationId, { posts: string[]; skill: string; spec?: string; label: string; stat?: Stat; also?: { skill: string; spec?: string; label: string; stat: Stat } }>> = {
  astrogation: { posts: ["astrogator", "pilot-astrogator"], skill: "Astrogation", label: "Astrogation" },
  piloting: { posts: ["pilot", "pilot-astrogator", "captain-pilot"], skill: "Pilot", spec: "spacecraft", label: "Pilot (spacecraft)" },
  comms: { posts: ["steward", "administrator", "captain"], skill: "Broker", label: "Comms" },
  // Sensors and the guns share the console: both skills shown.
  gunnery: { posts: ["gunner"], skill: "Electronics", spec: "sensors", label: "Electronics (sensors)", stat: "INT", also: { skill: "Gunner", spec: "turret", label: "Gunner (turret)", stat: "DEX" } },
  engineering: { posts: ["engineer", "astrogator-engineer"], skill: "Engineer", spec: "j-drive", label: "Engineer (j-drive)" },
};

type Stat = keyof CrewMember["dm"];

/** A characteristic's DM as postStat writes it ("INT +1"), but shown at +0 too, so the console says which counts. */
const statDM = (m: CrewMember, stat: Stat) => { const v = m.dm[stat] ?? 0; return `${stat} ${v >= 0 ? "+" : "−"}${Math.abs(v)}`; };

export function atStation(id: StationId): string {
  const p = STATION_POST[id];
  if (!p) return "";
  // Whoever sits in this console's chair on the bridge (looks.ts decides, for both windows).
  const i = seatsFor(S.crew)[id];
  const m = i === undefined ? undefined : S.crew[i];
  // Anyone at a spare console working as this station.
  const seats = seatsFor(S.crew), spareCount = SPARE_SEATS[bridgeOf(SHIP, readSettings().bridge)].length;
  const helpers = Array.from({ length: spareCount }, (_, n) => seats[`spare${n}`]).filter((k): k is number => k !== undefined && roleStation(S.crew[k]!) === id).map((k) => S.crew[k]!);
  const also = helpers.length ? `<p class="note">Also at a spare console: ${helpers.map((h) => esc(h.name)).join(", ")}.</p>` : "";
  if (!m) return `<h3>At the console</h3><p class="note">Nobody sits at this station's own console.</p>${also}`;
  const lv = skillOf(m, p.skill, p.spec), lv2 = p.also ? skillOf(m, p.also.skill, p.also.spec) : 0;
  return `<h3>At the console</h3><p class="world"><b>${esc(m.name)}</b> <span class="uwp">${m.upp}</span></p>
    <dl><dt>${esc(p.label)}</dt><dd>${lv < 0 ? "untrained" : lv}${(() => { const t = p.stat ? statDM(m, p.stat) : postStat(m, m.post); return t ? ` <span class="m">${t}</span>` : ""; })()}</dd>${p.also ? `<dt>${esc(p.also.label)}</dt><dd>${lv2 < 0 ? "untrained" : lv2}${statDM(m, p.also.stat) ? ` <span class="m">${statDM(m, p.also.stat)}</span>` : ""}</dd>` : ""}<dt>Post</dt><dd>${esc(rolesText(m))}</dd></dl>${also}`;
}
