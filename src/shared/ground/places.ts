/**
 * Places to fight on foot that aren't ships (the user's, 25 December 2026): laboratories, a shopping mall, homes, offices,
 * a secret base, a rich estate, a compound, ruins, a space station, and ports in orbit and on the ground of every class.
 * Each is laid out here in squares and furnished by what its rooms are; the seed turns it about and moves its furniture.
 * How big a port is goes by High Guard's table of what each class must have (p69), a long way from to scale.
 */
import { rng } from "../seeded";
import { CRATES, HULL, shipSize } from "./build";
import { gaol, hiddenBase, labRing, modules, officeBlock, walledYard } from "./buildings";
import { dungeon } from "./dungeons";
import { landing, orbital, PORT, type PortClass } from "./ports";
import { arcade, homesOf, labBlock, mansion } from "./town";
import { CONTAINER, FOUNTAIN, HEDGE, openTo, PARAPET, PILLAR, PLANT, Site, WALLING, type Built } from "./layout";

// ---- The places ----

/** Two floors of laboratories, the one that matters under the ground, in grounds of its own. */
function labs(seed: number): Built {
  const s = new Site("labs", seed);
  s.paint(0, "lawn", 0, 0, 44, 32).paint(0, "plaza:the way in", 18, 25, 8, 7);
  s.paint(0, "hall", 6, 5, 32, 20).row(0, "lab", 4, 6, 5, 8, 7).paint(0, "office", 6, 18, 5, 7).paint(0, "office'", 11, 18, 5, 7).paint(0, "lobby", 16, 19, 12, 6).paint(0, "security", 28, 18, 5, 7).paint(0, "mess", 33, 15, 5, 10);
  s.paint(0, "server", 11, 13, 7, 4).paint(0, "lab:the clean room", 21, 13, 7, 4);
  s.paint(1, "hall", 8, 7, 28, 16).paint(1, "lab:the main laboratory", 8, 7, 14, 13).paint(1, "vault:the containment room", 26, 7, 10, 5).paint(1, "power", 26, 15, 10, 8).paint(1, "store", 8, 20, 6, 3).paint(1, "office:the director's office", 14, 20, 8, 3);
  s.stairs(0, 36, 13).stairs(0, 7, 14).none(1, 36, 13, 1, 1).paint(1, "hall", 34, 12, 3, 3).paint(1, "hall", 5, 13, 3, 3);
  return s.make("Science labs", ["Ground floor", "Underground"], "plaza-lobby+ lobby-hall+ hall-lab hall-office hall-security lobby-security hall-mess+ hall-server hall-vault! hall-power hall-store lab-office lab-store", { ways: [[0, 21, 30], [0, 2, 15], [0, 41, 15]], goals: ["lab:the main laboratory", "security"] });
}

