# Ship traffic research for TravellerOne

Research for ship-to-ship traffic and sensor contacts (Mongoose Traveller 2nd edition, 2022 update). Rules are described in my own words with page references (printed page numbers); the books' tables are not reproduced, only the anchor values the game would need.

## 1. What the rules say

### Core Rulebook 2022

**Where ships are (p155).** Space is too big for chance meetings: ships gather at a few places, the 100-diameter limits of settled worlds, orbital industry, gas giants and settled moons. Away from those, encounters are next to impossible. That is a good fit for the game: traffic lives at the bodies and jump limits the ship already travels between.

**How often (p155).** Roll 1D a day; on a 6 something is met, and a D66 roll on the Space Encounters table says what. The first die takes a DM for the kind of space:

| Kind of space | DM | Meaning |
| --- | --- | --- |
| Highport | +3 | near an orbital starport |
| High-traffic space | +2 | near an industrial world with a high-class starport |
| Settled space | +1 | most core worlds |
| Border systems | +0 | outlying worlds such as the Spinward Marches |
| Wild space | -1 | Amber or Red Zone worlds |
| Empty space | -4 | untravelled or unexplored systems |

The table runs from hazards and the uncanny at the low end (alien derelicts, solar flares, rock hermits, pirates, derelicts, distress calls) through ordinary shipping in the middle (free and far traders, scouts, mining ships, liners, X-boats, police) to the busy end (orbital factories and habitats, satellites, stations, system defence boats, Grand Fleet warships). The DM shifts the mix: busy space means traffic and stations, wild space means pirates and wrecks. Results in bold force a response (pirates, hostile vessels, collisions, distress).

**Encounter distance (p156).** How far away a contact is depends on the Electronics (sensors) check. Civilian ships, and military ones not on manoeuvres, broadcast an IFF beacon: DM+4 to detect them.

**Particular encounters (p156).**
- Distress calls must by law be answered; some are fakes, bait for pirates.
- Police vessels help if you are attacked, but challenge you to identify yourself and scan for contraband.
- Pirates work three ways: ambushing ships on the way to outlying moons and colonies; lurking at the 100-diameter limit for ships about to jump; or with agents in the starport who pick the targets. They often fly armed free traders or scouts.
- Salvage: a derelict or jettisoned cargo can be salvaged once registered with the starport; 2D on the Salvage table (DM 0 to -6 for damage), from Hazard through junk, fuel, cargo and fittings to a repairable ship. Pirates use derelicts as bait too.
- Collisions with junk or micrometeorites: 1D damage.

