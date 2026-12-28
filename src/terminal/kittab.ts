/** Admin's Kit tab: what each of the crew goes out with on foot, the ship's locker, and buying and selling for it (shared/ground/locker.ts). */
import { ownCash } from "../shared/funds";
import { bestStat, skillChips, skillStatOf, type CrewMember, type Outfit, type SkillChip } from "../shared/crew";
import type { GameState } from "../shared/game";
import { armouryTons, armySells, bannedAt, buyKit, carried, givable, loserOf, importedAt, buyOwn, issue, served, outfitOf, priceAt, saleAt, sellKit, sellOwn, shopAt, withOne, type Issue, type Issued, type Source } from "../shared/ground/locker";
import { ARMS, counted, GUNS, KIND_NAMES, LASER_SIGHT, listed, loadName, lockerItem, magOf, owned, SUPPRESSOR, suppressible, THINGS, type Kind, type Thing } from "../shared/ground/things";
import { ABOARD_DM, ARMOURY_CREW_A_TON, ARMOURY_MARINES_A_TON, armoury, armouryStock, armourOf, bulkDM, canCarry, COMBAT_DRUGS, diceText, GRAV_BELT, inArmour, MEDIKIT, suitDM, weaponOf, weightOf, type Kit } from "../shared/ground/kit";
import { builtIn, SECTIONS, sectionOf, skillWith, usedWith, wears } from "../shared/ground/people";
import { statsAfoot } from "../shared/ground/fight";
import { writeCrew } from "../shared/crewstore";
import { charDM, currentPhys, physOf } from "../shared/injury";
import { SHIP } from "../shared/ship";
import { andList, cr, esc, signed } from "../shared/text";
import type { World } from "../shared/universe";
import { lentHtml, skillTip } from "./crewside";
import { cantRun, headOf, roomIn, runningIn, setRunning } from "../shared/jacks";
import { actButton } from "./html";
import { kitIcons } from "./kiticons";
import { lends, skillNow, totalDM } from "../shared/skills";
import { S } from "./session";
import { show, written } from "./shell";

/** Whose kit is open beside the page, by name; and which kinds of goods are folded out. */
let who = "";
const open = new Set<Kind>(GUNS);
/** The table's sections of the crew folded away, by name. */
const shut = new Set<string>();
/** Which sort of fight the page shows them fitted out for: guns are chosen by where it is (locker.ts issue). */
let forShips = false;
const issued = (g: GameState, crew: readonly CrewMember[] = S.crew, tons = armouryTons()): Issue => issue(g.ship.locker, crew, SHIP.tl, tons, undefined, false, forShips);
/** Only what can be bought or is aboard. */
let handy = true;
/** Who is buying: "" for the ship, for her locker, or one of the crew by name, for themselves. */
let buyer = "";

const BACK = `<button type="button" class="small" data-kit-ship title="Set the shop back to the ship's locker and the ship's account">Buy for the ship again</button>`;