/** Two floors of shops round an open middle. `more`: doors it has now as well. */
function mall(seed: number, more = ""): Built {
  const s = new Site("mall", seed);
  s.paint(0, "street", 0, 0, 46, 36).paint(0, "plaza", 14, 29, 18, 5).paint(0, "concourse", 4, 3, 38, 26).row(0, "shop", 5, 9, 3, 6, 7).paint(0, "shop:the department store", 4, 10, 8, 12).paint(0, "mess:the food court", 33, 10, 9, 12).row(0, "shop", 2, 8, 22, 6, 7).row(0, "shop", 2, 26, 22, 6, 7).paint(0, "store", 39, 3, 3, 7);
  // The corners the shops leave, shut in: once a scrap of the concourse, now somewhere to keep things.
  if (more) s.paint(0, "store:a stock room", 4, 3, 5, 7).paint(0, "store:a stock room", 4, 22, 4, 7).paint(1, "store:a stock room", 4, 3, 5, 7);
  for (const x of [17, 28]) s.put(0, PLANT, x, 13, 1, 1).put(0, PLANT, x, 18, 1, 1);
  s.put(0, FOUNTAIN, 22, 15).put(0, PILLAR, 15, 12).put(0, PILLAR, 30, 12).put(0, PILLAR, 15, 19).put(0, PILLAR, 30, 19);
  s.paint(1, "concourse:the gallery", 4, 3, 38, 26).none(1, 17, 13, 12, 6).row(1, "shop", 5, 9, 3, 6, 7).paint(1, "lounge:the picture house", 4, 10, 7, 12).paint(1, "shop:the jeweller's", 35, 10, 7, 6).paint(1, "security", 35, 16, 7, 6).row(1, "office", 4, 9, 22, 7, 7).paint(1, "office:the manager's office", 4, 22, 5, 7).fence(1, PARAPET, 16, 12, 14, 8);
  s.stairs(0, 14, 15).stairs(0, 31, 15).stairs(0, 41, 26);
  s.paint(1, "hall:the back stairs", 37, 22, 5, 7).paint(0, "hall:the back stairs", 38, 22, 4, 7);
  return s.make("A shopping mall", ["Ground floor", "The gallery"], `plaza-concourse+ concourse-shop+ concourse-mess~ concourse-store concourse-lounge+ concourse-security concourse-office concourse-hall street-hall ${more} mess-shop mess-store lounge-office`, { ways: [[0, 22, 33], [0, 2, 6], [0, 44, 30]], goals: ["security", "shop:the jeweller's"], up: [1] });
}

/** A street of six houses, each of two floors. */
function homes(seed: number): Built {
  const s = new Site("homes", seed), ways: [number, number, number][] = [[0, 2, 18], [0, 51, 18]];
  s.paint(0, "lawn", 0, 0, 54, 38).paint(0, "street", 0, 16, 54, 6);
  for (const [n, x] of [3, 20, 37].entries()) for (const up of [true, false]) {
    // Each fronts the street: living room and hall there, kitchen and bathroom behind, and the bedrooms over them.
    const y = (at: number, h: number) => (up ? 14 - at - h : 24 + at), mark = n === 1 && up ? "living:the safe house" : "living", tick = up ? "" : "'";
    s.paint(0, mark + tick, x, y(0, 6), 8, 6).paint(0, "hall:a hall", x + 8, y(0, 11), 3, 11).paint(0, "kitchen", x, y(6, 5), 8, 5).paint(0, "bath", x + 11, y(6, 5), 3, 5).paint(0, "office:a study", x + 11, y(0, 6), 3, 6);
    s.paint(1, "hall:a landing", x + 8, y(0, 11), 3, 11).paint(1, "bed", x, y(0, 6), 8, 6).paint(1, "bed'", x, y(6, 5), 8, 5).paint(1, "bed:a small bedroom", x + 11, y(0, 6), 3, 6).paint(1, "bath", x + 11, y(6, 5), 3, 5);
    s.stairs(0, x + 9, y(8, 1));
    // A hedge along the back.
    s.put(0, HEDGE, x - 1, y(13, 1), 6, 1).put(0, HEDGE, x + 7, y(13, 1), 6, 1);
  }
  return s.make("Homes", ["Ground floor", "Upstairs"], "lawn-hall hall-living hall-kitchen hall-bath hall-office hall-bed living-kitchen", { ways, goals: ["living:the safe house", "living"], up: [1] });
}

