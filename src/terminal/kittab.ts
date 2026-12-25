/** Admin's Kit tab: what each of the crew goes out with on foot, the ship's locker, and buying and selling for it (shared/ground/locker.ts). */
import type { CrewMember, Outfit } from "../shared/crew";
import type { GameState } from "../shared/game";
import { armouryTons, bannedAt, buyKit, buyOwn, issue, served, outfitOf, ownCash, priceAt, saleAt, sellKit, sellOwn, shopAt, type Issue, type Issued, type Source } from "../shared/ground/locker";
import { counted, KIND_NAMES, LASER_SIGHT, listed, lockerItem, magOf, owned, SUPPRESSOR, suppressible, THINGS, type Kind, type Thing } from "../shared/ground/things";
import { ARMOURY_CREW_A_TON, ARMOURY_MARINES_A_TON, armoury, armouryStock, armourOf, canCarry, COMBAT_DRUGS, diceText, GRAV_BELT, MEDIKIT, weaponOf, weightOf, type Kit } from "../shared/ground/kit";
import { skillWith, wears } from "../shared/ground/people";
import { writeCrew } from "../shared/crewstore";
import { physOf } from "../shared/injury";
import { SHIP } from "../shared/ship";
import { cr, esc, signed } from "../shared/text";
import type { World } from "../shared/universe";
import { actButton } from "./html";
import { skillOf } from "../shared/skills";
import { S } from "./session";
import { show, written } from "./shell";

/** Whose kit is open beside the page, by name; and which kinds of goods are folded out. */
let who = "";
const open = new Set<Kind>(["guns"]);
/** Only what can be bought or is aboard. */
let handy = true;
/** Who is buying: "" for the ship, for her locker, or one of the crew by name, for themselves. */
let buyer = "";

/** The mark on whatever somebody has that is the ship's, not theirs (the user's, 25 December 2026): from her locker or her armoury. */
const SHIPS = "🚀";
const FROM: Readonly<Record<Source, string>> = { own: "their own", armoury: `${SHIPS} armoury`, locker: `${SHIPS} ship's locker` };
const kg = (n: number): string => `${Math.round(n * 10) / 10} kg`;
/** "3D−3, 10 m, Auto 2" */
export function weaponText(id: string): string {
  const w = weaponOf(id), t = w.traits;
  return [w.damage ? diceText(w.damage) : "no damage", w.range ? `${w.range} m` : "close", t.auto ? `Auto ${t.auto}` : "", t.ap ? `AP ${t.ap}` : "", t.blast ? `Blast ${t.blast}` : "", t.stun ? "Stun" : "", t.zeroG ? "Zero-G" : "", t.scope ? "Scope" : "", t.veryBulky ? "Very Bulky" : t.bulky ? "Bulky" : ""].filter(Boolean).join(", ");
}
const armourText = (id: string): string => { const a = armourOf(id)!; return `Protection ${a.protection}${a.vsLaser !== undefined ? ` (${a.vsLaser} against lasers)` : ""}${a.needs !== undefined ? `, needs Vacc Suit ${a.needs}` : ""}`; };
const thingText = (t: Thing): string => (t.kind === "gear" ? t.stats : t.kind === "armour" ? armourText(t.id) : t.kind === "other" ? (t.id in MEDIKIT ? `First aid DM${signed(MEDIKIT[t.id]!)}` : t.id === GRAV_BELT ? "Flies: 100 km/h in a fight, for four hours. Out of doors only; needs Flyer (grav)" : t.id === COMBAT_DRUGS ? "Initiative DM+4, a free Reaction, 2 off all damage, for ten minutes" : "DM+1 to aimed shots under 50 m") : weaponText(t.id));
const nameOf = (id: string): string => lockerItem(id)?.name ?? id;

const mark = (x: Issued, id: string | undefined): string => { const f = id && x.from[id]; return f && f !== "own" ? `&nbsp;<span class="ships" title="The ship's, from the ${f === "armoury" ? "armoury" : "locker"}">${SHIPS}</span>` : ""; };
/** What they carry, as a line of the table. */
function kitLine(x: Issued): string {
  const { kit } = x, spare = (id: string) => (kit.spare[id] ? ` (${kit.spare[id]} spare${x.from[id] === "own" ? mark(x, magOf(id)) : ""})` : "");
  return [...kit.arms.map((c) => `${esc(nameOf(c.weapon))}${mark(x, c.weapon)}${c.sight || c.quiet ? ` (${[c.sight ? "sight" : "", c.quiet ? "suppressor" : ""].filter(Boolean).join(", ")})` : ""}${spare(c.weapon)}`), ...Object.entries(kit.grenades).map(([id, n]) => `${n} × ${esc(nameOf(id))}${mark(x, id)}`), kit.medikit ? `${esc(nameOf(kit.medikit))}${mark(x, kit.medikit)}` : "", kit.drugs ? `${esc(nameOf(COMBAT_DRUGS))}${mark(x, COMBAT_DRUGS)}` : "", kit.belt ? `${esc(nameOf(GRAV_BELT))}${mark(x, GRAV_BELT)}` : ""].filter(Boolean).join(", ") || "unarmed";
}
const loadOf = (m: CrewMember, kit: Kit) => { const has = weightOf(kit), can = canCarry(physOf(m), m); return { has, can, over: has > can }; };