const FROM: Readonly<Record<Source, string>> = { own: "their own", armoury: "the armoury", locker: "the ship's locker" };
/** Whatever somebody has that is the ship's, not theirs, from her locker or her armoury, is in a colour of its own (the user's, 26 December 2026: not an icon). */
const shipsOwn = (html: string, from: Source | undefined): string => (from && from !== "own" ? `<span class="ships" title="The ship's, from ${FROM[from]}">${html}</span>` : html);
const kg = (n: number): string => `${Math.round(n * 10) / 10} kg`;
/** "3D−3, 10 m, Auto 2" */
export function weaponText(id: string): string {
  const w = weaponOf(id), t = w.traits;
  return [w.damage ? diceText(w.damage) : "no damage", w.range ? `${w.range} m` : "close", t.auto ? `Auto ${t.auto}` : "", t.ap ? `AP ${t.ap}` : "", t.blast ? `Blast ${t.blast}` : "", t.stun ? "Stun" : "", t.zeroG ? "Zero-G" : "", t.parriedBy ? t.parriedBy === Infinity ? "can't be parried" : `can't be parried below TL${t.parriedBy}` : "", t.scope ? "Scope" : "", t.veryBulky ? "Very Bulky (STR 12)" : t.bulky ? "Bulky (STR 9)" : ""].filter(Boolean).join(", ");
}
const armourText = (id: string): string => { const a = armourOf(id)!; return `Protection ${a.protection}${a.vsLaser !== undefined ? ` (${a.vsLaser} against lasers)` : ""}${a.boost ? `, STR +${a.boost.STR}, DEX +${a.boost.DEX}` : ""}${a.needs !== undefined ? `, needs Vacc Suit ${a.needs}` : ""}`; };
const thingText = (t: Thing): string => (t.kind === "gear" ? t.stats : t.kind === "armour" ? armourText(t.id) : t.kind === "other" ? (t.id in MEDIKIT ? `First aid DM${signed(MEDIKIT[t.id]!)}` : t.id === GRAV_BELT ? "Flies: 100 km/h in a fight, for four hours. Out of doors only; needs Flyer (grav)" : t.id === COMBAT_DRUGS ? "Initiative DM+4, a free Reaction, 2 off all damage, for ten minutes" : t.id === SUPPRESSOR ? "A shot is heard only within 9 m. Fits any slug thrower that isn't automatic" : "DM+1 to aimed shots under 50 m") : weaponText(t.id));
/** The skills a fight on foot asks for, shown before the rest. */
const AFOOT = ["Gun Combat", "Melee", "Heavy Weapons", "Athletics", "Vacc Suit", "Medic", "Stealth", "Recon", "Tactics", "Leadership", "Explosives", "Flyer"];
/** STR, DEX and END as they are now and what they wear adds, and every skill, those of use on foot first with their stat DM, as the crew tab has them (the user's, 27 December 2026). */
function skillsHtml(m: CrewMember, armour: string | undefined): string {
  const p = currentPhys(m), worn = inArmour(p, armour), boost = armourOf(armour)?.boost, inIt: CrewMember = { ...m, dm: { ...m.dm, ...(boost ? { STR: charDM(worn.STR), DEX: charDM(worn.DEX) } : {}) } };
  const chips = skillChips(m, m.post), on = chips.filter((c) => AFOOT.includes(c.name)).sort((a, b) => AFOOT.indexOf(a.name) - AFOOT.indexOf(b.name)), rest = chips.filter((c) => !AFOOT.includes(c.name));
  const statOf = (c: SkillChip) => { const only = statsAfoot(c.name, c.spec), st = only ? bestStat(inIt, only) : skillStatOf(inIt, c.name, c.spec, false, "")?.stat, dm = st ? inIt.dm[st] ?? 0 : 0; return dm ? ` <span class="dm">${st} ${signed(dm)}</span>` : ""; };
  return `<p class="m">STR ${p.STR}${boost ? ` +${boost.STR}` : ""}, DEX ${p.DEX}${boost ? ` +${boost.DEX}` : ""}, END ${p.END}${on.length ? "" : ". No skill of use on foot"}</p><p class="chips">${[...on, ...rest].map((c, i) => `<span class="chip${i < on.length ? " post" : ""}" title="${esc(skillTip(inIt, c, "", boost, statsAfoot(c.name, c.spec)))}">${esc(c.text)}${i < on.length ? statOf(c) : ""}</span>`).join("")}${lentHtml(m)}</p>`;
}
/** Their jack and the Expert programs they own, each to set running while there is room (jacks.ts); nothing for somebody with neither. */
function programsHtml(m: CrewMember, fighting: boolean): string {
  const { jack, programs } = headOf(m), on = runningIn(m), room = roomIn(m);
  if (!jack && !programs.length) return "";
  return `<h4>Expert programs</h4><p class="m">${jack ? `${esc(jack.name)}: ${jack.bandwidth - room} of Bandwidth ${jack.bandwidth} in use. ${jack.neural ? "Any skill" : "Checks with INT or EDU only"}.${programs.length ? "" : " No programs yet: they are bought for them in Char-Gen, one skill to each."}` : "Nothing to run them on: that takes a wafer jack or a neural jack."}</p>
    ${programs.map((p) => { const no = cantRun(m, p, fighting); return `<label${no ? ` title="${esc(no)}"` : ""}><input type="checkbox" data-kit-program="${esc(p.skill)}"${on[p.skill] ? " checked" : ""}${no ? " disabled" : ""}> ${esc(p.skill)}/${p.level} <span class="m">${lends(m, p.skill) ? `as ${esc(p.skill)} ${p.level - 1}` : "DM+1"}</span></label>`; }).join("<br>")}`;
}
/** Their level with a weapon or a medikit and their stat DM in what they wear, as the crew tab writes them: "2", "DEX +3". */
function levelWith(m: CrewMember, id: string, armour: string | undefined): { level: string; stat: string; tip: string } {
  const dms = usedWith(m, id, armour), [skill, stat, ...more] = dms, has = id in MEDIKIT ? skillNow(m, "Medic") : skillWith(m, id), boost = armourOf(armour)?.boost?.[stat!.label as "STR" | "DEX"];
  return { level: has < 0 ? "untrained" : String(has), stat: stat!.dm ? `${stat!.label} ${signed(stat!.dm)}` : "", tip: `${skill!.label} ${signed(skill!.dm)}, ${stat!.label} ${signed(stat!.dm)}${boost ? ` with +${boost} from ${lockerItem(armour!)?.name}` : ""}${more.map((x) => `, ${x.label} ${signed(x.dm)}`).join("")}: ${signed(totalDM(dms))} in all` };
}
function withDM(m: CrewMember, id: string, armour: string | undefined): string {
  const x = levelWith(m, id, armour);
  return `<span title="${esc(x.tip)}">${x.level}${x.stat ? ` <span class="m stat">${x.stat}</span>` : ""}</span>`;
}
/** How somebody is with a thing: the skill it is used with, or null if it asks for none. */
function skillFor(m: CrewMember, id: string): { name: string; level: number; short: boolean } | null {
  const t = THINGS.get(id), of = (name: string, spec?: string, needs = 0) => { const level = skillNow(m, name, spec); return { name: spec ? `${name} (${spec})` : name, level, short: level < needs }; };
  if (!t) return null;
  if (t.kind === "armour") { const needs = armourOf(id)!.needs; return needs === undefined ? null : of("Vacc Suit", undefined, needs); }
  if (id in MEDIKIT) return of("Medic");
  if (id === GRAV_BELT) return of("Flyer", "grav");
  if (t.kind === "gear" || t.kind === "other") return null;
  const w = weaponOf(id);
  return of(w.skill, w.spec || undefined);
}
const WEIGHT = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.6 5a2.9 2.9 0 1 1 4.8 0H13l1.6 9.5H1.4L3 5zM8 2a1.4 1.4 0 1 0 0 2.8A1.4 1.4 0 0 0 8 2z"/></svg>`;
/** A red weight with the DM something costs them, and why, to point at. */
const weight = (label: string, dm: number, why: string): string => ` <span class="bulk" role="img" aria-label="${label}, DM${signed(dm)}" title="${why}">${WEIGHT}${signed(dm)}</span>`;
/** The same weight by the name of anybody whose STR has a negative DM in what they wear (the user's, 27 December 2026); battle dress takes it away. */
function weakMark(m: CrewMember, armour: string | undefined): string {
  const STR = Math.max(0, inArmour(currentPhys(m), armour).STR), dm = charDM(STR);
  return dm < 0 ? weight("Weak", dm, `STR ${STR}: DM${signed(dm)} to their melee damage, and they can carry less. Bulky weapons want STR 9`) : "";
}
/** And by armour they aren't trained for. */
function suitMark(m: CrewMember, armour: string | undefined): string {
  const dm = suitDM(m, armour), needs = armourOf(armour)?.needs;
  return dm < 0 ? weight("Not trained for it", dm, `It needs Vacc Suit ${needs}, and ${esc(m.name)} has ${skillNow(m, "Vacc Suit") < 0 ? "none" : skillNow(m, "Vacc Suit")}. DM${signed(dm)} to everything they do in it`) : "";
}
/** The same in words, for a list that takes no picture. */
const bulkText = (m: CrewMember, id: string, armour: string | undefined): string => { const dm = bulkDM(weaponOf(id), inArmour(currentPhys(m), armour).STR); return dm ? `, DM${signed(dm)} too heavy` : ""; };
/** One by a Bulky weapon somebody hasn't the STR for in what they wear (Core p79; the user's, 27 December 2026); nothing if they have, or it isn't one. */
function bulkMark(m: CrewMember, id: string, armour: string | undefined): string {
  const t = THINGS.get(id);
  if (!t || !ARMS.includes(t.kind)) return "";
  const w = weaponOf(id), STR = inArmour(currentPhys(m), armour).STR, dm = bulkDM(w, STR), what = w.traits.veryBulky ? "Very Bulky: it wants STR 12" : "Bulky: it wants STR 9";
  return dm ? weight("Too heavy for them", dm, `${what}, and ${esc(m.name)} has ${Math.max(0, STR)}. DM${signed(dm)} to every attack with it`) : "";
}
/** The shop's Skill column: how somebody is with a thing, red if not trained enough, and the skill's name. */
function skillCell(m: CrewMember, id: string, armour: string | undefined): string {
  const s = skillFor(m, id);
  return s ? `<span class="lv${s.short ? " bad" : ""}"${s.short ? ` title="${esc(m.name)} isn't trained enough for it"` : ""}>${ARMS.includes(THINGS.get(id)!.kind) || THINGS.get(id)!.kind === "grenades" || id in MEDIKIT ? withDM(m, id, armour) : s.level < 0 ? "untrained" : s.level}</span> ${bulkMark(m, id, armour)}<span class="m">${esc(s.name)}</span>` : "";
}
/** What a kind of weapon is up against aboard a ship, for its heading (High Guard p131): small guns nothing. */
const aboardText = (k: Kind): string => { const t = GUNS.includes(k) || k === "heavy" ? [...THINGS.values()].find((x) => x.kind === k) : undefined, dm = t ? ABOARD_DM[weaponOf(t.id).bulk] : 0; return t ? ` · ${dm ? `DM${signed(dm)}` : "no penalty"} aboard ship` : ""; };
const nameOf = (id: string): string => lockerItem(id)?.name ?? id;