/** Three floors of offices round a core of stairs. */
function offices(seed: number): Built {
  const s = new Site("offices", seed);
  s.paint(0, "street", 0, 0, 40, 34).paint(0, "plaza", 6, 25, 28, 6).put(0, FOUNTAIN, 11, 27).put(0, FOUNTAIN, 27, 27);
  for (const l of [0, 1, 2]) { s.paint(l, "hall", 6, 5, 28, 20).paint(l, "store:the service core", 17, 12, 6, 3); if (l < 2) s.stairs(l, 16, 11).stairs(l, 23, 16); }
  s.paint(0, "lobby", 10, 17, 20, 8).paint(0, "security", 6, 17, 4, 8).paint(0, "mess", 24, 5, 10, 8).row(0, "office", 2, 6, 5, 6, 7).paint(0, "store:the post room", 30, 15, 4, 10);
  s.paint(1, "office:the open office", 6, 5, 28, 6).row(1, "office:a meeting room", 3, 6, 18, 6, 7).paint(1, "office:the accounts office", 24, 18, 10, 7).paint(1, "kitchen", 30, 12, 4, 5);
  s.paint(2, "office:the director's office", 6, 5, 9, 9).paint(2, "lounge:the boardroom", 17, 5, 17, 5).paint(2, "server", 24, 17, 10, 8).row(2, "office", 2, 6, 18, 8, 7);
  return s.make("Offices", ["Ground floor", "First floor", "Top floor"], "plaza-lobby+ lobby-hall+ lobby-security hall-office hall-mess hall-store hall-kitchen hall-lounge+ hall-server street-store", { ways: [[0, 20, 32], [0, 2, 10], [0, 37, 20]], goals: ["office:the director's office", "server"], up: [1, 2] });
}

/** A hut among the rocks, and what is under it. */
function secret(seed: number): Built {
  const s = new Site("secret", seed);
  s.paint(0, "rocks", 0, 0, 42, 32).paint(0, "store:the weather station", 17, 12, 7, 6).paint(0, "dust:the track", 19, 18, 3, 14).stairs(0, 18, 13);
  s.paint(1, "hall", 4, 12, 34, 3).paint(1, "hall:the way down", 17, 12, 4, 3).paint(1, "security:the guard post", 21, 9, 6, 3).paint(1, "bed:the barracks", 4, 5, 10, 7).paint(1, "mess", 4, 15, 9, 7).paint(1, "armoury", 14, 5, 7, 7).paint(1, "control", 27, 3, 11, 9).paint(1, "lab", 27, 15, 11, 8).paint(1, "brig", 13, 15, 5, 5).paint(1, "medical", 18, 15, 9, 5).paint(1, "hall:the way to the lower level", 38, 11, 3, 5);
  s.stairs(1, 39, 13).paint(2, "hall", 36, 12, 5, 3).paint(2, "power", 24, 9, 12, 9).paint(2, "store", 24, 18, 12, 6).paint(2, "hangar:the hidden hangar", 6, 9, 18, 15);
  return s.make("A secret base", ["On the surface", "Underground", "The lower level"], "dust-store hall-hall~ hall-security~ hall-bed hall-mess hall-armoury hall-control! hall-lab hall-brig hall-medical hall-power! power-store power-hangar+ store-hangar", { ways: [[0, 20, 30], [0, 3, 5], [0, 38, 6]], goals: ["control", "power"], sky: true, oneWay: true });
}