export function kitHtml(g: GameState, here: World | null): string {
  const iss = issue(g.ship.locker, S.crew), shop = shopAt(g, here), tons = armouryTons(), living = S.crew.filter((m) => !m.dead), one = living.find((m) => m.name === buyer);
  if (!one) buyer = "";
  const rows = living.map((m) => {
    const x = iss.of.get(m)!, l = loadOf(m, x.kit), arm = x.kit.arms[0]?.weapon;
    return `<tr data-kit-who="${esc(m.name)}"${m.name === who ? ` class="on"` : ""}><td class="who">${esc(m.name)}<span class="m">${esc(m.postName || "no role")}</span></td>
      <td>${esc(x.kit.armour ? nameOf(x.kit.armour) : "None")}${mark(x, x.kit.armour)}</td><td>${kitLine(x)}</td>
      <td class="num">${arm ? signed(skillWith(m, arm)) : ""}</td><td class="num${l.over ? " bad" : ""}" title="They can carry ${kg(l.can)} without penalty">${kg(l.has)}</td><td class="num">${cr(ownCash(g, m))}</td><td class="m">${x.auto ? "as suits them" : "chosen"}</td></tr>`;
  }).join("");
  // The table is the buyer's: what the ship holds, or what they own themselves.
  const money = one ? ownCash(g, one) : g.ship.credits, has = one ? counted(owned(one)) : g.ship.locker ?? {}, count = (id: string) => has[id] ?? 0, free = (id: string) => (one ? count(id) : iss.loose[id] ?? 0);
  const several = Math.min(6, living.length);
  const line = (id: string, name: string, tl: string, text: string) => {
    const p = priceAt(shop, id), s = saleAt(shop, id), n = count(id), left = free(id);
    const buy = (k: number) => actButton({ label: k === 1 ? "Buy" : `Buy ${k}`, data: `data-kit-buy="${id}" data-n="${k}"`, why: p.why ?? (p.cost * k > money ? `${one ? `${one.name} has` : "The account holds"} ${cr(money)}` : null), title: cr(p.cost * k) }, true, true);
    return `<tr><td>${esc(name)}<span class="m">${esc(text)}</span></td><td class="num">${tl}</td><td class="num">${cr(p.cost)}${bannedAt(shop, id) && !shop.why ? ` <span class="bad" title="Banned here at Law Level ${lockerItem(id)!.ban} and up">banned</span>` : ""}</td>
      <td class="num">${n ? `${n}${left < n ? ` <span class="m">${left} not given out</span>` : ""}` : ""}</td>
      <td class="num"><div class="crew-acts">${buy(1)}${one || several < 2 ? "" : buy(several)}${n ? actButton({ label: "Sell", data: `data-kit-sell="${id}"`, why: s.why ?? (left ? null : "Every one is in the kit you chose for somebody"), title: cr(s.each) }, true, true) : ""}</div></td></tr>`;
  };
  const kinds = (Object.keys(KIND_NAMES) as Kind[]).map((k) => {
    const all = [...THINGS.values()].filter((t) => t.kind === k), some = handy ? all.filter((t) => !priceAt(shop, t.id).why || count(t.id) || count(magOf(t.id))) : all;
    if (!some.length) return "";
    return `<details data-kit-kind="${k}"${open.has(k) ? " open" : ""}><summary>${KIND_NAMES[k]} <span class="m">${some.length}${some.length < all.length ? ` of ${all.length}` : ""}</span></summary>
      <table class="crew kit-shop"><tr><th></th><th class="num">TL</th><th class="num">Price</th><th class="num">${one ? "Theirs" : "Aboard"}</th><th></th></tr>
      ${some.map((t) => line(t.id, t.name, String(t.tl), `${thingText(t)}${t.kg ? `, ${kg(t.kg)}` : ""}`) + (t.mag !== undefined ? line(magOf(t.id), `${t.name} magazine`, "", `${weaponOf(t.id).magazine} shots`) : "")).join("")}</table></details>`;
  }).join("");
  return `<h3 class="top">Kit for going out on foot</h3>
    <table class="crew kit-crew"><tr><th>Name</th><th>Wears</th><th>Carries</th><th class="num">Skill</th><th class="num">Weight</th><th class="num" title="What they have of their own to spend, apart from anything in the ship's account">Own cash</th><th></th></tr>${rows}</table>
    ${living.some((m) => m.outfit) ? `<p>${actButton({ label: "Share out the best aboard", data: "data-kit-reset", title: "Your choices are dropped, and the best fighters choose first, from their own things and the ship's" })}</p>` : ""}
    <p class="m">${SHIPS} marks the ship's own kit in use; the rest is theirs. Those you haven't chosen for have the best of what is aboard, the best fighters first.${tons ? "" : " She has no armoury."}</p>
    ${tons ? armouryHtml(tons, iss) : ""}
    <h3>The ship's locker</h3>
    <label class="row">Buying for <select data-kit-buyer><option value="">The ship's locker (${cr(g.ship.credits)} in the account)</option>${living.map((m) => `<option value="${esc(m.name)}"${m === one ? " selected" : ""}>${esc(m.name)} (${cr(ownCash(g, m))} of their own)</option>`).join("")}</select></label>
    <p class="note">${shop.why ? esc(shop.why) : `${esc(shop.name)}: Tech Level ${shop.tl}, ${shop.base ? "no law" : `Law Level ${shop.law}`}${shop.black ? ", and we have a black market contact, who asks double for what is banned" : ""}. What is sold fetches half its price.`}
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
  const iss = issue(g.ship.locker, S.crew), living = S.crew.filter((m) => !m.dead), m = living.find((x) => x.name === who) ?? living[0];
  if (!m) { side.innerHTML = `<h2>Admin</h2><p class="note">Nobody aboard.</p>`; return; }
  who = m.name;
  side.innerHTML = memberHtml(m, iss, ownCash(g, m));
}
function memberHtml(m: CrewMember, iss: Issue, cash: number): string {
  const x = iss.of.get(m)!, { kit } = x, l = loadOf(m, kit), o = outfitOf(x), mine = owned(m), all = served(S.crew.filter((y) => !y.dead), SHIP.tl, armouryTons()).get(m) ?? [];
  const used = [kit.armour, kit.medikit, ...o.arms].filter((id): id is string => !!id && x.from[id] === "own");
  /** Where another of a thing would come from, if there is one. */
  const source = (id: string): string | null => (mine.filter((y) => y === id).length > used.filter((y) => y === id).length ? "their own" : all.includes(id) ? FROM.armoury : iss.stock[id] ? `${SHIPS} ${iss.stock[id]} in the armoury` : iss.free[id] ? `${SHIPS} ${iss.free[id]} in the locker` : null);
  const opt = (id: string, text: string, on = false) => `<option value="${id}"${on ? " selected" : ""}>${esc(text)}</option>`;
  const kinds = (f: (t: Thing) => boolean) => [...THINGS.values()].filter(f), dm = (id: string) => signed(skillWith(m, id));
  const suits = kinds((t) => t.kind === "armour" && (t.id === kit.armour || source(t.id) !== null)), arms = kinds((t) => ["guns", "heavy", "blades"].includes(t.kind) && source(t.id) !== null && !o.arms.includes(t.id));
  const packs = kinds((t) => t.id in MEDIKIT && (t.id === kit.medikit || source(t.id) !== null)), bombs = kinds((t) => t.kind === "grenades" && (!!kit.grenades[t.id] || source(t.id) !== null));
  const step = (what: string, id: string, n: number, more: boolean, less: boolean) => `<button type="button" class="small" data-kit-${what}="${id}" data-by="-1"${less ? "" : " disabled data-quiet"}>−</button> ${n} <button type="button" class="small" data-kit-${what}="${id}" data-by="1"${more ? "" : ` disabled data-quiet title="No more aboard"`}>+</button>`;
  return `<h2>Admin</h2><h3 class="top">${esc(m.name)}</h3>
    <p class="m">${esc(m.postName || "No role")}. Carrying ${kg(l.has)} of ${kg(l.can)}${l.over ? ` <span class="bad">Overloaded: DM−2 to everything bodily</span>` : ""}.</p>
    <label class="row">Wears <select data-kit-armour>${opt("", "Nothing", !kit.armour)}${suits.map((t) => opt(t.id, `${t.name}: ${armourText(t.id)} (${t.id === kit.armour ? FROM[x.from[t.id]!] : source(t.id)})${wears(m, t.id) ? "" : ", not trained for it"}`, t.id === kit.armour)).join("")}</select></label>
    ${kit.armour && !wears(m, kit.armour) ? `<p class="bad">They haven't the Vacc Suit skill it needs: a penalty to everything they do.</p>` : ""}
    <h4>Arms</h4>
    ${o.arms.length ? `<ul class="kit-arms">${kit.arms.map((c, i) => { const w = weaponOf(c.weapon), id = c.weapon, spare = kit.spare[id] ?? 0, bought = o.spare?.[id] ?? 0; return `<li><b>${esc(w.name)}</b> <span class="m">${esc(weaponText(id))} · skill ${dm(id)} · ${FROM[x.from[id]!]}</span>
      <div>${i ? `<button type="button" class="small" data-kit-first="${id}" title="In hand as a fight begins">Draw first</button>` : `<span class="m">In hand</span>`}
      ${w.magazine && w.reload ? `<span class="m">Spare magazines</span> ${step("mag", id, spare, !!iss.free[magOf(id)], bought > 0)}` : ""}
      ${w.range && (c.sight || iss.free[LASER_SIGHT]) ? `<label><input type="checkbox" data-kit-sight="${id}"${c.sight ? " checked" : ""}> Laser sight</label>` : ""}
      ${suppressible(id) && (c.quiet || iss.free[SUPPRESSOR]) ? `<label title="Its shots are heard no farther than a scuffle"><input type="checkbox" data-kit-quiet="${id}"${c.quiet ? " checked" : ""}> Suppressor</label>` : ""}
      <button type="button" class="small" data-kit-drop="${id}">Put back</button></div></li>`; }).join("")}</ul>` : `<p class="note">None: fists.</p>`}
    ${arms.length ? `<label class="row">Add <select data-kit-add>${opt("", "Choose…", true)}${arms.map((t) => opt(t.id, `${t.name}: ${weaponText(t.id)}, skill ${dm(t.id)} (${source(t.id)})`)).join("")}</select></label>` : ""}
    ${bombs.length ? `<h4>Grenades</h4><ul class="kit-arms">${bombs.map((t) => `<li>${esc(t.name)} <span class="m">${esc(weaponText(t.id))}</span> <div>${step("bomb", t.id, kit.grenades[t.id] ?? 0, mine.filter((y) => y === t.id).length > (kit.grenades[t.id] ?? 0) || !!iss.stock[t.id] || !!iss.free[t.id], !!kit.grenades[t.id])}</div></li>`).join("")}</ul>` : ""}
    ${packs.length ? `<label class="row">Medikit <select data-kit-medikit>${opt("", "None", !kit.medikit)}${packs.map((t) => opt(t.id, `${t.name} (${t.id === kit.medikit ? FROM[x.from[t.id]!] : source(t.id)})`, t.id === kit.medikit)).join("")}</select></label>` : ""}
    ${kit.drugs || source(COMBAT_DRUGS) !== null ? `<label><input type="checkbox" data-kit-drugs${kit.drugs ? " checked" : ""}> Combat drugs <span class="m">(${kit.drugs ? FROM[x.from[COMBAT_DRUGS]!] : source(COMBAT_DRUGS)})</span></label>` : ""}
    ${kit.belt || source(GRAV_BELT) !== null ? `<label><input type="checkbox" data-kit-belt${kit.belt ? " checked" : ""}> Grav belt <span class="m">(${kit.belt ? FROM[x.from[GRAV_BELT]!] : source(GRAV_BELT)}${skillOf(m, "Flyer", "grav") < 0 ? "; no Flyer skill, so clumsy in the air" : ""})</span></label>` : ""}
    ${mine.length ? `<p class="m">Their own: ${esc(listed(counted(mine)))}.</p>` : `<p class="m">They own no kit.</p>`}
    <p class="m">${cr(cash)} of their own to spend. ${buyer === m.name ? "They are the buyer in the shop." : `<button type="button" class="small" data-kit-shop title="Set the shop to buy for them, with their money">Shop for them</button>`}</p>
    ${m.outfit ? `<p><button type="button" class="small" data-kit-auto title="Drop your choice: they have the best of what is left">As suits them</button></p>` : ""}`;
}

export function wireKit(b: HTMLElement, side: HTMLElement, g: GameState, here: World | null): void {
  const panel = b.querySelector<HTMLElement>(`[data-otab-panel="kit"]`)!;
  const crewNow = (next: CrewMember[]) => { S.crew = next; writeCrew(g.ship.crewSeed, next); show("admin"); };
  const bare = ({ outfit: _o, ...m }: CrewMember): CrewMember => m;
  panel.addEventListener("click", (e) => {
    const el = e.target as HTMLElement, btn = el.closest("button"), d = btn?.dataset;
    if (btn && !btn.disabled && d) {
      const now = S.game!, shop = shopAt(now, here), one = buyer ? S.crew.find((m) => m.name === buyer && !m.dead) : undefined;
      if (d.kitBuy) { if (written(one ? buyOwn(now, S.crew, one, shop, d.kitBuy, Number(d.n)) : buyKit(now, shop, d.kitBuy, Number(d.n)))) show("admin"); return; }
      if (d.kitSell) { if (written(one ? sellOwn(now, S.crew, one, shop, d.kitSell) : sellKit(now, shop, S.crew, d.kitSell))) show("admin"); return; }
      if (d.kitReset !== undefined) { crewNow(S.crew.map(bare)); return; }
    }
    const row = el.closest<HTMLElement>("tr[data-kit-who]");
    if (!row) return;
    who = row.dataset.kitWho!;
    for (const r of panel.querySelectorAll("tr[data-kit-who]")) r.classList.toggle("on", r === row);
    kitSide(side, g);
  });
  panel.addEventListener("change", (e) => { const el = e.target as HTMLInputElement; if (el.dataset.kitHandy !== undefined) { handy = el.checked; show("admin"); } else if (el.dataset.kitBuyer !== undefined) { buyer = el.value; show("admin"); } });
  for (const x of panel.querySelectorAll<HTMLDetailsElement>("details[data-kit-kind]")) x.addEventListener("toggle", () => { const k = x.dataset.kitKind as Kind; if (x.open) open.add(k); else open.delete(k); });
  // A change to one of them starts from what they have now, whoever chose it.
  const change = (f: (o: Outfit) => Outfit) => { const m = S.crew.find((x) => x.name === who && !x.dead), x = m && issue(g.ship.locker, S.crew).of.get(m); if (x) crewNow(S.crew.map((y) => (y === m ? { ...y, outfit: f(outfitOf(x)) } : y))); };
  const bump = (r: Record<string, number> | undefined, id: string, by: number): Record<string, number> => ({ ...r, [id]: Math.max(0, (r?.[id] ?? 0) + by) });
  side.addEventListener("change", (e) => {
    const el = e.target as HTMLSelectElement & HTMLInputElement, d = el.dataset, v = el.value;
    if (d.kitArmour !== undefined) change(({ armour: _a, ...o }) => (v ? { ...o, armour: v } : o));
    else if (d.kitAdd !== undefined && v) change((o) => ({ ...o, arms: [...o.arms, v] }));
    else if (d.kitMedikit !== undefined) change(({ medikit: _m, ...o }) => (v ? { ...o, medikit: v } : o));
    else if (d.kitBelt !== undefined) change(({ belt: _b, ...o }) => (el.checked ? { ...o, belt: true } : o));
    else if (d.kitDrugs !== undefined) change(({ drugs: _d, ...o }) => (el.checked ? { ...o, drugs: true } : o));
    else if (d.kitQuiet) change((o) => ({ ...o, quiet: el.checked ? [...(o.quiet ?? []), d.kitQuiet!] : (o.quiet ?? []).filter((x) => x !== d.kitQuiet) }));
    else if (d.kitSight) change((o) => ({ ...o, sights: el.checked ? [...(o.sights ?? []), d.kitSight!] : (o.sights ?? []).filter((x) => x !== d.kitSight) }));
  });
  side.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest("button"), d = btn?.dataset;
    if (!btn || btn.disabled || !d) return;
    if (d.kitShop !== undefined) { buyer = who; show("admin"); }
    else if (d.kitFirst) change((o) => ({ ...o, arms: [d.kitFirst!, ...o.arms.filter((x) => x !== d.kitFirst)] }));
    else if (d.kitDrop) change((o) => ({ ...o, arms: o.arms.filter((x) => x !== d.kitDrop) }));
    else if (d.kitMag) change((o) => ({ ...o, spare: bump(o.spare, d.kitMag!, Number(d.by)) }));
    else if (d.kitBomb) change((o) => ({ ...o, grenades: bump(o.grenades, d.kitBomb!, Number(d.by)) }));
    else if (d.kitAuto !== undefined) crewNow(S.crew.map((m) => (m.name === who ? bare(m) : m)));
  });
}
