/**
 * Ports in orbit and on the ground with a plan of their own each time, by the seed (the user's, 28 December 2026). How big one
 * is goes by its class, from High Guard's table of what each must have (p69), a long way from to scale. The one plan each class
 * had before is in places.ts, and still comes up now and then.
 */
import { along, long, wing, type Laid, type Want } from "./buildings";
import { CRATES, HULL, shipSize } from "./build";
import { CONTAINER, roomFor, tried, type Built, type Rect, type Site } from "./layout";

/** The ports' classes; and how much each has of what a port has: berths and shops, by its class. */
export type PortClass = "A" | "B" | "C" | "D" | "E" | "X";
export const PORT: Readonly<Record<"A" | "B" | "C" | "D", { berths: number; shops: number }>> = { A: { berths: 5, shops: 8 }, B: { berths: 4, shops: 6 }, C: { berths: 3, shops: 4 }, D: { berths: 1, shops: 1 } };
const HOSTEL = "lounge:the Travellers' Aid Society's hostel", BUNK = "bed:a hostel room";
const shopsOf = (n: number, w: number): Want[] => Array.from({ length: n }, () => ["shop", w] as const);

/** In orbit: the bays along one side of the concourse, or either side of a pier out from it. */
export function orbital(cls: "A" | "B" | "C" | "D", seed: number): Built {
  return tried(`highport${cls}`, seed, (s) => {
    const { berths, shops } = PORT[cls], grand = cls === "A" || cls === "B", pier = berths > 1 && s.random() < 0.5, bays: [number, number, number][] = [], tick = (n: number) => (n % 2 ? "'" : "");
    const rooms = s.shuffled<Want>([...shopsOf(shops, 6), ["store:the port store", 6], ["medical", 6], ...(grand ? [[HOSTEL, 9] as const] : [])]), ends = s.shuffled(["security", "mess"]);
    /** A bay behind its airlock, off the customs hall at x, y: below it or above. */
    const bay = (n: number, x: number, y: number, down: boolean) => { const Y = (at: number, h: number) => (down ? y + at : y - at - h); s.paint(0, `lock${tick(n)}`, x + 4, Y(0, 2), 3, 2).paint(0, `dock${tick(n)}`, x, Y(2, 6), 10, 6); bays.push([0, x + 5, Y(5, 1)]); };
    let laid: Laid[], up: [number, number], down: [number, number];
    if (pier) {
      const wide = s.int(9, 11), side = Math.ceil(berths / 2), high = Math.max(long(rooms), 14) + s.int(0, 3), y = s.int(4, high - 10), out = side * 11 + s.int(0, 3);
      s.paint(0, "concourse", 0, 0, wide, high).paint(0, "customs", wide, y, out, 6);
      laid = along(s, 0, rooms, 0, 0, high, { down: true, side: -1, deep: 7 });
      s.paint(0, ends[0]!, 0, -6, wide, 6).paint(0, ends[1]!, 0, high, wide, 6);
      for (let n = 0; n < berths; n++) bay(n, wide + out - side * 11 + (n >> 1) * 11, n % 2 ? y : y + 6, n % 2 === 0);
      up = [wide >> 1, 3]; down = [wide >> 1, high - 4];
    } else {
      const wide = s.int(7, 9), len = Math.max(berths * 11, long(rooms)) + s.int(0, 5), off = s.int(0, len - berths * 11);
      s.paint(0, "concourse", 0, 0, len, wide).paint(0, "customs", off, wide, berths * 11 - 1, 6);
      laid = along(s, 0, rooms, 0, 0, len, { side: -1, deep: 7 });
      s.paint(0, ends[0]!, -6, 0, 6, wide).paint(0, ends[1]!, len, 0, 6, wide);
      for (let n = 0; n < berths; n++) bay(n, off + n * 11, wide + 6, true);
      up = [3, wide >> 1]; down = [len - 4, wide >> 1];
    }
    const inn = laid.find((r) => r.part === HOSTEL);
    if (inn) for (let n = 0; n < 2; n++) { const half = (pier ? inn.h : inn.w) >> 1; if (pier) s.paint(0, BUNK + tick(n), inn.x - 4, inn.y + n * half, 4, half); else s.paint(0, BUNK + tick(n), inn.x + n * half, inn.y - 4, half, 4); }
    // The deck over it, for those who run the port; and the one under it, for its works.
    const office: Want = ["office", 6, 5, 6], kinds = ["one", "one", "tee"] as const;
    s.stairs(0, ...up, 1, "lift").stairs(0, ...down, 2, "lift");
    wing(s, 1, [["control:traffic control", 11, 6, 8], ["office:the port warden's office", 7, 5, 6], office, ...(cls === "D" ? [] : [office, ["lounge:the officers' mess", 8, 5, 6] as const]), ...(grand ? [office, office] : [])], up, s.pick(kinds));
    wing(s, 2, [["power", 13, 8, 10], ["workshop:life support", 9, 5, 7], ["warehouse:the fuel store", 10, 6, 8], ["warehouse", 10, 7, 9], ...(cls === "D" ? [] : [["hangar:the repair yard", grand ? 18 : 12, 11, 14] as const])], down, s.pick(kinds));
    s.second(0, 1, up, "lift").second(0, 2, down, "lift");
    return s.make(`A highport, class ${cls}`, ["The concourse", "The upper deck", "The works"], "concourse-shop+ concourse-store concourse-customs+ customs-lock! lock-dock! concourse-security concourse-medical concourse-mess~ concourse-lounge+ lounge-bed hall-lounge hall-control! hall-office hall-power! hall-warehouse+ hall-workshop hall-hangar+ warehouse-hangar", { ways: bays, goals: ["control:traffic control", "power"], up: [1], aboard: true });
  });
}