/** A rich family's house in its garden, a wall round it all, and a vault under it. */
function estate(seed: number): Built {
  const s = new Site("estate", seed);
  s.paint(0, "garden", 0, 0, 52, 42).paint(0, "lawn", 14, 27, 24, 12).paint(0, "street:the drive", 24, 27, 4, 15).fence(0, WALLING, 0, 0, 52, 42, [24, 41, 4, 1], [51, 8, 1, 2], [0, 30, 1, 2]);
  s.put(0, FOUNTAIN, 25, 33).put(0, HEDGE, 16, 29, 1, 9).put(0, HEDGE, 35, 29, 1, 9);
  s.paint(0, "lobby:the great hall", 21, 11, 10, 16).paint(0, "lounge:the ballroom", 9, 11, 12, 9).paint(0, "office:the library", 9, 20, 12, 7).paint(0, "mess:the dining room", 31, 18, 11, 9).paint(0, "kitchen", 31, 11, 6, 7).paint(0, "store:the pantry", 37, 11, 5, 7).paint(0, "garage", 43, 19, 7, 8);
  s.paint(1, "hall:the upper gallery", 21, 11, 10, 16).none(1, 24, 15, 4, 7).fence(1, PARAPET, 23, 14, 6, 9).paint(1, "bed:the master suite", 9, 11, 12, 9).paint(1, "office:the study", 9, 20, 12, 7).paint(1, "hall:the upper gallery", 31, 17, 12, 2).row(1, "bed", 2, 31, 11, 6, 6).paint(1, "bath", 31, 19, 5, 8).paint(1, "bed:a guest room", 36, 19, 6, 8);
  s.paint(2, "hall:the cellar passage", 31, 13, 11, 3).paint(2, "store:the wine cellar", 22, 10, 9, 9).paint(2, "vault", 31, 16, 7, 7).paint(2, "security", 38, 16, 4, 7).paint(2, "power", 31, 9, 11, 4);
  s.stairs(0, 22, 12).stairs(0, 40, 14, 2);
  return s.make("A rich estate", ["Ground floor", "Upstairs", "The cellar"], "lawn-lobby+ street-lobby+ garden-lobby+ lobby-lounge+ lobby-office lobby-mess+ mess-kitchen lobby-kitchen kitchen-store garden-garage garden-store hall-bed hall-office hall-bath hall-store hall-vault! hall-security hall-power", { ways: [[0, 25, 40], [0, 50, 9], [0, 1, 31]], goals: ["office:the study", "vault"], up: [1] });
}

/** A walled yard with huts in it, and a tower at each end. */
function compound(seed: number): Built {
  const s = new Site("compound", seed);
  s.paint(0, "rocks", 0, 0, 54, 42).paint(0, "dust", 5, 5, 44, 32).paint(0, "dust:the track", 25, 36, 4, 6).fence(0, WALLING, 5, 5, 44, 32, [25, 36, 4, 1], [48, 12, 1, 2]);
  s.paint(0, "hall:the headquarters", 21, 8, 12, 9).paint(0, "control:the command post", 21, 8, 7, 6).paint(0, "office:the commander's office", 28, 8, 5, 6).row(0, "bed:a barracks", 2, 8, 8, 9, 7, true).paint(0, "mess", 8, 25, 9, 8).paint(0, "armoury", 38, 8, 7, 6).paint(0, "garage", 36, 17, 10, 8).paint(0, "power:the generator", 38, 28, 7, 6).paint(0, "brig", 21, 21, 6, 5).paint(0, "medical", 28, 21, 5, 5);
  for (const [x, y] of [[21, 33], [31, 33], [43, 15]] as const) s.put(0, PARAPET, x, y, 3, 1);
  for (const [x, y] of [[6, 6], [47, 6], [6, 35], [47, 35]] as const) s.put(0, PILLAR, x, y);
  return s.make("A compound", ["The compound"], "dust-hall+ hall-control hall-office dust-bed dust-mess dust-armoury! dust-garage+ dust-power dust-brig dust-medical", { ways: [[0, 26, 40], [0, 51, 13], [0, 2, 20]], goals: ["control:the command post", "armoury"], sky: true });
}