/** A thing of theirs by name, or `text`, coloured if it is the ship's. */
const named = (x: Issued, id: string, text = esc(nameOf(id))): string => shipsOwn(text, x.from[id]);
/** What they carry, as a line of the table. */
function kitLine(m: CrewMember, x: Issued): string {
  const { kit } = x, claws = builtIn(m, kit.armour), spare = (id: string) => (kit.spare[id] ? ` ${named(x, magOf(id), `(${kit.spare[id]} spare)`)}` : "");
  return [...kit.arms.map((c) => `${named(x, c.weapon)}${c.sight || c.quiet ? ` (${[c.sight ? "sight" : "", c.quiet ? "suppressor" : ""].filter(Boolean).join(", ")})` : ""}${spare(c.weapon)}`), ...Object.entries(kit.grenades).map(([id, n]) => named(x, id, `${n} × ${esc(nameOf(id))}`)), kit.medikit ? named(x, kit.medikit) : "", kit.drugs ? named(x, COMBAT_DRUGS) : "", kit.belt ? named(x, GRAV_BELT) : "", claws ? esc(weaponOf(claws).name) : ""].filter(Boolean).join(", ") || "unarmed";
}
const loadOf = (m: CrewMember, kit: Kit) => { const has = weightOf(kit), can = canCarry(inArmour(physOf(m), kit.armour), m); return { has, can, over: has > can }; };

/** Whose kit is open: whoever was picked, or the first on the page. */
const shown = (living: readonly CrewMember[]): CrewMember | undefined => living.find((m) => m.name === who) ?? [...living].sort((a, b) => sectionOf(a) - sectionOf(b))[0];