**Sensors (p160).** An Electronics (sensors) check detects and identifies a target in range. Range bands: Adjacent (1 km or less), Close (to 10 km), Short (to 1,250 km), Medium (to 10,000 km), Long (to 25,000 km), Very Long (to 50,000 km), Distant (beyond). Each sensor type (visual, thermal, EM, active and passive radar/lidar, NAS, densitometer) gives Full, Limited, Minimal or no detail at each band: at Distant only thermal and active radar/lidar see anything, and only minimally (a hot or cold blip, a basic outline); detail improves as the range closes. Using active radar/lidar makes your own ship easier to see (DM+2 to others' checks).

**Combat ranges (p165).** Hostile encounters usually start at Very Long or Distant, when the ships first detect each other; fighting starts at Long or Medium, or closer if a pirate passes as an honest merchant.

### High Guard 2022

**Initial detection (pp76-77).** Coming out of jump or crossing a system, a ship's sensors pick up hundreds or thousands of objects, more in a busy, populous system. Beyond Distant range most are blips: those emitting radio are taken to be ships, satellites or stations; silent ones might be powered-down ships, rocks or comets. Knowing they are there is usually enough. To pinpoint one (to approach it, board it or fight it) the sensor operator makes an Average (8+) Electronics (sensors) check, 1D minutes, EDU, with active sensors. DMs to detect a target: +1 per TL the detector is ahead; +2 if the target runs active sensors; +1 per Thrust it is using; +1 if its power plant is running; +6 if its transponder or radio is on; +2 for a deployed extended array; -2, -4 or -6 for stealth coating. Failure: the position (or even that it is a ship) isn't clear; exceptional failure: taken for a rock or junk.

**Transponders (p77).** In civilised space ships keep their transponders on; switching off risks a fine, boarding or attack, by the navy, government and Law Level. On the frontier, or in Amber and Red systems, it is sometimes allowed (refuelling at a gas giant, landing on a remote moon) for fear of pirates.

**The traffic display (p88).** On arrival the ship's computer checks in with the local starport, takes its list of known objects, and shows each once the sensors confirm it; new objects appear with whatever is known (transponder ID, power signature, rough size and shape) and fill in as more comes in. Known objects carry more detail.

**The tramp trader's rhythm (p86).** A trader jumps in, works in from the 100-diameter limit to the starport, deals, and leaves: one to two weeks a system, two or three jumps a month.

### What the books don't give

No numbers for how many ships are in a system or at a port at any moment, or how traffic varies by trade route; the encounter roll is per day and per ship, not a population. The Space Encounters table is the only generator.

## 2. Fan-made suggestions

Marked by how solid they are: published or a well-known derivation of published rules, or one person's house rule.

### How much traffic

- **Far Trader route classes** (Traveller wiki, Trade Map Key; solid). A route's Bilateral Trade Number gives its shipping: BTN 8, a minor route, about a ship a day at each end; 9 (feeder) two to four a day; 10 (intermediate) about ten; 11 (main) up to twenty; 12 and up (major) up to fifty, with the biggest freighters. Below 8, no regular service. The game already works out every route's BTN (`trade/fartrader.ts`), so this plugs straight in. https://wiki.travellerrpg.com/Trade_Map_Key
- **T5 Importance** (solid formula, quoted second-hand): ships a week = 10^Importance / average hold (about 100 t). Players find it thin at low Importance. https://forum.mongoosepublishing.com/threads/how-many-ships-pass-through-a-system.123890
- **Eaglestone Trade Index** (Freelance Traveller): a score per world from its profile, combined for a pair of worlds into passengers and freight a week. https://freelancetraveller.com/features/rules/tradeindex.html
- **Sanity checks** (forum): an A port on a populous world sees tens of ships a day; an E-port backwater about one a month; a busy port's fuel supply caps how many ships it can turn round. Population can matter more than port class.

### Encounters

- **Group, type, mission, disposition** (MegaTraveller and TNE, surveyed on a blog): roll the group (merchant, civilian, X-boat, scout, naval...), then the hull, what it is doing and its state (arriving, departing, waiting). Every contact gets "a noun and a verb". GURPS splits tables by kind of system (main route, feeder, backwater, frontier). https://greatdungeonnorth.blogspot.com/2020/12/starship-encounters-and-traveller.html
- **By place** (forum): main world orbit, other worlds, belts, gas giants, between worlds, jump points. Gas giant skimming is the classic ambush (a fixed course, inside the shadow); patrols watch the predictable jump-arrival points.
- **A count per day by port** (forum): A 5, B 4, C 3, D 2, E 1, +1 each for a scout or naval base.

### Sensors

- **Detect, then identify** (forum, untested): detection near-automatic close in; locking and identifying is a separate roll with DMs much like High Guard's (transponder, thrust, power).
- **What gives a ship away** (forum consensus): lit drives and the flash of emerging from jump; a ship coasting with its drives off is hard to see. Ships running dark, transponder off, are suspicious in themselves.

### Other

- **Traffic control** (Freelance Traveller): arrivals are hailed and give their identity and cargo, then are told to hold for customs, queue for a berth or come straight in; straying earns warnings, then an escort. https://freelancetraveller.com/features/preproom/starport/04traffic.html
- **Where they gather** (forum): inbound traffic bunches at the 100-diameter limit on the side nearest the port; departures use set jump points by destination.

## 3. Proposal

Steps 1 and 2 are built (see the design doc's "Traffic and encounters"); step 3 waits for combat.

The rules give the encounters and the sensors; Far Trader's route classes give the numbers the rules lack. In three steps, each playable on its own:

1. **Traffic and contacts.** Each system gets a traffic level from its routes' BTNs (the route classes above), plus local craft by population and starport. Ships are placed where the book puts them: in orbit and at the highport, at the jump limits (bunched on the port side), at gas giants skimming, at belts, and in transit between them, each with a type, a mission and a transponder ID. A Sensors display (High Guard's traffic display: the port's list of known traffic, each contact confirmed by the sensors) shows them by range band, with detail by band (Core p160) and identification by the High Guard check (Average Electronics (sensors), transponder +6 and the rest); the Damaged sensors quirk at last has its DM-1. Ships close by are drawn outside the canopy, their drive plumes and lights.
2. **Encounters.** The book's daily roll and Space Encounters table, its DM from the kind of space (the starport, zone and traffic level), for the events that need no combat: police hails and scans (with the black list and, later, contraband), distress calls (answer, or not), derelicts and salvage (cargo into the hold, a Hazard now and then), collisions with junk, traffic control on arrival (hold, queue or approach).
3. **Pirates and combat.** Pirates where the book and the fan advice put them (outlying moons, jump limits, gas giants, or picked out by agents at the port), and what follows: running, paying, surrendering, and in time ship combat.