/** A station in orbit: a hub, four arms and a ring of modules, with the machinery under it and those who run it over it. */
function station(seed: number): Built {
  const s = new Site("station", seed);
  s.paint(0, "hall:the ring", 3, 3, 40, 30).none(0, 6, 6, 34, 24).paint(0, "hall:an arm", 21, 6, 4, 24).paint(0, "hall:an arm", 6, 16, 34, 4).paint(0, "concourse:the hub", 16, 11, 14, 14).paint(0, "shop:the station store", 16, 11, 5, 5).paint(0, "mess", 25, 11, 5, 5).paint(0, "customs", 16, 20, 5, 5).paint(0, "medical", 25, 20, 5, 5);
  s.row(0, "dock", 2, 16, 0, 7, 3).row(0, "dock", 2, 16, 33, 7, 3).row(0, "bed:a cabin", 4, 43, 8, 5, 5, true).paint(0, "warehouse", 0, 8, 3, 9).paint(0, "workshop", 0, 17, 3, 9).paint(0, "lounge", 34, 0, 9, 3).paint(0, "store", 4, 33, 9, 3).paint(0, "lab:the laboratory", 4, 0, 9, 3).paint(0, "brig", 34, 33, 6, 3);
  s.paint(1, "hall", 16, 11, 14, 14).paint(1, "control", 16, 11, 14, 7).row(1, "office", 2, 16, 20, 5, 5).paint(1, "security", 26, 20, 4, 5).stairs(0, 23, 14, 1, "lift");
  s.none(1, 23, 14, 1, 1).paint(1, "hall:the lift", 22, 14, 3, 6);
  s.paint(2, "hall:the lower deck", 13, 15, 20, 6).paint(2, "power", 13, 6, 20, 9).paint(2, "workshop:life support", 13, 21, 10, 8).paint(2, "warehouse:the fuel refinery", 23, 21, 10, 8).stairs(0, 23, 21, 2, "lift").stairs(0, 14, 17, 2, "lift");
  s.paint(2, "hall:the lift", 22, 20, 3, 3);
  return s.make("A space station", ["The main deck", "The command deck", "The lower deck"], "hall-hall~ hall-concourse+! concourse-shop concourse-mess~ concourse-customs concourse-medical hall-dock! hall-bed hall-warehouse hall-workshop hall-lounge hall-store hall-lab hall-brig hall-control! hall-office hall-security hall-power!", { ways: [[0, 19, 1], [0, 26, 34], [0, 19, 34]], goals: ["control", "power"], up: [1], aboard: true });
}


/** A port in orbit: ships at one side of the concourse, whatever it sells at the other, and its works on the deck below. */
function highport(cls: "A" | "B" | "C" | "D", seed: number): Built {
  const s = new Site(`highport${cls}`, seed), { berths, shops } = PORT[cls], W = Math.max(berths * 11, shops * 7, 24), grand = cls === "A" || cls === "B";
  s.paint(0, "concourse", 0, 7, W + 6, 9).row(0, "shop", shops, 0, 0, 7, 7);
  if (shops * 7 < W) s.paint(0, "store:the port store", shops * 7, 0, W - shops * 7, 7);
  // At the seaward side: a customs hall, and past it the bays, each behind its airlock.
  s.paint(0, "customs", 0, 16, W, 6);
  for (let n = 0; n < berths; n++) s.paint(0, n % 2 ? "lock'" : "lock", n * 11 + 4, 22, 3, 2).paint(0, n % 2 ? "dock'" : "dock", n * 11, 24, 10, 6);
  s.paint(0, "security", W + 6, 7, 5, 9).paint(0, "medical", W, 16, 6, 6).paint(0, "mess", W, 0, 6, 7);
  if (grand) s.paint(0, "lounge:the Travellers' Aid Society's hostel", -8, 0, 8, 10).row(0, "bed:a hostel room", 2, -8, 10, 8, 3, true);
  // The deck over it, for those who run the port; and the one under it, for its works.
  s.paint(1, "hall", 0, 9, W, 3).paint(1, "control:traffic control", 0, 3, 12, 6).paint(1, "office:the port warden's office", 12, 3, 7, 6);
  for (let x = 19, n = 0; x + 6 <= W; x += 6, n++) s.paint(1, n % 2 ? "office'" : "office", x, 3, 6, 6);
  s.stairs(0, 3, 10, 1, "lift").stairs(0, W - 3, 10, 1, "lift");
  s.paint(2, "hall", 0, 9, W, 3).paint(2, "power", 0, 12, 14, 9).paint(2, "warehouse", 14, 12, W - 14, 9).paint(2, "workshop:life support", 0, 3, 12, 6).paint(2, "warehouse:the fuel store", 12, 3, W - 12, 6).stairs(0, 5, 11, 2, "lift").stairs(0, W - 5, 11, 2, "lift");
  if (cls !== "D") s.paint(2, "hangar:the repair yard", W, 3, cls === "C" ? 12 : 22, 18);
  return s.make(`A highport, class ${cls}`, ["The concourse", "The upper deck", "The works"], "concourse-shop+ concourse-store concourse-customs+ customs-lock! lock-dock! concourse-security concourse-mess~ customs-medical concourse-lounge+ lounge-bed concourse-bed hall-control! hall-office hall-power! hall-warehouse+ hall-workshop hall-hangar+ warehouse-hangar", { ways: Array.from({ length: berths }, (_, n): [number, number, number] => [0, n * 11 + 5, 28]), goals: ["control:traffic control", "power"], up: [1], aboard: true });
}