export function kitHtml(g: GameState, here: World | null): string {
  const iss = issued(g), shop = shopAt(g, here, S.universe, S.crew), tons = armouryTons(), living = S.crew.filter((m) => !m.dead), one = living.find((m) => m.name === buyer);
  if (!one) buyer = "";
  who = shown(living)?.name ?? "";
  const row = (m: CrewMember): string => {
    const x = iss.of.get(m)!, l = loadOf(m, x.kit), arm = x.kit.arms[0]?.weapon ?? builtIn(m, x.kit.armour);
    return `<tr data-kit-who="${esc(m.name)}"${m.name === who ? ` class="on"` : ""}><td class="who">${esc(m.name)}${weakMark(m, x.kit.armour)}<span class="m">${esc(m.postName || "no role")}</span></td>
      <td>${x.kit.armour ? named(x, x.kit.armour) + suitMark(m, x.kit.armour) : "None"}</td><td>${kitLine(m, x)}</td>
      <td class="num">${arm ? `${withDM(m, arm, x.kit.armour)}${bulkMark(m, arm, x.kit.armour)}` : ""}</td><td class="num${l.over ? " bad" : ""}" title="${l.can === Infinity ? "Encumbrance is ignored (Settings)" : `They can carry ${kg(l.can)} without penalty`}">${kg(l.has)}</td><td class="kit-icons">${kitIcons(x.kit)}</td><td class="m">${x.auto ? "as suits them" : "chosen"}</td></tr>`;
  };
  const sections = SECTIONS.map(([name], i) => { const of = living.filter((m) => sectionOf(m) === i); return of.length ? `<tbody data-kit-sect="${name}"${shut.has(name) ? ` class="shut"` : ""}><tr class="sect"><td colspan="7"><button type="button" aria-expanded="${!shut.has(name)}" title="Show or hide them"><span class="caret"></span>${name} <span class="m">${of.length}</span></button></td></tr>${of.map(row).join("")}</tbody>` : ""; }).join("");
  // The table is the buyer's: what the ship holds, or what they own themselves.
  const money = one ? ownCash(g, one) : g.ship.credits, has = one ? counted(owned(one)) : g.ship.locker ?? {}, count = (id: string) => has[id] ?? 0, free = (id: string) => (one ? count(id) : iss.loose[id] ?? 0);
  const using = one ? carried(iss.of.get(one)!) : {};
  /** How many of what is in the table somebody is to go out with, whoever chose it; and whose hands the ship's are in. */
  const assigned = (id: string): number => (one ? Math.min(count(id), using[id] ?? 0) : count(id) - (iss.free[id] ?? 0));
  const holders = (id: string): string => {
    if (one) return "";
    const from = (s: Source) => living.filter((m) => iss.of.get(m)!.from[id] === s).map((m) => m.name), arms = from("armoury").length;
    return [from("locker").join(", "), arms ? `${arms} of the crew have the armoury's` : ""].filter(Boolean).join("; ");
  };
  const several = Math.min(6, living.length);
  /** Whose skills the shop shows: the buyer's, or whoever is open beside the page when the ship is buying. */
  const reader = one ?? living.find((m) => m.name === who);
  const line = (id: string, name: string, tl: string, text: string) => {
    const p = priceAt(shop, id), s = saleAt(shop, id), n = count(id), left = free(id), out = assigned(id);
    const buy = (k: number) => actButton({ label: k === 1 ? "Buy" : `Buy ${k}`, data: `data-kit-buy="${id}" data-n="${k}"`, why: p.why ?? (p.cost * k > money ? `${one ? `${one.name} has` : "The account holds"} ${cr(money)}` : null), title: cr(p.cost * k) }, true, true);
    return `<tr><td>${esc(name)}<span class="m">${esc(text)}</span></td><td data-kit-skill="${esc(id)}">${reader ? skillCell(reader, id, iss.of.get(reader)!.kit.armour) : ""}</td><td class="num">${tl}</td><td class="num">${cr(p.cost)}${armySells(shop, id) ? ` <span class="gain" title="From the army base here, at three quarters of the price">surplus</span>` : bannedAt(shop, id) && !shop.why ? ` <span class="bad" title="Banned here at Law Level ${lockerItem(id)!.ban} and up">banned</span>` : ""}${importedAt(shop, id) > 1 && !p.why && !armySells(shop, id) ? ` <span class="m" title="${esc(here!.name)} makes nothing over TL${shop.makes}: brought in, at ${importedAt(shop, id)} times the price">imported ×${importedAt(shop, id)}</span>` : ""}</td>
      <td class="num">${n || ""}</td><td class="num" data-kit-out="${esc(id)}"${n && holders(id) ? ` title="${esc(holders(id))}"` : ""}>${n ? out : ""}</td>
      <td class="num"><div class="crew-acts">${n ? actButton({ label: "Sell", data: `data-kit-sell="${id}"`, why: s.why ?? (left ? null : "Every one is in the kit you chose for somebody"), title: cr(s.each) }, true, true) : ""}${buy(1)}${one || several < 2 ? "" : buy(several)}</div></td></tr>`;
  };
  const kinds = (Object.keys(KIND_NAMES) as Kind[]).map((k) => {
    const all = [...THINGS.values()].filter((t) => t.kind === k), some = handy ? all.filter((t) => !priceAt(shop, t.id).why || count(t.id) || count(magOf(t.id))) : all;
    if (!some.length) return "";
    return `<details data-kit-kind="${k}"${open.has(k) ? " open" : ""}><summary>${KIND_NAMES[k]} <span class="m">${some.length}${some.length < all.length ? ` of ${all.length}` : ""}${aboardText(k)}</span></summary>
      <table class="crew kit-shop"><tr><th></th><th>Skill <span class="m" data-kit-reader>${esc(reader?.name ?? "")}</span></th><th class="num">TL</th><th class="num">Price</th><th class="num">${one ? "Theirs" : "Aboard"}</th><th class="num" title="${one ? "How many of theirs they go out with" : "How many of the ship's the crew go out with: point at a number for who has them"}">Assigned</th><th></th></tr>
      ${some.map((t) => line(t.id, t.name, String(t.tl), `${thingText(t)}${t.kg ? `, ${kg(t.kg)}` : ""}`) + (t.mag !== undefined ? line(magOf(t.id), `${t.name} ${loadName(t.id)}`, "", `${weaponOf(t.id).magazine} shots`) : "")).join("")}</table></details>`;
  }).join("");
  return `<h3 class="top">Kit for going out on foot</h3>
    <label class="row">Shown for a fight <select data-kit-place><option value="">in the open</option><option value="aboard"${forShips ? " selected" : ""}>aboard a ship or station</option></select></label>
    <table class="crew kit-crew"><tr><th>Name</th><th>Wears</th><th>Carries</th><th class="num" title="With the weapon in hand: their skill and their stat DM, in what they wear. Point at a figure for the sum">Skill</th><th class="num">Weight</th><th title="A heavy weapon, a medikit or a grav belt">Special</th><th></th></tr>${sections}</table>
    ${living.some((m) => m.outfit) ? `<p>${actButton({ label: "Share out the best aboard", data: "data-kit-reset", title: "Your choices are dropped, and all choose from their own things and the ship's" })}</p>` : ""}
    <p class="m"><span class="ships">This colour</span> is the ship's kit; the rest is their own. Those you haven't chosen for have the best of what is aboard: marines choose first, then gunners with gun skills, then the others, the best fighters of each before the rest. Their guns are chosen for where the fight is; whatever you choose for somebody goes with them everywhere, and is taken from the share-out if there is none left. Heavy weapons are only yours to give.${tons ? "" : " She has no armoury."}</p>
    ${tons ? armouryHtml(tons, iss) : ""}
    <h3>${one ? `${esc(one.name)}'s own kit` : "The ship's locker"}</h3>
    <label class="row">Buying for <select data-kit-buyer><option value="">The ship's locker (${cr(g.ship.credits)} in the account)</option>${living.map((m) => `<option value="${esc(m.name)}"${m === one ? " selected" : ""}>${esc(m.name)} (${cr(ownCash(g, m))} of their own)</option>`).join("")}</select>${one ? ` ${BACK}` : ""}</label>
    <p class="note">${shop.why ? esc(shop.why) : `${esc(shop.name)}: Tech Level ${shop.tl}, ${shop.base ? "no law" : `Law Level ${shop.law}`}${shop.by && shop.own ? ` on the ${shop.by === "naval" ? "Navy's" : "Scouts'"} good word (${esc(here!.name)} itself is Tech Level ${shop.own.tl}, Law Level ${shop.own.law})` : ""}${shop.black ? ", and we have a black market contact, who asks double for what is banned" : ""}. What is sold fetches half its price.${shop.army ? ` The army base sells us surplus arms and armour at three quarters of the price: up to Tech Level ${shop.army.tl}, and nothing banned at Law Level ${shop.army.law}.` : ""}`}
      ${one ? `What ${esc(one.name)} buys is theirs: it goes with them if they leave, and to the ship's locker if they die.` : "What the ship buys stays aboard, for whoever you give it to."}</p>
    <label class="row"><input type="checkbox" data-kit-handy${handy ? " checked" : ""}> Only what is for sale here or ${one ? "theirs" : "aboard"}</label>
    ${kinds || `<p class="note">Nothing for sale here, and nothing ${one ? "of theirs" : "aboard"}.</p>`}`;
}

/** What the ship's armoury holds (High Guard pp58-59), and what of it is left. */
function armouryHtml(tons: number, iss: Issue): string {
  const a = armoury(SHIP.tl), all = armouryStock(SHIP.tl, tons);
  return `<h3>The armoury</h3><p class="m">${tons} t serves ${tons * ARMOURY_CREW_A_TON} of the crew, or ${tons * ARMOURY_MARINES_A_TON} marines. Each can have a ${esc(a.arms.map((x) => nameOf(x.weapon)).join(" or "))}, and ${esc(nameOf(a.armour))}${a.rifle ? `; a marine, a ${esc(nameOf(a.rifle))} too` : ""}.
    It also holds ${esc(listed(all))}${Object.entries(all).some(([id, n]) => iss.stock[id] !== n) ? ` (left: ${esc(listed(Object.fromEntries(Object.entries(iss.stock).filter(([, n]) => n > 0))) || "none")})` : ""}, and communicators. All of it stays with the armoury and can't be sold.</p>`;
}