/** Our ship down on a pad, the way in beside her. */
function berth(s: Site, r: Rect, tons: number): [number, number, number] {
  const [sw, sl] = shipSize(tons), x = r.x + ((r.w - sl) >> 1), y = r.y + ((r.h - sw) >> 1);
  s.put(0, HULL, x, y, sl, sw);
  return [0, Math.min(r.x + r.w - 2, x + sl + 2), y + (sw >> 1)];
}
/** On the ground: our ship on one of its pads, the terminal between them and the town, and its works wherever they were put. */
export function landing(cls: PortClass, seed: number, tons: number): Built {
  return tried(`downport${cls}`, seed, (s) => {
    if (cls === "E" || cls === "X") {
      // E: a marked bit of bedrock. X: not even that.
      const W = s.int(50, 60), H = s.int(34, 42), pad: Rect = { x: s.int(4, W - 46), y: s.int(4, H - 26), w: 30, h: 22 }, had: Rect[] = [pad], E = cls === "E", within: Rect = { x: 2, y: 2, w: W - 4, h: H - 4 };
      const huts: [string, number, number, boolean][] = E ? [["store:the beacon hut", 6, 5, true], ["office:the port officer's hut", 6, 5, true], ["store:a traders' store", 7, 6, false], ["bed:a bunkhouse", 9, 6, false], ["workshop:a tool shed", 6, 5, false]] : [["store:an old survey hut", 6, 5, true], ["store:a prospector's cache", 5, 4, false]];
      s.paint(0, "rocks", 0, 0, W, H).paint(0, E ? "pad:the bare rock they call a port" : "dust:a clearing among the rocks", pad.x, pad.y, pad.w, pad.h);
      for (const [part, w, h, must] of huts) { if (!must && s.random() < 0.5) continue; const r = roomFor(s, had, within, w, h); if (r) s.paint(0, part, r.x, r.y, w, h); else if (must) throw new Error("no room for it"); }
      if (!E) { const r = roomFor(s, had, within, 5, 3, 1); if (r) s.put(0, CONTAINER, r.x, r.y, 2, 1).put(0, CRATES, r.x + 3, r.y).put(0, CRATES, r.x + 4, r.y + 2); }
      const way = berth(s, pad, tons), far = pad.x + 15 < W / 2 ? W - 3 : 2;
      return s.make(E ? "A downport, class E" : "No port, class X", ["On the surface"], "rocks-store rocks-office rocks-bed rocks-workshop", { ways: [way, [0, far, H - 3], [0, far, 2]], goals: E ? ["store:the beacon hut", "office:the port officer's hut"] : ["store:an old survey hut", "dust:a clearing among the rocks"], sky: true });
    }
    const { berths, shops } = PORT[cls], pads = Math.min(2, Math.ceil(berths / 2)), goods = s.shuffled<Want>([...shopsOf(shops, 5), ["mess", 7]]), A = s.int(38, 46), T = Math.max(pads * 20 + 3, long(goods) + 6, 24) + s.int(0, 5), wide = s.int(5, 7), high = T - 6, hall = A + 6, sell = hall + wide, town = s.int(16, 22), W = sell + 8 + town, works = cls === "D" ? 9 : 14;
    // From left to right: the pads, the apron, the terminal along it, and the town's street beyond; the works along the foot of it all.
    s.paint(0, "dust:the apron", 0, 0, W, T + works).paint(0, "street:the way to the town", A, 0, W - A, T);
    const down = Array.from({ length: pads }, (_, n): Rect => ({ x: s.int(2, A - 33), y: 2 + n * 20 + (n ? 0 : s.int(0, 1)), w: 28, h: 18 })), had: Rect[] = [...down, { x: A, y: 0, w: W - A, h: T }];
    down.forEach((r, n) => s.paint(0, `pad:landing pad ${n + 1}`, r.x, r.y, r.w, r.h));
    along(s, 0, s.shuffled<Want>([["security", 5], ["customs", 8], ["medical", 5]]), A, 3, high, { down: true, side: 1, deep: 6 });
    s.paint(0, "concourse", hall, 3, wide, high); along(s, 0, goods, sell, 3, high, { down: true, side: 1, deep: 8 });
    // Over the terminal the offices, and the tower; or that stands on its own, out on the apron.
    const own = s.random() < 0.5 ? roomFor(s, had, { x: 1, y: 1, w: A - 2, h: T + works - 2 }, 8, 8, 1) : null, warden: Want = ["office:the port warden's office", 6], offices: Want[] = Array.from({ length: Math.min(shops, Math.floor(high / 6)) }, () => ["office", 5]);
    s.paint(1, "hall", hall, 3, wide, high).stairs(0, hall + 2, 5, 1, "lift").stairs(0, hall + 2, T - 5, 1, "lift");
    along(s, 1, own ? [warden] : s.shuffled<Want>([["control:the control tower", 8], warden]), hall, 3, own ? 7 : Math.min(high, 16), { down: true, side: -1, deep: 6 }); along(s, 1, offices, sell, 3, high, { down: true, side: 1, deep: 8 });
    if (own) s.paint(0, "hall:the foot of the tower", own.x + 1, own.y + 1, 6, 6).paint(1, "control:the control tower", own.x, own.y, 8, 8).paint(1, "hall:the head of the lift", own.x + 2, own.y + 2, 3, 3).stairs(0, own.x + 3, own.y + 3, 1, "lift");
    const sheds: [string, number, number][] = cls === "D" ? [["store:the fuel shed", 6, 5], ["power:the generator", 6, 5]] : [["warehouse", s.int(13, 17), 9], ["power", 10, 9], cls === "C" ? ["workshop:the repair shed", 14, 10] : ["hangar:the repair yard", s.int(20, 24), 11]];
    for (const [part, w, h] of sheds.sort((a, b) => b[1] - a[1])) { const r = roomFor(s, had, { x: 1, y: 1, w: W - 2, h: T + works - 2 }, w, h, 1); if (!r) throw new Error("no room for the works"); s.paint(0, part, r.x, r.y, w, h); }
    // The town: the hostel at the best ports, and whatever has grown up by it.
    const there: Rect[] = [{ x: sell + 8, y: T - 5, w: town, h: 5 }], within: Rect = { x: sell + 10, y: 1, w: town - 11, h: T - 3 };
    if (cls === "A") { s.paint(0, HOSTEL, sell + 8, 3, 7, 10); for (let n = 0; n < 4; n++) s.paint(0, n % 2 ? `${BUNK}'` : BUNK, sell + 8, 13 + n * 4, 7, 4); there.push({ x: sell + 8, y: 0, w: 8, h: 30 }); }
    for (const [part, w, h] of s.shuffled<[string, number, number]>([["mess:a spacers' bar", 7, 8], ["shop:a chandler's", 6, 7], ["store:a lock-up", 5, 5], ["office:a broker's", 5, 6]]).slice(0, s.int(0, 3))) { const r = within.w >= w ? roomFor(s, there, within, w, h) : null; if (r) s.paint(0, part, r.x, r.y, w, h); }
    const way = berth(s, s.pick(down), tons);
    return s.make(`A downport, class ${cls}`, ["The port", "The upper floor"], "dust-customs+ customs-concourse+ concourse-shop concourse-mess~ customs-security concourse-security customs-medical concourse-medical street-mess+ street-shop dust-store dust-power dust-warehouse+ dust-workshop+ dust-hangar+ dust-hall street-store street-office shop-lounge mess-lounge lounge-bed street-lounge+ street-bed hall-control! hall-office", { ways: [way, [0, W - 3, T - 3], [0, 1, 1]], goals: ["control:the control tower", "power"], up: [1] });
  });
}