/** A port on the ground, our ship down on its pad: from a great port with a yard of its own to bare rock, or nothing at all. */
function downport(cls: PortClass, seed: number, tons: number): Built {
  const s = new Site(`downport${cls}`, seed), [sw, sl] = shipSize(tons), ship = (x: number, y: number) => s.put(0, HULL, x, y, sl, sw);
  if (cls === "E" || cls === "X") {
    // E: a marked bit of bedrock. X: not even that.
    s.paint(0, "rocks", 0, 0, 52, 34).paint(0, cls === "E" ? "pad:the bare rock they call a port" : "dust:a clearing among the rocks", 5, 6, 30, 22).paint(0, cls === "E" ? "store:the beacon hut" : "store:an old survey hut", 39, 9, 6, 5);
    ship(20 - Math.floor(sl / 2), 17 - Math.floor(sw / 2));
    if (cls === "E") s.paint(0, "office:the port officer's hut", 39, 17, 6, 5);
    else s.put(0, CONTAINER, 38, 20, 2, 1).put(0, CRATES, 41, 19).put(0, CRATES, 42, 21);
    return s.make(cls === "E" ? "A downport, class E" : "No port, class X", ["On the surface"], cls === "E" ? "pad-store rocks-store rocks-office" : "rocks-store", { ways: [[0, 20 + Math.ceil(sl / 2) + 2, 17], [0, 49, 31], [0, 49, 2]], goals: cls === "E" ? ["store:the beacon hut", "office:the port officer's hut"] : ["store:an old survey hut", "dust:a clearing among the rocks"], sky: true });
  }
  const { berths, shops } = PORT[cls], pads = Math.min(2, Math.ceil(berths / 2)), H = pads * 20 + 4, T = Math.max(H, shops * 5 + 10);
  // From left to right: the pads, the apron, the terminal along it, and the town's street beyond.
  s.paint(0, "street:the way to the town", 40, 0, 30, T).paint(0, "dust:the apron", 0, 0, 44, T);
  for (let n = 0; n < pads; n++) s.paint(0, `pad:landing pad ${n + 1}`, 2, 2 + n * 20, 28, 18);
  ship(16 - Math.floor(sl / 2), 11 - Math.floor(sw / 2));
  s.paint(0, "customs", 40, 3, 6, T - 6).paint(0, "concourse", 46, 3, 6, T - 6).row(0, "shop", shops, 52, 3, 8, 5, true).paint(0, "mess", 52, 3 + shops * 5, 8, Math.max(4, T - 6 - shops * 5));
  s.paint(0, "security", 40, 3, 6, 5).paint(0, "medical", 40, T - 8, 6, 5);
  // Over the terminal: the tower.
  s.paint(1, "hall", 46, 3, 6, T - 6).paint(1, "control:the control tower", 40, 3, 6, 8).paint(1, "office:the port warden's office", 40, 11, 6, 6).stairs(0, 48, 5, 1, "lift").stairs(0, 48, T - 5, 1, "lift");
  for (let y = 3, n = 0; y + 5 <= T - 3 && n < shops; y += 5, n++) s.paint(1, n % 2 ? "office'" : "office", 52, y, 8, 5);
  // The works across the apron.
  if (cls === "D") s.paint(0, "store:the fuel shed", 32, 2, 5, 5).paint(0, "power:the generator", 32, T - 7, 5, 5);
  else s.paint(0, "warehouse", 0, T, 16, 10).paint(0, "power", 16, T, 10, 10).paint(0, cls === "C" ? "workshop:the repair shed" : "hangar:the repair yard", 26, T, cls === "C" ? 14 : 26, 10);
  if (cls === "A") s.paint(0, "lounge:the Travellers' Aid Society's hostel", 60, 3, 8, 12).row(0, "bed:a hostel room", 4, 60, 15, 8, 4, true);
  return s.make(`A downport, class ${cls}`, ["The port", "The upper floor"], "dust-customs+ customs-concourse+ concourse-shop concourse-mess~ customs-security concourse-security customs-medical concourse-medical street-mess+ street-shop dust-store dust-power dust-warehouse+ dust-workshop+ dust-hangar+ warehouse-power shop-lounge mess-lounge lounge-bed street-lounge+ street-bed hall-control! hall-office", { ways: [[0, 33, 11], [0, 66, T - 2], [0, 1, 1]], goals: ["control:the control tower", "power"], up: [1] });
}