/** One of the crew, and all they could have. */
export function kitSide(side: HTMLElement, g: GameState): void {
  const iss = issued(g), living = S.crew.filter((m) => !m.dead), m = shown(living);
  if (!m) { side.innerHTML = `<h2>Admin</h2><p class="note">Nobody aboard.</p>`; return; }
  who = m.name;
  side.innerHTML = memberHtml(g, m, iss, ownCash(g, m));
}
function memberHtml(g: GameState, m: CrewMember, iss: Issue, cash: number): string {
  const x = iss.of.get(m)!, { kit } = x, claws = builtIn(m, kit.armour), l = loadOf(m, kit), o = outfitOf(x), mine = owned(m), all = served(S.crew.filter((y) => !y.dead), SHIP.tl, armouryTons()).get(m) ?? [];
  const used = [kit.armour, kit.medikit, ...o.arms].filter((id): id is string => !!id && x.from[id] === "own");
  /** Where another of a thing would come from, if there is one. */
  const has = (id: string): number => mine.filter((y) => y === id).length;
  // Asked more than once of each thing, and finding who would lose one takes a share-out.
  const found = new Map<string, string | null>(), tons = armouryTons(), source = (id: string): string | null => { if (!found.has(id)) found.set(id, sourceOf(id)); return found.get(id)!; };
  const sourceOf = (id: string): string | null => (mine.filter((y) => y === id).length > used.filter((y) => y === id).length ? "their own" : all.includes(id) ? FROM.armoury : iss.stock[id] ? `${iss.stock[id]} in the armoury` : iss.free[id] ? `${iss.free[id]} in the locker` : givable(iss, m, id) > 0 ? `from ${loserOf(iss, S.crew, m, id, (crew) => issued(g, crew, tons))?.name ?? "the locker"}` : null);
  /** Whether the one they have, or the next they could have, is the ship's. */
  const ships = (id: string, on: boolean) => (on ? x.from[id] !== "own" : source(id) !== "their own");
  const opt = (id: string, text: string, on = false) => `<option value="${id}"${id && ships(id, on) ? ` class="ships"` : ""}${on ? " selected" : ""}>${esc(text)}</option>`;
  const wearing = (id: string | undefined) => (id && ships(id, true) ? ` class="ships"` : "");
  const kinds = (f: (t: Thing) => boolean) => [...THINGS.values()].filter(f), dm = (id: string) => withDM(m, id, kit.armour), plain = (id: string) => { const y = levelWith(m, id, kit.armour); return y.stat ? `${y.level}, ${y.stat}` : y.level; };
  // Armour they aren't trained for is only ever the player's to give, at its penalty (the user's, 27 December 2026).
  const suits = kinds((t) => t.kind === "armour" && (t.id === kit.armour || source(t.id) !== null)), arms = kinds((t) => ARMS.includes(t.kind) && source(t.id) !== null && !o.arms.includes(t.id));
  const packs = kinds((t) => t.id in MEDIKIT && (t.id === kit.medikit || source(t.id) !== null)), bombs = kinds((t) => t.kind === "grenades" && (!!kit.grenades[t.id] || source(t.id) !== null));
  const step = (what: string, id: string, n: number, more: boolean, less: boolean) => `<button type="button" class="small" data-kit-${what}="${id}" data-by="-1"${less ? "" : " disabled data-quiet"}>−</button> ${n} <button type="button" class="small" data-kit-${what}="${id}" data-by="1"${more ? "" : ` disabled data-quiet title="No more aboard"`}>+</button>`;
  return `<h2>Admin</h2><h3 class="top">${esc(m.name)}</h3>
    <p class="m">${esc(m.postName || "No role")}. Carrying ${kg(l.has)}${l.can === Infinity ? "" : ` of ${kg(l.can)}`}${l.over ? ` <span class="bad">Overloaded: DM−2 to everything bodily</span>` : ""}.</p>
    <h4>Skills</h4>${skillsHtml(m, kit.armour)}
    ${programsHtml(m, !!(g.ship.combat || g.ship.raid))}
    <h4>Armour</h4>
    <label class="row">Wears <select data-kit-armour${wearing(kit.armour)}>${opt("", "Nothing", !kit.armour)}${suits.map((t) => opt(t.id, `${t.name}: ${armourText(t.id)} (${t.id === kit.armour ? FROM[x.from[t.id]!] : source(t.id)})${wears(m, t.id) ? "" : `, not trained for it: DM${signed(suitDM(m, t.id))}`}`, t.id === kit.armour)).join("")}</select></label>
    ${kit.armour && !wears(m, kit.armour) ? `<p class="bad">They haven't the Vacc Suit skill it needs: DM${signed(suitDM(m, kit.armour))} to everything they do.</p>` : ""}
    <h4>Arms</h4>
    ${o.arms.length ? `<ul class="kit-arms">${kit.arms.map((c, i) => { const w = weaponOf(c.weapon), id = c.weapon, spare = kit.spare[id] ?? 0, bought = o.spare?.[id] ?? 0; return `<li><b>${named(x, id, esc(w.name))}</b> <span class="m">${esc(weaponText(id))} · skill ${dm(id)}${bulkMark(m, id, kit.armour)} · ${shipsOwn(FROM[x.from[id]!], x.from[id])}</span>
      <div>${i ? `<button type="button" class="small" data-kit-first="${id}" title="In hand as a fight begins">Draw first</button>` : `<span class="m">In hand</span>`}
      ${w.magazine && w.reload ? `<span class="m">Spare ${loadName(id)}s</span> ${step("mag", id, spare, givable(iss, m, magOf(id)) > 0 || has(magOf(id)) > bought, bought > 0)}` : ""}
      ${w.range && (c.sight || givable(iss, m, LASER_SIGHT) > 0 || has(LASER_SIGHT) > kit.arms.filter((y) => y.sight).length) ? `<label><input type="checkbox" data-kit-sight="${id}"${c.sight ? " checked" : ""}> Laser sight</label>` : ""}
      ${suppressible(id) && (c.quiet || givable(iss, m, SUPPRESSOR) > 0 || has(SUPPRESSOR) > kit.arms.filter((y) => y.quiet).length) ? `<label title="Its shots are heard no farther than a scuffle"><input type="checkbox" data-kit-quiet="${id}"${c.quiet ? " checked" : ""}> Suppressor</label>` : ""}
      <button type="button" class="small" data-kit-drop="${id}">Put back</button></div></li>`; }).join("")}</ul>` : `<p class="note">None: ${claws ? "what they were born or fitted with" : "fists"}.</p>`}
    ${claws ? `<p><b>${esc(weaponOf(claws).name)}</b> <span class="m">${esc(weaponText(claws))} · skill ${dm(claws)} · part of them, and used in close combat whatever gun they hold</span></p>` : ""}
    ${arms.length ? `<label class="row">Add <select data-kit-add>${opt("", "Choose…", true)}${ARMS.map((k) => { const of = arms.filter((t) => t.kind === k); return of.length ? `<optgroup label="${KIND_NAMES[k]}${aboardText(k)}">${of.map((t) => opt(t.id, `${t.name}: ${weaponText(t.id)}, skill ${plain(t.id)}${bulkText(m, t.id, kit.armour)} (${source(t.id)})`)).join("")}</optgroup>` : ""; }).join("")}</select></label>` : ""}
    ${bombs.length ? `<h4>Grenades</h4><ul class="kit-arms">${bombs.map((t) => `<li>${esc(t.name)} <span class="m">${esc(weaponText(t.id))}</span> <div>${step("bomb", t.id, kit.grenades[t.id] ?? 0, mine.filter((y) => y === t.id).length > (kit.grenades[t.id] ?? 0) || !!iss.stock[t.id] || givable(iss, m, t.id) > 0, !!kit.grenades[t.id])}</div></li>`).join("")}</ul>` : ""}
    ${packs.length ? `<label class="row">Medikit <select data-kit-medikit${wearing(kit.medikit)}>${opt("", "None", !kit.medikit)}${packs.map((t) => opt(t.id, `${t.name} (${t.id === kit.medikit ? FROM[x.from[t.id]!] : source(t.id)})`, t.id === kit.medikit)).join("")}</select></label>` : ""}
    ${kit.drugs || source(COMBAT_DRUGS) !== null ? `<label><input type="checkbox" data-kit-drugs${kit.drugs ? " checked" : ""}> Combat drugs <span class="m">(${kit.drugs ? shipsOwn(FROM[x.from[COMBAT_DRUGS]!], x.from[COMBAT_DRUGS]) : source(COMBAT_DRUGS)})</span></label>` : ""}
    ${kit.belt || source(GRAV_BELT) !== null ? `<label><input type="checkbox" data-kit-belt${kit.belt ? " checked" : ""}> Grav belt <span class="m">(${kit.belt ? shipsOwn(FROM[x.from[GRAV_BELT]!], x.from[GRAV_BELT]) : source(GRAV_BELT)}${skillNow(m, "Flyer", "grav") < 0 ? "; no Flyer skill, so clumsy in the air" : ""})</span></label>` : ""}
    ${mine.length ? `<p class="m">Their own: ${esc(listed(counted(mine)))}.</p>` : `<p class="m">They own no kit.</p>`}
    <p class="m">${cr(cash)} of their own to spend. ${buyer === m.name ? `They are the buyer in the shop. ${BACK}` : `<button type="button" class="small" data-kit-shop title="Set the shop to buy for them, with their money">Shop for them</button>`}</p>
    ${m.outfit ? `<p><button type="button" class="small" data-kit-auto title="Drop your choice: they have the best of what is left">As suits them</button></p>` : ""}`;
}

export function wireKit(b: HTMLElement, side: HTMLElement, g: GameState, here: World | null): void {
  const panel = b.querySelector<HTMLElement>(`[data-otab-panel="kit"]`)!;
  const crewNow = (next: CrewMember[]) => { S.crew = next; writeCrew(g.ship.crewSeed, next); show("admin"); };
  const bare = ({ outfit: _o, ...m }: CrewMember): CrewMember => m;
  panel.addEventListener("click", (e) => {
    const el = e.target as HTMLElement, btn = el.closest("button"), d = btn?.dataset;
    if (btn && !btn.disabled && d) {
      const now = S.game!, shop = shopAt(now, here, S.universe, S.crew), one = buyer ? S.crew.find((m) => m.name === buyer && !m.dead) : undefined;
      if (d.kitBuy) { if (written(one ? buyOwn(now, S.crew, one, shop, d.kitBuy, Number(d.n)) : buyKit(now, shop, d.kitBuy, Number(d.n)))) show("admin"); return; }
      if (d.kitSell) { if (written(one ? sellOwn(now, S.crew, one, shop, d.kitSell) : sellKit(now, shop, S.crew, d.kitSell))) show("admin"); return; }
      if (d.kitShip !== undefined) { buyer = ""; show("admin"); return; }
      if (d.kitReset !== undefined) {
        // It drops what the player picked, so it asks first (the user's, 27 December 2026).
        const picked = S.crew.filter((m) => m.outfit && !m.dead).map((m) => m.name);
        if (picked.length && !confirm(`Share out the best aboard?\n\nThis drops the kit you chose for ${andList(picked)}: everybody picks again, marines first.`)) return;
        crewNow(S.crew.map(bare)); return;
      }
    }
    const sect = el.closest("tr.sect")?.closest<HTMLElement>("tbody[data-kit-sect]");
    if (sect) {
      const name = sect.dataset.kitSect!, now = !shut.delete(name);
      if (now) shut.add(name);
      sect.classList.toggle("shut", now);
      sect.querySelector("button")!.setAttribute("aria-expanded", String(!now));
      return;
    }
    const row = el.closest<HTMLElement>("tr[data-kit-who]");
    if (!row) return;
    who = row.dataset.kitWho!;
    for (const r of panel.querySelectorAll("tr[data-kit-who]")) r.classList.toggle("on", r === row);
    kitSide(side, g);
    // The shop's Skill column is theirs too, unless somebody else is buying.
    const m = S.crew.find((x) => x.name === (buyer || who) && !x.dead);
    if (!m) return;
    const armour = issued(g).of.get(m)?.kit.armour;
    for (const c of panel.querySelectorAll<HTMLElement>("[data-kit-skill]")) c.innerHTML = skillCell(m, c.dataset.kitSkill!, armour);
    for (const h of panel.querySelectorAll("[data-kit-reader]")) h.textContent = m.name;
  });
  panel.addEventListener("change", (e) => { const el = e.target as HTMLInputElement; if (el.dataset.kitHandy !== undefined) { handy = el.checked; show("admin"); } else if (el.dataset.kitPlace !== undefined) { forShips = el.value === "aboard"; show("admin"); } else if (el.dataset.kitBuyer !== undefined) { buyer = el.value; if (buyer) who = buyer; show("admin"); } });
  for (const x of panel.querySelectorAll<HTMLDetailsElement>("details[data-kit-kind]")) x.addEventListener("toggle", () => { const k = x.dataset.kitKind as Kind; if (x.open) open.add(k); else open.delete(k); });
  // A change to one of them starts from what they have now, whoever chose it.
  const change = (f: (o: Outfit) => Outfit) => { const m = S.crew.find((x) => x.name === who && !x.dead), x = m && issued(g).of.get(m); if (x) crewNow(S.crew.map((y) => (y === m ? { ...y, outfit: f(outfitOf(x)) } : y))); };
  const bump = (r: Record<string, number> | undefined, id: string, by: number): Record<string, number> => ({ ...r, [id]: Math.max(0, (r?.[id] ?? 0) + by) });
  side.addEventListener("change", (e) => {
    const el = e.target as HTMLSelectElement & HTMLInputElement, d = el.dataset, v = el.value;
    if (d.kitProgram) crewNow(S.crew.map((y) => (y.name === who && !y.dead ? setRunning(y, d.kitProgram!, el.checked) : y)));
    else if (d.kitArmour !== undefined) change(({ armour: _a, ...o }) => (v ? withOne(o, v) : o));
    else if (d.kitAdd !== undefined && v) change((o) => withOne(o, v));
    else if (d.kitMedikit !== undefined) change(({ medikit: _m, ...o }) => (v ? withOne(o, v) : o));
    else if (d.kitBelt !== undefined) change(({ belt: _b, ...o }) => (el.checked ? { ...o, belt: true } : o));
    else if (d.kitDrugs !== undefined) change(({ drugs: _d, ...o }) => (el.checked ? { ...o, drugs: true } : o));
    else if (d.kitQuiet) change((o) => ({ ...o, quiet: el.checked ? [...(o.quiet ?? []), d.kitQuiet!] : (o.quiet ?? []).filter((x) => x !== d.kitQuiet) }));
    else if (d.kitSight) change((o) => ({ ...o, sights: el.checked ? [...(o.sights ?? []), d.kitSight!] : (o.sights ?? []).filter((x) => x !== d.kitSight) }));
  });
  side.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest("button"), d = btn?.dataset;
    if (!btn || btn.disabled || !d) return;
    if (d.kitShop !== undefined) { buyer = who; show("admin"); }
    else if (d.kitShip !== undefined) { buyer = ""; show("admin"); }
    else if (d.kitFirst) change((o) => ({ ...o, arms: [d.kitFirst!, ...o.arms.filter((x) => x !== d.kitFirst)] }));
    else if (d.kitDrop) change((o) => ({ ...o, arms: o.arms.filter((x) => x !== d.kitDrop) }));
    else if (d.kitMag) change((o) => ({ ...o, spare: bump(o.spare, d.kitMag!, Number(d.by)) }));
    else if (d.kitBomb) change((o) => ({ ...o, grenades: bump(o.grenades, d.kitBomb!, Number(d.by)) }));
    else if (d.kitAuto !== undefined) crewNow(S.crew.map((m) => (m.name === who ? bare(m) : m)));
  });
}