const CLASSES = ["A", "B", "C", "D"] as const;
type Lay = (seed: number, tons: number) => Built;
/** One laid out afresh by its seed, or, one time in four, on the plan drawn here. */
const varied = (drawn: Lay, make: Lay): Lay => (seed, tons) => { const old = rng("plan", seed)() < 0.25 ? drawn(seed, tons) : null; return old && openTo(old) ? old : make(seed, tons); };
/**
 * Every place there is, by the group it is listed in. For a fight under way since before places were laid out as they are now:
 * `drawn`, the one plan it had before 27 December 2026; and `then`, if it wasn't that or `make`, what it had the day after.
 */
export const PLACES: readonly { id: string; name: string; group: string; make: Lay; drawn?: Lay; then?: Lay }[] = [
  { id: "labs", name: "Science labs", group: "On a world", make: varied(labs, (seed) => labBlock(seed)), then: labs }, { id: "outpost", name: "Research station", group: "On a world", make: (seed) => labBlock(seed, true) }, { id: "mall", name: "Shopping mall", group: "On a world", make: varied((seed) => mall(seed, "hall-mess hall-security shop-store store-lounge"), arcade), then: (seed) => mall(seed) },
  { id: "homes", name: "Residential area", group: "On a world", make: varied(homes, homesOf), then: homes }, { id: "offices", name: "Offices", group: "On a world", drawn: offices, make: varied(offices, officeBlock) },
  { id: "secret", name: "Secret base", group: "On a world", drawn: secret, make: varied(secret, hiddenBase) }, { id: "estate", name: "Rich estate", group: "On a world", make: varied(estate, mansion), then: estate }, { id: "compound", name: "Compound", group: "On a world", drawn: compound, make: varied(compound, walledYard) }, { id: "prison", name: "Prison", group: "On a world", make: gaol }, { id: "ruins", name: "Ruins", group: "On a world", make: (seed) => dungeon(seed) },
  { id: "station", name: "Space station", group: "Ports and stations", drawn: station, make: varied(station, modules) }, { id: "labring", name: "Orbital research station", group: "Ports and stations", make: labRing },
  ...CLASSES.map((c) => { const then: Lay = (seed) => highport(c, seed); return { id: `highport${c}`, name: `Highport, class ${c}`, group: "Ports and stations", make: varied(then, (seed) => orbital(c, seed)), then }; }),
  ...([...CLASSES, "E", "X"] as const).map((c) => { const then: Lay = (seed, tons) => downport(c, seed, tons); return { id: `downport${c}`, name: c === "X" ? "No port, class X" : `Downport, class ${c}`, group: "Ports and stations", make: varied(then, (seed, tons) => landing(c, seed, tons)), then }; }),
];
