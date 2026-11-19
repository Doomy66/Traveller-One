# TravellerOne design

Status: gathering requirements. No technology has been chosen.

This document records what has been decided so far and what is still open. Later decisions replace earlier ones.

## Summary

TravellerOne is a single-player Traveller game. The player sits on the bridge of a starship, shown in 3D, and runs the ship through terminals. It combines trading, an RPG story with a crew, and combat.

It is an unofficial, non-commercial fan work using the Mongoose Traveller 2nd Edition (2022 update) rules. It starts in the Spinward Marches.

## Foundations

| Area | Decision |
| --- | --- |
| Rules | Mongoose Traveller 2nd Edition, 2022 update (Core Rulebook, High Guard) |
| Setting | Spinward Marches by default. Other sectors may follow. |
| Genre | Space trading, RPG and story, combat |
| Players | Single player |
| Distribution | Free, non-commercial fan project |

## Building on existing repositories

TravellerOne reuses three existing repositories in `D:\GitHub`. All three are TypeScript and Vite browser apps. Each keeps its rules engine separate from its interface, and generates everything from seeds.

| Repository | Supplies | Gaps for TravellerOne |
| --- | --- | --- |
| PlanetHex | Sectors, subsectors, star systems and planet surfaces. Imports the Spinward Marches from The Traveller Map, with borders and X-boat routes. Jump and travel calculations, trade codes. | Its star map is a 2D hex map. TravellerOne needs its own map style (see below). |
| Traveller-Ship-Design | The ships. All catalogue designs (36, plus the 4 High Guard ships in its fixtures) are offered to the player. Full High Guard sheet: hull, armour, drives, fuel, weapons, sensors, crew, cost, maintenance. Multi-deck floor plans. | Only 3 catalogue ships have floor plans. No 3D models of ship exteriors. |
| Traveller-Char-Gen | Character creation for every crew member. Full Core Rulebook lifepath, NPCs, crews rolled for any Ship Designer ship with salaries. Its engine asks an "Answerer" for each decision, so the game can provide its own interface for it. | None found yet. |

Mainline, the fleet wargame from the same author, already copies PlanetHex's generator and the ship engine. It is a working example of combining these repositories.

Nothing in the three repositories covers trade and freight, combat, the game loop, or any 3D art.

## Licensing

- TravellerOne is made under Mongoose Publishing's Fair Use Policy, like the other repositories, and carries the same notice.
- Mongoose's setting data does not ship with the game. TravellerOne reads its universe from a PlanetHex document on the player's disk: a `.sector` or `.subsector` file the player has saved from PlanetHex, which imports published sectors from The Traveller Map. The file is never committed to this repository.
- The code contains no rulebook text or art.
- The Starship Symbols used by the floor plans are CC BY-NC 4.0 and need credit.

## Presentation

### Two monitors

- The main monitor shows the bridge in 3D. The player sits on the bridge and can see out of the windows.
- Opening a terminal puts its interface on the second monitor, one terminal at a time. If switching between terminals proves tedious in play, we'll revisit this.
- With one monitor, the open terminal takes over the main screen. A split screen would not leave enough room for the data.
- A setting chooses between the two even with two monitors: a separate window on the second monitor or the pop-up over the bridge (Settings, The terminal). The pop-up is a valid way to play, not only a fallback.
- If the player closes the terminal window, opening a station opens it again on the second monitor.
- The player opens a terminal by clicking its console on the bridge or with a hotkey or menu.

### Graphics

The graphics should be high quality, beyond a typical three.js scene.

### Bridges

There are four generic bridges. The game picks one by the ship's size and whether it is a warship (Ship-Design's military crewing), and the Settings tab can choose another:

- **Cockpit**, under 200 tons (the Scout/Courier, Express Boat and small craft): cramped, grimy and workaday, about 5 m square, with braced windows wrapping round the front under a low ceiling of the aft floor's metal panels (1.95 m, no upper windows). Two seats up front with the view, Piloting and Astrogation; behind them four more facing each other across a narrow aisle, Broker and Engineering to port, Weapons and Admin to starboard. Those four sit beyond their consoles from the player, so each console carries its LED bar up the forward end of its back, with the station's badge beside it. The captain's jump seat is at the back.
- **Flight deck**, 200 to 599 tons (the Far Trader and Free Trader): three desks under a glass canopy, the bridge the game started with.
- **Panorama bridge**, 600 tons and up for civilian ships (the Subsidised Liner, Swan, Mercenary Cruiser): bright and clean, one unbroken sheet of curved glass round the front (no mullions) under a solid coved roof, white walls and wood, and a separate console for each station on an arc facing the glass, with a spare nobody works at each end. The captain's chair is on a low dais at the back; the view starts wide enough to take in all six.
- **Command deck**, 600 tons and up for warships (the Broadsword, Kinunir, Azhanti): a round room with the captain's chair raised in the middle (the pilot's, with no captain), Piloting and Astrogation forward and below it facing a broad window (one flat pane, 8.3 m wide, nothing across it), and the other four on a raised ring behind a rail, against the walls, two a side and next to each other.

Every bridge keeps the same rules: each console's LED bar can be seen from the player's seat, every station has its console and chair, and the view outside shows through the glass. Each is laid out in `src/bridge/layouts/` (shell, consoles, seat, lamps, finish). Bridges built for individual ships may come later.

### The view outside

The windows show the space around the ship. PlanetHex can generate planet surfaces from each world's seed and profile, and its equirectangular export can be used as a planet texture. Other ships and stations would need 3D models.

### Star map

The star map should look better than The Traveller Map. The hex grid may not be drawn at all.

Underneath, hexes still decide jump distance, routes and travel time. The map can show jump range as a radius around the ship instead of a ring of hexes.

Three views colour the systems: Star type (spectral class), Population (one orange ramp, dark for few people to pale for billions) and Trade (the first of Industrial, Agricultural, Rich, High population, Non-industrial, Poor that applies; the six colours pass the colour-blind checks). In the Population and Trade views the territory wash is fainter. Starport class shows as dot size and as a coloured letter after the name. A key in the corner explains the current view and folds away.

## Art sources

Nobody on the project makes art. Every graphic comes from free public assets or is generated by code. Researched on 2026-11-16. Check each asset's own licence page before using it.

| Need | Best free source found | Notes |
| --- | --- | --- |
| Bridge interiors | Modular sci-fi kits, assembled into the two bridges. Fab giveaways (claimed assets are kept for good), Quaternius Modular Sci-Fi Megakit (CC0), OpenGameArt bridges by Tuomo Untinen (CC-BY / CC-BY-SA). | No free, high-quality, ready-made bridge turned up. Quaternius and OpenGameArt are low-poly and below the quality target. Fab kits are the realistic route to the target. |
| Surfaces and materials | Quixel Megascans on Fab, Poly Haven (CC0) | Megascans went paid in 2025. One later report says the whole library is free again; check before relying on it. |
| Crew characters | In use: Quaternius Universal Base Characters and Universal Animation Library, free Standard versions (CC0), in `public/assets/crew`. Each crew member gets a look worked out from who they are (shared/looks.ts: body from gender, skin, hairstyle, beard, hair greying with age, uniform colour by department) and sits in the chair of the station their post works; an unfilled post leaves its chair empty. Admin shows a portrait of each, rendered from the same figure. Only two faces (one per body), and only human figures: Aslan and Vargr crew are shown as humans. Tried and rejected (2026-11-17): Vargr and Aslan heads built in code on the human bodies (muzzle, ears, mane), and Polygonal Mind's 100Avatars (VRM, CC0/CC-BY; flat, cartoony VRChat style, mostly joke characters). Still wanted: more faces, and Aslan and Vargr figures in a style that suits the bridge. Later: MetaHuman for faces and bodies, Mixamo for animation | Reports from June 2025 say MetaHumans can now be used in Unity, Godot and other engines. One 2026 source disputes that. Mixamo works with any engine. |
| Ship exteriors | Generic sci-fi ships under CC-BY (Sketchfab, Quaternius), matched to Traveller classes | There are no free models of Traveller ships. The ones on MyMiniFactory are paid STL files for 3D printing. Another option is to generate hulls from each design's tonnage and hull configuration. |
| Planets | Generated by PlanetHex from each world's seed and profile. Solar System Scope textures (CC BY 4.0) for reference. | Needs no art. |
| Starfield | Generated from the real star positions in the sector data | Each system then shows the right sky. Nebula backdrops are the only static images needed. |

### Constraints

- The other repositories are public on GitHub. Fab, Megascans, MetaHuman and Mixamo files may ship inside the built game but not as loose files in a public repository. CC0 and CC-BY assets can be committed.
- Assets from different sources won't match in style. Each area (bridge, ships, characters) should come from one source or kit.
- The project is non-commercial, so CC BY-NC assets are allowed, with credit.
- Most high-quality free content (Fab giveaways, Megascans, MetaHumans) is delivered as Unreal files. Using it in another engine means converting it.

## Universe data

The universe is a PlanetHex document: a whole sector (such as the imported Spinward Marches) or a single subsector, generated or imported. PlanetHex builds everything below it the same way its own app does:

- The subsector worlds come from the document: name, UWP, bases, zone, stars, PBG, allegiance, borders and X-boat routes.
- Each system is generated from its hex's seed, with the published profile, PBG and stars laid on top. A system somebody has worked on in PlanetHex is used as saved.
- Each world's surface, clouds and climate come from its seed and profile.

The game reads `Spinward Marches.sector` from the PlanetHex saves folder by default; `TRAVELLER_UNIVERSE` points it at another file.

## Console indicators

Each console has an upright LED bar running up its outer edge and round onto its end, where the chair in front of it doesn't hide it. The state of the ship can be read from the captain's chair without a HUD:

| Console | Bar shows |
| --- | --- |
| Astrogation | Fuel in the tanks. |
| Broker | Cargo hold in use. |
| Engineering | Upkeep: full when maintenance is paid up and nothing is broken, a quarter less for each period skipped or fault. |
| Piloting | Hull points left. |
| Weapons | Weapons ready (half for a faulty weapon; empty on an unarmed ship). |
| Admin | Credits in the account (full at Cr200,000). |

Every bar uses the same colours: green when full, through yellow and amber, to red when very low. Hovering over a console shows the figure.

In a fight the bars read the fight's own damage until it is stood down: Piloting the hull points left, Weapons the turrets still able to fire (half for a damaged one) with the pirate and its range on hover, Engineering the critical hits (an eighth less for each point of Severity), Astrogation and Broker the fuel and cargo less what the hits have cost.

## Terminals

| Terminal | Purpose |
| --- | --- |
| Astrogation | Plot jumps and routes on the star map. |
| Piloting | Travel within a system, dock and land. Manoeuvre in combat. Shows sensors. |
| Broker | Talk to starports, ships and contacts. Broker work happens here: buying and selling cargo, finding freight and passengers. Holds the cargo manifest. |
| Weapons | Weapons, once combat is in. Shows sensors. |
| Engineering | Damage reports and repairs. Adjust power, drives, fuel and other systems. |
| Admin (working name) | Crew roster, medical, ship's library, captain's log. This works more like a settings screen than a crew station. |

Sensors have no terminal of their own. How much space they get in Piloting and Weapons depends on how much room those screens need for their main job.

## Skills and crew

There is no separate player character. The crew are the player characters, all played by one person, who can treat whichever crew member they like best as their own. Skills belong to characters, so it matters who acts at each station: each check uses the skill of the crew member at that station.

## Ship combat (design, 2026-11-19)

The rules are gathered in docs/combat-research.md (Core Rulebook 2022 pp164-177, High Guard 2022, the Drinaxian Companion). Agreed with the player:

- **Turn based.** When a fight starts, the clock stops running in real time and any fast-forward is halted. Each round is the book's six minutes: the clock moves on six minutes when a round ends.
- **All at the Weapons station.** The range plot shows the fight, with animations: ships closing and opening, shots, missiles, hits and misses. A panel lists every action open to the ship in the current step, with **Done** to end the step. A second panel is the detailed log of the round: every roll, its DMs and its result.
- **Reactions.** When the ship is attacked, the player can react (the book's reactions: point defence, sandcasters, evasive action) before the hit is rolled.
- **The crew roll.** Every roll and every DM is the crew's: the one at the console for that duty (seatsFor), else the best aboard for it.
- **Pirates start fights.** A pirate encounter starts combat. If the pirates win, they take as much cargo as their hold will carry and a quarter of the credits; the ship keeps whatever damage it took.
- **Pirates want profit, not wreckage.** They avoid needless violence and are likely to break off if they take damage.
- **On the bridge:** red alert; the pirate ship outside the windows at a size true to its range; the LED bars kept up to date; the Engineering screen shows the damage in detail.

Proposed where the books are silent (to confirm):

- **The pirates' tactics.** They hail first, demanding that the ship heave to; the player can comply (they take cargo and credits as above, with no shots fired), run, or fight. In a fight they close to board, firing to disable rather than destroy, at the drives once they're close. They stop firing the moment the ship surrenders, which the player can do at any step. They break off, opening the range and running for the jump limit, once their own hull is below about two-thirds, or they lose a drive or their weapons, or they are clearly outgunned. They never use missiles at Short range or closer, where a stray hit could destroy what they came for.
- **Boarding.** Pirates who reach Adjacent range board a ship that has surrendered or whose drive is disabled (a Routine (6+) Pilot check to come alongside, Core p152), and force a dock on one down to 70% of its hull if they have more Thrust than it (High Guard p125; opposed Pilot checks at DM−2, Core p166). Docking costs them a point of Thrust; the boarders go across in the Actions step (Core p175). A ship still under power and in fair shape they stay alongside, shooting at its drive; one they can't catch or clamp on to, and won't shoot at, they give up on after ten rounds. A boarding the player resists is settled by the Core Rulebook's quick rule (p175): the crew against the boarders. If the pirates win, they loot as above; if they lose, they flee.
- **The end of a fight.** The ship wins when the pirates break off out of sensor range, are disabled, or are destroyed. It escapes by opening to beyond Distant range and losing them, or by jumping once clear of the 100-diameter limit with a plot ready. It loses by surrendering or by losing a boarding. Only a destroyed ship ends the game.
- **The first version.** The Core Rulebook's round: initiative (Pilot, Thrust, the captain's Tactics and Leadership), the Manoeuvre, Attack and Actions steps, turret weapons, sandcasters and point defence, evasive action, sensor locks and electronic warfare, critical hits by location and severity, repairs in combat, and the quick boarding rule. Missiles too if either ship carries them. Later: torpedoes, bays, fighters, stealth, fleets, and attacking ships that aren't pirates (and what the law makes of it).
- **The ships.** The ship's weapons, armour and sensors come from its Ship-Design design. Pirates fly armed designs from the same catalogue (the book's armed free traders and scouts, and corsairs), crewed at skill 1 or 2.

Built so far (src/shared/combat): the ships and crews (ships.ts: mounts with their weapon groups, sand and missiles from the design; the player's duties taken by whoever sits at each console, else the best aboard; pirates in Free Traders and Scout/Couriers fitted with a pulse laser and sandcaster, Far Traders, Safari Ships and now and then a Corsair, with 4 to 9 raiders aboard), the engine (engine.ts: the hail, the round and its steps, every action and reaction above, missiles, damage, critical hits with their effects, docking and the quick boarding rule, the endings; seeded dice so a fight can be saved and resumed; every roll logged with its DMs) and the pirates' mind (pirates.ts). Played out 200 times each against the Far Trader, with a fixed strategy standing in for the player, three refinements came out of it:

- The book's sustained-damage rule (a Severity 1 critical hit for every further 10% of hull lost) cascades on a small ship, whose hull critical hits escalate. Pirates who want the ship hold fire once its hull is down to 60% until they're within Short, and then only aim at its drive and then its guns; with both out they stop and board.
- Ships of equal Thrust can't close on each other (as the book says). Pirates give up a chase that has gained nothing in ten rounds.
- Pirates who break off with nobody chasing them are gone two rounds later.

A turret holding different weapons uses only one type a round (Core p169), so a double turret's sand and pulse laser exclude each other: sand cast before the turret fires costs its shot that round, and a turret that has fired can't cast sand. Sand may be cast any number of times a round, a canister each time. A laser used for point defence can't fire that round (Core p171). Pirates pay for sand with their shot only when they're hurt (hull at 80% or less), the shot is aimed, they're running, or they're holding fire anyway. The Free Trader's design has no turret, so pirate Free Traders are given a double turret with a pulse laser and a sandcaster.

With all of that (after the second rules pass below): fighting to the end loses the ship about 3 times in 200, running 5 in 200, surrendering once the hull is down to a third 1 in 200; the pirates break off about three times in four. A crew with no marines on duty loses most boarding fights (the book's DM−2). A fight lasts about 8 to 12 rounds (an hour or so), 51 at most.

After the rules audit (docs/combat-audit.md): an overloaded drive gives its +1 Thrust in the next round; a patch made under fire gives way after 1D hours and the hit comes back (a new hit there carries on from its Severity and blows the patch); a turret reloaded from the magazine (what the design carries beyond the turrets' 12 missiles a rack and 20 canisters) sits out the next round; Jump out is barred once the jump drive is out, the power plant is down to 0 or the fuel lost leaves too little for the jump; the pirates' sensor operator jams missiles it has seen coming.

Second rules pass (docs/combat-audit.md, section 2): evasive action uses all the Thrust not spent on movement; Thrust banked towards a band change survives a round with no movement; the captain (one person) rolls Tactics (naval) only if trained, and its full Effect counts; "Hull Severity increased" results raise the Hull location's Severity, so they do dice of damage, and all hull damage counts towards the extra hit for each tenth lost; Weapon hits at Severity 5 and 6 blow up D3 and 1D weapons; fuel leaks run on (1D tons an hour or a round) until patched; sensor damage is DM−2 to every sensor check, and a lock is lost only when the target is beyond what the sensors can still see; no power, no sensor actions; point defence removes the Effect (not one more), and only from turret lasers (not barbettes or fixed mounts); one salvo per ship a round; missile hits score critical hits on Effect 6+; missiles nobody has seen can't be shot down or dodged, and each round there's an Average (8+) check to spot them; destroyed systems can't be patched under fire, and a turret patched under fire gives way after 1D hours like any patch; the boarding table is the book's in full (7+ storms the ship at once; 4-6 takes 1D and 2D rounds of pacifying; -7 or worse routs the boarders, and the crew may board back at DM+4 and take the pirate ship); the jump out of a fight is made at once, a level harder (DM−2), with the usual misjump risk, and may be tried inside a jump shadow at DM−4. After the fight, faults keep their Severity and which turret; only damage that is new becomes a fault; a destroyed jump drive or turret is replaced at a shipyard at its price (1D days), not mended with spares. Pirates now hold their fire from 70% hull at range and below 40% even up close (the book is silent: tuned so they rarely wreck what they came for).

Beaten pirates (encounters.ts pirateSalvage, house rules on the Salvage table): a wreck's surviving turrets are stripped and sold for 2D × 5% of their price new (less for damage), what is left in her tanks is pumped across, and the rest is searched on the Salvage table at DM−2. A disabled pirate's crew surrender: a bounty of Cr2D × 5,000 for them, and the ship is a prize, the claim sold for 2D MCr (the book's repairable-ship result).

Dogfights (Core pp173-174; engine.ts resolveDogfight): within Close or Adjacent, unless one ship is docked, has surrendered or has no Thrust, the fight goes to six-second rounds with no Manoeuvre or Actions step. Each round both pilots commit Thrust (+1 a point to the opposed Pilot check; what is kept back dodges, as evasive action), with the size DMs (DM−1 from 50 tons, −2 from 100, −1 more each 100 tons beyond) and last round's winner adding that round's own margin (it doesn't snowball). The winner gets DM+2 to attacks that round and the loser DM−2; on a draw fixed mounts can't bear. Breaking away (to Short) needs more Thrust than the other, or the other letting you go (wanting out too, or with no gun left to hold you with). The winner chooses Close or Adjacent; pirates who win alongside with more Thrust than their target clamp on, and board in the next six-minute round's Actions step. Repairs, sensor locks and a jump wait until the dogfight is over; missiles in flight don't come nearer during it. The clock moves six seconds a round. With dogfights: fighting to the end loses the ship about 4 times in 200, running 6, surrendering at a third 1; about a quarter of fights have a dogfight, of five rounds or so.

Repairs at a shipyard (class A or B starport; house rule, the book pricing only the parts): instead of the crew's repairs with spares from the hold, the yard can mend all lost hull points and every fault short of a destroyed part, at the spares price for the parts (a ton a hull point, a ton per point of a fault's Severity) plus 10% for the labour (and the bank's surcharge if the ship is flagged), in a quarter of an hour a hull point and two hours a fault, as a task. Destroyed parts are replaced separately, at their price. Repairs by the crew take Engineer at the matching speciality (0 otherwise) or Mechanic in full, by whoever aboard is best (Core pp57, 159); short of spares only the better rolls succeed, and Engineering shows those odds.

When an encounter is settled (salvage, a rescue, a find left alone), what came of it stays at Piloting until dismissed. Engineering names who would make each repair, with the skill and the chance of a try: the hull patching, each fault, and in a fight each hit in the damage report.

The Weapons station shows a fight in place of its range plot: the range bands with both ships, their hull bars and missiles in flight, and beams, hits, critical hits, sand and point defence animated as the log reports them; under it the log, each line opening to show its dice and DMs. Beside them: red alert, the range, the step and whose move it is, the actions open now (a reaction first when one is asked for, naming the weapon and what it's aimed at; greyed choices say why), and both ships' hull, armour, Thrust, lock, weapons and damage. The fight is kept in the saved game and carries on after a reload.

On the bridge (src/bridge/redalert.ts, pirate.ts): red alert turns the bridge's lamps red, pulsing every two seconds, and the panel at the top right names the pirate and its range until the fight is over. The pirate ship is outside the windows at its true size for the range: a procedural hull of its type (a Scout's wedge, a trader's lifting body, a Safari Ship's dome, a Corsair's lean hull), its length from its tonnage, with lit ports, running lights, a turret that flashes as it fires and the glow of its drive while it manoeuvres. It sits 300 m off at Adjacent, 90 m alongside once docked, and 3 km off at Close, where a 50 m ship is a few pixels long. Further off it is only a point of sunlight, bright at Short and faint at Medium; beyond that only the sensors see it. A change of band eases over a few seconds.

Engineering shows a damage report above its usual screen while a fight is on: hull points, armour against as built, Thrust now, each turret's state and ammunition, fuel and cargo lost, people hurt, and a row for each critical hit with its Severity, what it does now, and whether it is waiting for repair, being worked on (with the bonus the next try gets), patched (holding for 1D hours) or beyond repair in a fight. Repairs are still ordered from Weapons.

In the game (src/shared/combat/game.ts): a pirate encounter (the Space Encounters table's 11, 21 and 61) starts a fight at Medium or Long range, and the trap behind a false distress call springs one at Close; the terminal goes to Weapons. The fight holds the game's clock (any fast-forward stopped; Resume and the HUD's fast-forwards are put away, and jumps and trips wait) and moves it on six minutes a round, a round cut short included; trips, tasks and the idle clock all carry on by that much. A fight saved mid-way carries on after a reload. When it is stood down its outcome is applied and the clock runs again:

- The hull points lost stay lost. Critical hits, patched or not (a patch holds only hours), become faults to repair: a drive hit costs a point of Thrust for each Severity past the first (all of it from Severity 5), and the jump drive, power plant and each damaged turret become a fault each. Sensor, bridge and armour hits, and a Severity 1 drive hit (handling only), are patched up by the crew afterwards.
- Fuel lost from holed tanks and cargo lost to hits come off what is aboard.
- If the pirates win (the ship heaves to, surrenders or is boarded), they take the most valuable cargo first, as far as their hold goes: spare parts, then trade goods by value, then freight; never the mail. They also take a quarter of the credits.
- A pirate ship destroyed or disabled is left to salvage, as an encounter waiting on the captain.
- Jumping out makes the jump as Astrogation would.
- The ship destroyed ends the game.

Everything goes in the ship's log.

## Not yet discussed

- The core gameplay loop: what the player does from minute to minute and from week to week.
- How the player starts: with a ship and mortgage, the result of mustering out, or something else.
- Personal combat. (Ship combat is designed above.)
- Story: a main campaign, a sandbox, or both.
- Whether the player can leave their seat, walk the ship or go down to a starport.
- What the star map shows: borders, X-boat routes, trade lanes, travel zones. Whether it zooms smoothly from sector to planet.
- Platforms: Windows only, or Mac and Linux too.

Settled since: trade depth (speculative trade, freight, passengers, mail, running costs and smuggling are all in, the seventh to tenth passes); the crew appear on the bridge as 3D figures (Quaternius, see Art); the star map sits on the Astrogation terminal.

## Technology

Things the choice has to satisfy:

- Two monitors, with a terminal on the second.
- High-quality 3D for the bridge and the view outside.
- Reuse of the TypeScript engines in PlanetHex, Traveller-Ship-Design and Traveller-Char-Gen.
- A free download.

Two monitors and the graphics target both favour an installable app over a browser game. Free art also favours Unreal, because most of the best free assets come as Unreal files (see Art sources). The options so far:

| Option | Engine reuse | Graphics ceiling |
| --- | --- | --- |
| TypeScript app (Electron or Tauri) with a WebGPU renderer such as Babylon.js | Direct | Good, below Unreal or Unity |
| Unreal or Unity | Port the engines to C++ or C#, or embed a JavaScript runtime | Highest |
| Hybrid: Unreal or Unity draws the bridge and the view outside, and the terminals are web interfaces running the TypeScript engines | Direct for the terminals | Highest for 3D |

Unreal is ruled out for now: the development laptop has a 4 GB NVIDIA T600, which cannot run Unreal 5 at the quality the game is aiming for. The remaining candidates were Electron + Babylon.js, Godot 4 and Unity 6. Chosen: Electron + Babylon.js, which the game is built on.

### First build (2026-11-16)

The game began as a test of Electron + Babylon.js, and grew from there (the source is at the top of this repository: `src/`, `electron/`, `public/`). The first build had one small-ship bridge built from the Quaternius Modular Sci-Fi MegaKit (CC0), five clickable consoles with live screens, sunlight and shadows through the windows, generated stars and a placeholder planet, and a terminal window on the second monitor with a star map drawn without hexes.

On the T600 at 1920 x 1009 with no frame cap it ran at about 127 fps on high quality, 224 on medium and 339 on low. Two windows on two monitors worked with no workarounds. Its README lists the controls and credits.

Second pass, after the first look:

- The front half of the bridge is now a tall glass canopy: upright glass from a low sill, then a band sloping in to a raised roof. The frames are slim; the kit's window walls had heavy cross-bracing.
- Three desks with five positions: Piloting and Astrogation side by side facing forward, Broker and Engineering on the port corner, Weapons on the starboard corner.
- The view is from a captain's chair at the back, so all five positions are in sight. The mouse wheel zooms.
- Every position has an empty chair. Whether crew sit in them is still open.
- Changing station on the terminal turns the bridge view to that console.
- Frame rate after these changes is not yet measured: during testing the GPU was clocked down to 300 MHz and shared with a second copy of the game.

Third pass: real data from PlanetHex.

- The universe is read from the player's PlanetHex `Spinward Marches.sector` file, through PlanetHex's own code (439 worlds, routes and borders, read in about 40 ms).
- Astrogation shows the whole sector without hexes: stars coloured by spectral class, polities as soft territory, X-boat routes, the Jump-2 range as a disc. Clicking a system plots the fewest-jumps course, with fuel for each jump and where to refuel. The Jump button moves the ship and the date on a week.
- Piloting shows the current system as PlanetHex generates it: star, orbits, worlds, belts, gas giants with their moons, where each body is on today's date, the habitable zone and the star's jump shadow. Clicking a body gives its distance and travel time at the ship's thrust, and the panel gives how far the ship must run to clear every jump shadow.
- The world outside the window is the current main world, drawn from PlanetHex's equirectangular plate, with its cloud cover and an atmosphere rim to match the profile. It changes when the ship jumps.
- Fuel, cargo, condition, maintenance and faults are tracked, and each console's LED bar shows one of them.
- The game uses PlanetHex's source directly from its checkout beside this repository. It still has to settle how the repositories share code.

Fourth pass: travel, time and the ship's own figures.

- The ship is the Far Trader from the Traveller-Ship-Design catalogue, worked out by that repository's engine. Its Thrust, jump rating, fuel tankage and cargo space come from the design's sheet, so travel times use its manoeuvre drive.
- Time runs in hours as well as days. Systems are placed by PlanetHex's imperial date, with the hour added as a fraction of a day, so bodies are where PlanetHex puts them at that moment. The world outside turns with the clock, a whole turn per local day.
- The ship is either in orbit at the main world or out at the jump point. Piloting finds the nearest point clear of the jump shadows the ship is actually in (the world's own; the star's or a gas giant's only when the world is inside those too), names them, and has a button to travel there (burning all the way) or back to orbit (arriving at rest); the clock moves on by the travel time.
- Astrogation will only jump from clear of the jump shadow. A jump takes a week and arrives at the new system's jump point; refuelling is done from orbit and takes a day.
- The Piloting map is to scale, and can be zoomed (wheel), panned (drag), rotated and tilted (right-drag); S centres on the ship, A shows the whole system, double-clicking a body centres on it. Every world and gas giant has its jump shadow drawn to scale, and it appears only once it is bigger than the body's own dot. There is no single jump point: anywhere outside the shadows the ship is in will do, so only the shadows are shown.
- Piloting shows gas giants' moons (PlanetHex's, with their profiles) and the main world's starport: class, fuel, shipyard, repairs and bases, and a highport where there is one. PlanetHex says nothing of where moons orbit or whether a port has a highport, so the game places moons a few giant-diameters out, turning with the clock, and gives every class A port a highport and rolls the rest from the world's seed with the Mongoose 2e chances (B 8+, C 10+, D 12+ on 2D). The ship docks at the highport when there is one. Moons and the highport appear once zoomed in far enough to tell them apart.
- The bridge has a HUD at top right: the current system, where the ship is in it, and the imperial date and time.
- The clouds are painted into the world's texture instead of a separate shell, which flickered against the surface at that distance.

Fifth pass: getting about a system.

- The ship is always somewhere definite: docked at the highport, landed at a starport, in orbit round any planet or moon, or clear of the jump shadows near one. A new game starts docked at Regina Highport.
- Piloting can send the ship to any body: into orbit, to land at its starport (worlds and moons with a port, A to H, and a streamlined hull where there is air), or to dock at the highport; and from where it is, lift off, undock, or travel clear of the shadows. Travel times are PlanetHex's at the ship's Thrust, plus an hour to land or lift off and half an hour to dock or undock.
- Manoeuvres happen in real time: the clock runs, the ship moves along its course on the Piloting map, and through the canopy the old moving starfield streams past, faster to turnover and slower as the ship brakes, with the ship pointing the same way throughout. The world behind shrinks and the one ahead grows. The bridge HUD shows the destination, speed, ETA and time to go, and a fast-forward icon plays the rest of the trip in a few seconds (the clock still moves on by all of it).
- The ship faces its destination: setting out, it turns (the sky, stars and sun swing round and the world left behind goes out of view astern); under way it keeps facing forward through turnover, with a marker on the canopy over the destination and its distance; arriving, a short turn brings the body to where it sits in orbit.
- Sunlight inside the bridge comes only through the canopy: as the ship turns its back on the sun, the bridge's sunlight and its shadows fade out (they had flickered with the sun astern), while worlds and the station keep their own light from the true sun. The streaming starfield shows only at speed, thinly, and never in the cone dead ahead where the destination is.
- Docking, undocking, landing and lifting off move the ship nowhere on the map, so they play out in about twenty seconds (the clock still moves on by the full time) and the HUD names them. Real trips say where they are going: a starport, orbit round a body, the highport, or deep space clear of a jump shadow. Heading out to deep space the ship burns all the way rather than braking, and the world it leaves stays astern. The starfield follows the real speed on a log scale, so acceleration shows from the first moment.
- Each system has its own sky, drawn once on arriving and shown wherever the ship is in it (as Elite Dangerous does): the galactic band, the same everywhere; random stars, not on the map, spread over the whole sky and seeded by the system; and the sector's systems within eight parsecs, in their true directions along the band (the map is a slice of the galactic disc), each given a small fixed height off the plane so they are not in a ruled line, coloured by star type and as bright as their luminosity and distance make them.
- Astrogation only jumps from clear of the shadows.
- Jumping follows the Mongoose 2e procedure. Astrogation chooses where in the destination system to aim (the main world by default, or any world, gas giant or moon) and plots the jump: Easy (4+) Astrogation, EDU, -1 per parsec, 10 to 60 minutes, plotting again on a failure. Jumping, the engineer diverts power (Average (8+) Engineer (J-drive), EDU) and its Effect goes on the jump roll: 8+ is accurate, and the ship emerges on the edge of the target's jump shadow (the 2e book: "outside or on the verge of the hundred-diameter limit"; never inside); 1 to 7 is inaccurate, and it emerges somewhere in the inner system, clear of every shadow, a long flight from the target; 0 or less is a misjump, 1D x 1D parsecs off course to whatever system lies there. Jumps last 148 + 6D hours. The rolls are made on setting out and shown in Astrogation after emerging. The checks use the crew's own skills and characteristics (see below).
- A jump takes a week, in real time like any other travel, with jump space through the canopy the whole way: a flash going in, a flash coming out at the new system. The bridge HUD shows the ETA and time to emerging, and its fast-forward plays the rest in about fifteen seconds. Jump space is drawn by a shader in one of three styles, each varied by a seed so no two jumps look the same: Vortex (a spiralling tunnel of blue cloud with gold streaks and the odd flicker of lightning, after the time vortex of Doctor Who), Ink (a near-black void of oily violet and teal shapes folding into each other, with glowing rims, finer wisps and faint motes rushing past) and Membrane (a dark tunnel of drifting cells outlined in pulsing bioluminescent green). The sun goes out; the bridge is lit only by the glow from outside. All three stream towards and past the ship, so there is a sense of going forward, and the tunnels have no end: they fade into a haze far ahead. J on the bridge previews each style in turn. Jumps show Ink by default; the choice (one style, or random) is on the Settings tab.
- Refuelling: at a starport, docked or landed, fuel is bought (refined Cr500 a ton at A and B, unrefined Cr100 at C, D, F and G); in orbit round a gas giant it is skimmed for nothing if the ship has fuel scoops and a fuel processor (the Far Trader has both), taking a few hours plus a day per 20 tons per ton of processor. The ship has a credit balance, starting at Cr100,000.
- The bridge view follows the ship: the world or moon from PlanetHex, a banded gas giant, the highport alongside when docked (built in code: a ring, which no longer spins, spokes, lit windows, solar wings, blinking navigation lights), the downport's lights on the world below when docked or in orbit, and on the ground a sky to match the air, the land's colour, the pad and the port's buildings. The landed view is rough.

## To do

Small to medium, the rules already clear:


Needs a decision first:

- Refuelling from a world's oceans or ice (water is fuel once processed): how it should work, and how the world's hydrographics limit it.

Big pieces:

- Trade lanes from Far Trader's numbers on the star map, and NPC traders on them.
- Ship combat beyond pirates: hostile ships (encounters 24 and 51) still only shadow the ship; attacking other ships, and what the law makes of it; torpedoes, bays, fighters, stealth and fleets.
- The landed view's time of day (the sun from the world's day and the port's longitude, night lights) and weather (from PlanetHex's climate and clouds: overcast, rain, snow, fog, dust).
- Figures for the other species (Aslan, Vargr and the rest are drawn as humans).

To look at in play (built and type-checked, not yet seen running, the browser pane being hidden):

- The ship's turn through a fast-forwarded trip, and the turn on arrival spread over the approach.
- Skimming: the giant staying in view through the dive, and the horizon at each bridge's window middle.
- The asteroid belt in orbit and docked (landed was checked at Macene).

Sixth pass: the crew from Traveller-Char-Gen.

- The crew are the posts the ship design calls for (the Far Trader's sheet: pilot, astrogator, engineer, gunner, steward), each filled by Char-Gen's crew roller: full lifepath NPCs rolled until one has the post's skill. Species are drawn as Char-Gen draws them for NPCs. Engineers are rolled for any of j-drive, m-drive or power, as Char-Gen does by default, so they come with a mix of specialities; their post skill and pay follow the best of the three, and the jump check uses j-drive (Engineer 0 for an engineer trained only in another). The crew are seeded per game, rolled once (about 50 ms) and kept.
- Admin has its own seat on the bridge, beside Weapons on the starboard desk (which now seats two, like the port one), with a screen, a chair and an LED bar for the ship's credits. Its terminal tab (key 6) lists the crew with post, species, age, UPP, post skill and salary, and the payroll; each member's careers and skills are a click away.
- Each station shows who is at its console and their skill for it.
- Crew can be replaced at a starport (docked at the highport or landed): Replace lists four applicants for the post at that port, rolled by Char-Gen. Each port has a fresh list for each post every week (weeks counted from 001-1105); whoever is hired leaves it and the crew member let go joins it, looking for a berth, or loads a character saved from Char-Gen (a .traveller file); whoever is hired takes the post at their own skill and pay.
- Every crew member and applicant shows their mustering-out benefits (ship shares, cash, pension, TAS membership, ships with the mortgage share paid, weapons and gear), and the office totals the crew's ship shares, to count against the ship's mortgage once the game has one. Char-Gen's full record (characteristics, careers, skills, finances, people, traits) and their history, term by term, sit under a Full record expander.
- Two settings (off by default) pool the crew's mustering-out benefits into the ship. Pooling credits treats the ship's account as a pot held in units: the account's funds when pooling begins are the ship's own units, and a crew member's mustering-out cash buys units at what a unit is worth when they join. When they leave they cash their units in at what a unit is worth then, so they take their part of any profit or loss with them. Pooling ship shares counts each member's shares towards the ship (against the mortgage, once there is one) while they are aboard; they take them when they leave. The office shows the crew's part of the account, what a unit is worth, and each member's holding (paid in, now worth). Turning a setting off cashes everyone out; turning it on buys them in.
- The Settings tab's Game section can change anything, mid-game too (it is a game, not the law): the ship's name; its design, from the designer's 40 (its four High Guard ships and its catalogue) or a .ship file saved from Traveller-Ship-Design, which reloads both windows (fuel is trimmed to the new tanks). Nobody is rolled for the new design: its posts that nobody holds show as vacant in Admin, each with a Hire button at a starport, and crew the design has no post for are listed apart, to be given a vacant post (at their skill and pay for it) or let go at a starport, where they join the port's applicants; the imperial date and time; where the ship is, by subsector, system and place (docked, landed, in orbit or clear of the shadows), which ends any manoeuvre, jump or plotted course; the credits; and the universe itself, a PlanetHex .sector or .subsector file loaded from disk and kept in IndexedDB for both windows (the ship stays in the same hex if the new file has a world there, else moves to its first class A port), with a button to go back to the default file.
- The terminal has a Settings tab (key 0) for graphics quality (High, Medium, Low; Q on the bridge still cycles it and saves the choice), the jump-space style (Vortex, Ink, Membrane, or a different one each jump), where the terminal opens (automatic: its own window on a second monitor, a pop-up over the bridge otherwise; always its own window, beside the bridge on one monitor; or always a pop-up, which closes the terminal window), paying salaries automatically, and pooling ship shares and credits. Changes take effect at once in both windows; the terminal choice applies the next time a station is opened from the bridge.
- Salaries fall due every four weeks, counted from the day the game began. When pay is due, the terminal header and the bridge HUD show what is owed with a Pay button, and the office shows it with the days overdue (or, when nothing is owed, the next pay day). Unpaid months add up. Pay is refused if the account cannot cover it. An auto-pay setting (off by default) pays as salaries fall due.
- The jump checks use the real crew: the astrogator's Astrogation and EDU to plot, the engineer's Engineer (j-drive) and EDU to divert power.
- Who sits where is chosen by the game: at each console, the best of its post's holders at its work (skill plus characteristic DM). Choosing by hand came in the eleventh pass. (What happens when the crew go unpaid came in the ninth pass.)


Seventh pass: trade.

- Mongoose 2022 rules for everything the player sees (CRB pp238-245), as data with page numbers (`src/shared/trade/tables.ts`), and GURPS Far Trader's trade numbers underneath (`fartrader.ts`, PyRoute's formulas): a World Trade Number per world and a Bilateral Trade Number per pair, named the way Traveller Map's trade overlay names routes. A route's BTN is the referee's DM to freight traffic (BTN 8 as the book; busier routes up to +2, quiet ones down to -2).
- Every roll is seeded by the world, the four-week period and what it is for, so a market is the same all period and a new period brings a new one; reloading or asking again changes nothing.
- The Broker station is the trading desk, at a starport (docked at the highport or landed). The market lists what the supplier has (every Common good, the Trade goods the world's codes produce, a random extra roll per Population digit; less on small worlds, more on big ones), at the supplier's price for the period. Illegal goods and Exotics are left out until there is a black market.
- So the player does not have to keep a spreadsheet, each good shows the expected sale price at the worlds within two jumps (three if nothing nearer pays) where it would make a profit, the best first and the next few quietly, and the market is ordered by the profit the ship could make with its hold space and credits. Goods in the hold show what they are offered here and where they would sell better.
- The crew's best Broker deals; a local broker can be hired at each world for the period (Broker 2D/3, +2, 10% of every deal), and the panel says whether they beat the crew's.
- Freight and mail for each world within one jump: lots grouped by size, those too big for the hold left out; mail all or none. Freight is due in 21 days. Both are delivered and paid for automatically on docking or landing at the destination, with the book's cut for late freight. A log keeps the latest dealings.
- The hold holds lots (goods, freight, mail) in place of a single tonnage; the Broker LED bar shows how full it is.
- The Core Rulebook's salary table (p154) pays a gunner Cr1,000; Char-Gen pays Cr2,000, from High Guard (p24). The game uses Char-Gen's.

Eighth pass: Engineering, the status and maintenance desk.

- The power sliders are gone (Mongoose has no such mechanic; they only moved two LED bars). Engineering shows the ship's state from its design: hull and hull points, Thrust, Jump, power, fuel, hold and spare parts.
- Fuel can be bought there as well as at Piloting (CRB pp154, 156-157, 185, 257): refined at Cr500 a ton at class A and B starports, unrefined at Cr100 at C and D, 1D hours; skimmed unrefined from a gas giant with fuel scoops, 1D hours (no processor needed). A fuel processor refines 20 tons a day per ton of processor, so it can refine what was skimmed or bought unrefined. The tanks keep track of how much is unrefined: it is burnt first, and any aboard is DM-2 on the jump roll. Each period of maintenance skipped is DM-1 on it too, and jumping inside the 100-diameter limit is DM-4, as the book has it.
- Mortgage (Core Rulebook): the bank lends the ship's price less the ship shares counting against it, and is paid 1/240 of that every four weeks for 480 payments, twice what it lent. Three numbers are kept apart: the price (the design's), the amount repaid (only Settings can change it; Admin pays), and the ship shares, which come and go with the crew who pool them. Payments are worked out afresh from those. Falling behind (house rule): each missed payment costs a 10% late fee; two behind, the bank flags the ship (10% more for fuel, spares and overhauls, and no freight or mail contracts, at Imperial class A and B starports); three behind, a final demand of 28 days; ignored, the ship is repossessed at the next class A or B starport and sold for half its price, any surplus to the account, and the stations close until another ship is chosen in Settings. Refinancing at a class A or B starport rolls the arrears, fees and a 2% charge into the loan and cuts the payments by a quarter (more of them, more in all), and clears the flag and demand.
- Skimming a gas giant is shown on the bridge while the "Skimming fuel" task runs (bridge/skim.ts), following the task so a fast-forward speeds it up: a dive (the giant swells), the skim (level over the cloud tops, the horizon across the middle of the window ahead; a cloud deck in the giant's own texture and colours racing past below, a haze band at the horizon, cloud puffs and wisps whipping by, a little buffeting) and a climb back to orbit.
- Piloting's system map marks every starport with a ring in its class colour and the class after the name ("Regina starport A").
- Shipyard (Broker, docked or landed at a class A or B starport; Core Rulebook p188 for what yards build, the Outdated Ships and Spacecraft Quirks tables; stock is a house rule): class A builds any starship new at full price and has 1D-2 used ships (DM-2 on age: younger, sound, no faults); class B builds no starships and has 1D-1 used ones (DM+1: older, hull 70-95%, a fault or two). Used stock is trader-sized (600 t or less), rolled per port and four-week period. The old ship trades in at 75% of its price less what is still owed of its loan (not the interest to come); the new ship starts its own mortgage on its price. Quirks with effects so far: maintenance halved or doubled, DM-1 to repairs, DM-1 to Broker (black-listed); the rest are listed only.
- Freight and mail go to worlds up to two jumps away, along courses the ship can refuel on (shared/route.ts). Freight pays the book's rate for the parsecs travelled in all (2 + 2 pc pays the 4 pc rate, Cr4,400 a ton; the table stops at 6 pc), the traffic roll takes DM-1 a parsec past the first, and it is due in 21 days a jump. The book's lots are rolled as it says and added up: the player takes any number of tons up to the total (simplified; partial lots allowed). Mail stays all or nothing, by the book.
- Astrogation plots only courses the fuel allows: each jump within the drive and the tanks, filling up at systems with starport fuel (A to D) or a gas giant the ship can skim. A system with neither is only a stop if there's enough fuel to go on from it. When the only courses are through systems that can't refuel the ship, it says so.
- The game clock always runs. With nothing under way it runs in real time, an hour an hour (game.ts: idleSince, now(), and writeGame bringing it up to date): the plant burns fuel, the processor refines, pay days come round. Trips, jumps and tasks keep their own time and can be fast-forwarded. P (or the pause button on the bridge HUD and the terminal header) pauses the game: the clock, trips, jumps and tasks all stand still until it is resumed (clock.ts).
- Times the rules give in dice are spans, not whole steps: each die is a random time between 0 and 6 (rules.ts spanD), added up. 1D hours can be 20 minutes or 5.7 hours; a jump's 148 + 6D hours varies smoothly; plotting (1D × 10 minutes) takes up to an hour.
- Every roll that takes time is a task: refuelling, refining, a broker's deal (buying or selling goods: a Broker check, 1D hours, CRB p66), plotting a jump (10 to 60 minutes; done on the way if the ship is already under way), repairing a fault (1D hours) and patching the hull (an hour a point). Their outcome is rolled at the start and lands when they end. They are tasks the ship is busy with where it is, in real time like travel, several at once. The bridge HUD lists them, soonest done first, each with a fast-forward to its end; fuel is in the tanks when its task ends, and the clock moves on when the last one does. The ship cannot leave or jump while busy. Loading freight takes no time (the book gives none).
- Fuel: a jump uses refined fuel if there is enough of it; if not, the unrefined goes first, and any unrefined in the jump (alone or in a mix) is DM-2. Class A and B ports sell refined and unrefined, C, D, F and G unrefined only. A fuel processor refines unrefined fuel on its own as game time passes (20 t a day per ton of processor), wherever the ship is, in port, under way or in jump. The bridge HUD shows the time left and can fast-forward to it (a short wait task). Engineering shows refined and unrefined tons, and the Astrogation LED shows refined fuel in its usual colour with unrefined stacked above it in orange. The power plant burns its fuel as time passes (the design's plant fuel over its weeks of operation), unrefined first.
- Dumping freight or mail (house rule; the book is silent): freight pays nothing, the shipper is owed the freight fee in compensation, and that world ships no freight with you for three months (91 days). Mail pays nothing and the post office gives the ship no mail anywhere for a year.
- The broker's "expected" price is the average of the 3D roll, so each prospect also shows the chance the offer there covers what was paid.
- The ship's office graphs the account: a point each time the balance changes.
- Maintenance by the rules (CRB p154): the design's figure every four weeks, falling due like the salaries, with a Pay button on Engineering, in the terminal header and on the bridge HUD, and an auto-pay setting. While it is skipped, every later period rolls 2D + the periods skipped; on 8+ the Poor Maintenance table breaks something: a fuel leak, the manoeuvre drive (Thrust -1), the jump drive (no jumps until repaired), a weapon, or the power plant (hull damage too). Once a year the maintenance should be done at a shipyard (class A or B): Overhaul there; each period it is overdue counts as one skipped.
- Repairs (CRB p159): an Average (8+) Engineer check with the matching speciality (Mechanic for weapons), 1D hours, and spare parts by its Effect, up to a ton; hull points take a Routine (6+) Mechanic check and a ton of spares each. Spare parts cost Cr100,000 a ton at any starport and travel in the hold.
- The side panel shows the engineer's chance on the jump-drive check and the last jump's rolls. Running costs per period are totalled (salaries and maintenance so far).

Ninth pass: the crew, the books and getting about.

- Piloting can change course or turn back part-way through a trip; the time allows for the speed the ship already has. A running jump plot can be cancelled or replaced, and a jump aimed at a gas giant or moon names it in the task, the Jump button and the HUD.
- The bridge builds each body's look ahead of need: where a trip or jump is going first, then the rest of the system.
- The checks and the bridge chairs go to whoever rolls best for them, skill plus characteristic DM; the crew list and records show each post's characteristic DM, and records show the post's skills first, highlighted.
- "Show crew avatars" (Settings, on by default) switches both the figures in the bridge chairs and the pictures in the ship's office.
- A ship from mustering out counts as ship shares: its price times the part of its mortgage paid, a share to each MCr1.
- Trade goods have a guide (the i by the name): where the good comes from, the book's purchase and sale DMs, the best worlds within two jumps to buy and sell with the reason, and how the DMs work.
- The account graph and balance count cargo at what was paid for it.
- Life support (CRB p154: Cr1,000 a stateroom, used or not, and Cr1,000 a crew member) falls due with the maintenance, as one bill. Berthing (CRB pp154, 257) is weekly while docked or landed at a starport: 1D x Cr1,000 at class A, Cr500 at B, Cr100 at C, Cr10 at D, nothing at E or X, charged on arriving and each week after.
- The gas-giant skim's cloud deck glows in proportion to the giant's own brightness: dimmer over a pale giant, brighter over a dark one.
- The save game lives in %APPDATA%\TravellerOne (the app's own name); the first start copied it from the folder Electron had named after the package.

Passengers (CRB pp238-240):

- Broker offers passengers to each world within two jumps, beside its freight and mail: high, middle, basic and low passage. How many want each passage is a 2D roll on the Passenger Traffic table (its own bands, not freight's): the Effect of the crew's best Broker, Carouse or Streetwise check (8+), the chief steward's Steward skill, both worlds' population, starport and travel zone, -1 a parsec past the first, high -4 and low +1, and the route's traffic DM from Far Trader's numbers. Seeded by the worlds and the period, less those already taken.
- Room comes from the design: high and middle take a stateroom each, basic two to a stateroom or, once the staterooms are full, two tons of the hold each (the book: "two tons of spare room"), low a low berth; the crew take their staterooms first (two to a room if the design has double occupancy). High passengers bring a ton of luggage each, in the hold.
- High and middle passengers need stewards (High Guard's crew rule, the one Traveller-Ship-Design sizes the crew by): one for every 10 high and every 100 middle, counting the crew holding the steward post. (At first this was a house rule on the chief steward's skill: Steward 0 for up to 9 high passengers, each full 10 a level more.)
- Fares are the book's for the parsecs travelled, all legs together, paid on boarding, less their life support (house rule: Cr500 a stateroom passenger, Cr100 a low passenger).
- They leave on docking or landing at their world, logged. Low passengers are revived first: 2D + the best Medic aboard, 5+ (the classic rule; untrained counts as no DM), and die on a failure.
- Late arrival has no effect, and passengers cannot be put off on the way.
- Checked against the 2022 Core Rulebook (pp238-239): the fares, the Passenger Traffic table and every DM are the book's, the world DMs for both the source and the destination. Neither the Core Rulebook nor High Guard 2022 gives a revival roll for low passage (only that medics revive them, and some die), so 5+ on 2D + Medic is a house rule. The book's 100 kg for a middle passenger and 10 kg for basic and low are left out.

Quirks with effects, and Pilot checks (house rules; the Spacecraft Quirks table names them, the effects are the game's):

- Black-listed: DM-1 to deals, and arriving at a strict port (a Red Zone, or Law Level 9+) the authorities hold the ship on 8+ (2D): a task of 1D days that keeps it in port, or a fine of 1D x Cr5,000 (Piloting) to leave at once.
- Tainted cargo bay: food, drink, live animals and medical goods (Common Consumables, Biochemicals, Live Animals, Luxury Consumables, Medical Supplies, Pharmaceuticals, Spices) lose 1D x 10% of their value when sold; the market marks them.
- Famous trader: DM+1 to passenger and freight traffic, and to deals at worlds the ship has bought or sold at before.
- Damaged thrusters: DM-1 to Pilot checks. Landing at a starport and skimming a gas giant are Routine (6+) Pilot (spacecraft) checks with DEX by the best pilot aboard, also DM-1 for each manoeuvre-drive fault; a failure costs an hour and a hull point, and is logged.

Roles, saved games and the rest:

- Roles: the ship design's crew roles are kept and locked (they can't be removed); more can be added from the standard list (Char-Gen's crew positions, combined ones such as Pilot/Astrogator included) and removed again. One crew member can fill several roles, each a different one; filling more than one of the design's own roles shows a warning, as the crew rules expect one person to each. Hiring is always into a role; someone whose role goes to another, or whose added role is removed, stays aboard with no role until assigned again or let go. Checks and the bridge chairs use every role a person holds; pay follows their main role.
- Unpaid crew (house rule): a month's pay owed is DM-1 on every check the crew make for the ship, two or more DM-2 (deals with a hired local broker excepted). With two or more months owed, arriving at a starport each crew member rolls 2D + the months owed and walks off on 12+, without their pay; the office and the HUD warn of it.
- Broker has three panels: Market (with the hold), Freight, mail and passengers, and Shipyard. The market has a Local view (the best buyers within two jumps) and a Route view (the buyers at the starports on the way to the destination plotted or picked in Astrogation).
- Settings: Save game and Load game (Windows' own dialogs, Documents\TravellerOne by default; a .travellerone file holds the game, crew, applicants and ship design; the game in play autosaves as before), and Start a new game.
- Only one copy of the game runs at a time; starting it again brings the running one forward. A desktop shortcut runs TravellerOne.cmd (the Vite server and both windows).

Traffic and encounters (docs/traffic-research.md; no combat yet):

- Each system's traffic comes from its trade routes (Far Trader's route classes: a BTN 8 route brings about a ship a day, 12+ fifty), capped by what its starport can turn round (A 40 a day, B 15, C 5, D 2, E one in two days; doubled for a world of billions), plus local craft by population, starport and bases. About one and a half days' arrivals are in the system at once, up to 36 tracked, each with a name, type, tonnage, what it is doing and a transponder, placed where the Core Rulebook says ships gather (p155): docked and in orbit at the main world, inbound and outbound between the jump limit and the port, waiting at the jump limit, skimming at gas giants, prospecting in belts, patrolling. They change every six game hours.
- Broker has a Traffic panel: the system's traffic and routes, and each contact by range from the ship, with its range band and what the sensors make of it there (Core p160); ships with transponders on name themselves, the rest need High Guard's Average (8+) Electronics (sensors) check (p77; the Damaged sensors quirk is DM-1 to it). Contacts show on the Piloting map as diamonds (red if unidentified, blue for patrols), named when zoomed in. On the bridge, ships within 1,250 km show outside the canopy (hull, navigation lights, a strobe, a lit drive when thrusting), and the HUD counts the contacts within 50,000 km.
- Encounters (Core pp155-156): the book's 1 in 6 a day away from port and out of jump, rolled hour by hour at the same rate (about 0.76% an hour) so a few hours in space count, then a D66 on the Space Encounters table with the kind of space's DM (near a highport +3). Each comes up at a moment of its own as game time passes, live or fast-forwarded: a fast-forward (a trip's or a task's) stops there and carries on in real time; the game doesn't pause for it. Police hail and scan the ship (fining it if it ignored a distress call within four weeks); distress calls and escape pods can be answered (a few hours: usually survivors and a reward, now and then a pirate's trap, sometimes a wreck to salvage) or ignored; derelicts, junk and dumped cargo can be salvaged by the book's Salvage table (fuel, cargo into the hold, equipment, fittings, a claim on a repairable ship, or a hazard); collisions do 1D hull damage; everything else is logged. Pirates start a fight (Ship combat, above), as does the trap behind a false distress call; hostile ships shadow the ship and break off. Time spent on an encounter under way lengthens the trip.
- Traffic control (house rule): hailed on setting off to dock or land at a class A to D starport, it clears the ship straight in, has it hold off the port for a berth (up to three hours, added to the trip; the HUD says so), or clears it in for a customs inspection on arrival (2 to 7 hours, the ship can't leave meanwhile); busier ports hold more ships and a black-listed ship is inspected more often.
- Weapons has a range plot: the ship at the centre and the traffic around it out to Distant range (300,000 km), on a log scale, with the Core Rulebook's range bands as rings (Medium and Long, the turrets' working ranges, picked out). Click a contact on the plot, or in the list beside it, for what is known of it: name and type if identified, range band and distance, bearing, transponder, tonnage, what it is doing, its drive, what the sensors make out, and whether it is within the turrets' range. Weapons stay safe until there is combat.
- Skip through jump space (Settings, on by default): a jump fast-forwards as soon as it starts, playing in about fifteen seconds instead of a week of real time; the clock still moves on by the whole week, and going in and coming out are shown as ever.
- Another system's map: Piloting has a find box to view any system's map from afar (its bodies where they will be today, its starport, its gas giants and moons; nothing to fly to, and a button back), and Astrogation's destination has a button to open it there.
- Pause is the P key (or the terminal header's button); the bridge HUD shows a Paused line, with Resume, only while the game is paused.
- Admin has three tabs: Accounts (the account and its graph, the mortgage, salaries, ship shares and pooled funds), Crew (the roles and crew), and Ship's log (every entry, newest first; the last 500 are kept). Broker shows only the latest dozen.
- The mortgage can be paid off early (Accounts): what is left of the loan itself, without the interest still to come, plus any late fees; once paid off it stays settled, whatever the ship shares aboard do.
- The annual overhaul keeps the ship in the yard for two weeks (a task, fast-forwardable; berthing is charged weekly meanwhile). The 2022 Core Rulebook (p154) says only that the yearly maintenance is done at a shipyard, and gives no time for it or for the monthly maintenance; two weeks is Classic Traveller's figure (house rule). Monthly maintenance takes no time.

Tenth pass: the black market, smuggling, passengers and the log.

- The black market (Core Rulebook pp241-245 and 255-257; trade/contraband.ts). Goods 61 to 65 are illegal throughout the Imperium; a world's own law bans Advanced Weapons from Law Level 3 (military weapons, the book's example). Where a good is banned it is off the open market, buying and selling: only the black market deals in it. Broker has a Black market tab at a starport on a world of Law Level 1 or more: find a supplier (an Average (8+) Streetwise check, EDU or SOC, 1D days) or hire a fixer (Streetwise 2D/3, DM+2 to the deal, 20% of it, and on a natural 2 an informer). The contact lasts until the ship leaves port. The supplier has the illegal goods the world's trade codes make and one more at random (66, Exotics, is left out: the book leaves it to roleplaying). Prices are the book's; a locally banned good sells at the higher of its Sale DM and the Law Level less the ban's.
- Getting caught. On the first approach to a starport in a system, 2D at or under the Law Level (DM-1 for a black-listed ship) and the police check the ship; an Average (8+) Admin or Streetwise check satisfies them, otherwise they search it, as customs do when traffic control sends them aboard. Police met in space board a ship carrying contraband on 2D at or under the Law Level. An informer has the port police search the ship as it leaves (DM+2). A search finds contraband on 8+ (a house rule: the book has none), DM-4 with concealed smuggling compartments (the older ships' quirk now does something).
- The court. Contraband found is seized, and the case waits on the captain in Piloting (the ship can't leave until it is heard): 2D + the Law Level less the ban's level (0 for the illegal goods), less the Effect of the crew's best Advocate check, on the book's sentencing table. Where it gives a choice the captain picks: a fine (per ton), exile (that world's traffic control turns the ship away for good; a ship in port there is escorted off), or 1D months in prison (the months pass at once, the ship impounded, wages, the mortgage and berthing running on). Years, life or death end the game, with a standby screen. At Law Level 9 the book's sentences are harsh (2D+9 is usually death), so a Lenient courts setting (off by default) caps every sentence at a fine or exile.
- Berthing is charged for every week a stay runs on, however long has passed (a spell in prison, a long task), not just one.
- Ship shares pooled into the ship (Settings) are spent on it when it is paid off, early or by the last payment, or repossessed: they are its value now, or went into the sale, so they can't count again against another ship. Buying another ship at a shipyard carries them over instead: they come out of the old ship (the bank is owed its loan as if they had never been in it) and off the new ship's mortgage, so they count once. Each member's spent shares are kept (ship.spentShares); the crew page shows what they have left. Shares never pooled are kept.
- Passengers have their own Broker tab: the berths and stewards at the top (staterooms free and what they take, the hold's room for basic passengers, low berths, who holds the steward post and how many more high or middle passengers they can take, who is aboard, and the passengers the design was drawn up for, a guide rather than a limit), then the destinations people want, with Local (everywhere within two jumps) and Route (the stops on the way to the route's end, two jumps ahead at most) views like the market's. Freight and mail keep their own tab.
- The ship's log has an icon between the date and each line for the kind of thing it records (trade, the law, passengers, freight and mail, traffic control, encounters, money, fuel, repairs, travel, crew, the ship), read from the line's wording, so older entries get one too.
- The shipyard can build a design brought in a .ship file (saved from Traveller-Ship-Design), new at its full price, alongside the catalogue: Load a .ship design reads it and shows it beside the ship the crew has now. A class A yard builds anything; a class B yard only ships without a jump drive. Buying it makes it the ship, as the catalogue designs do.
- Freight and mail have the Local and Route views too, and the choice is one for all three tabs (Market, Freight and mail, Passengers): picking Route on one shows Route on the others.
- A ship can only be traded in at the shipyard with nothing running or waiting (the annual overhaul, a deal, refuelling, a plot, an encounter or a court case) and no passengers aboard. What is in the hold (goods, freight, mail, spare parts) moves to the new ship if it fits its hold; otherwise it has to be sold, delivered or dumped first. The buttons say why when they can't be used.
- Nothing under 100 tons is offered as the crew's ship, at the shipyard (new or used) or in Settings' design list: the small craft (fighters, boats, pinnaces, cutters) are left out. The 100-ton Scout/Courier stays.
- Every ship at the yard, new, used or built from a .ship file, comes with its own name (traffic's name generator, fixed for the yard and period), and buying it renames the crew's ship. Settings can still change the name.
- The game has designs of its own beside the designer's catalogue (src/shared/designs, .ship files saved from Traveller-Ship-Design): the Swan, an 800-ton jump-3 merchant. It is built new at class A yards, offered in Settings, and turns up second-hand: used stock is any starship of 800 tons or less (it was 600).
- The bridge follows the ship: a cockpit under 200 tons, the flight deck to 599, and from 600 tons the panorama bridge or, for a warship, the command deck (see Bridges). Settings has a Bridge choice to pick any of the four; changing it rebuilds the bridge at once. The captain's chair is now the chair the crew's chairs are copied from: that one had been left standing in the middle of the floor.
- Frame rate, measured on the T600 at 1920 x 1009 (2026-11-18). The bridges are bound by pixels, not geometry or the CPU (about 5 ms a frame): halving the resolution nearly trebled the rate, and hiding the whole room changed nothing. No one thing outside the glass dominates either. What does cost is the sun indoors with its shadows (about a third of the rate on the panorama bridge) and the glow layer (about a quarter). So no bridge has sunlight indoors now (a layout can ask for it back with `sunlight`): each is lit by its own lamps, and the sun still lights the worlds and the station outside. The panorama bridge also has a glow layer at half the size and blur (`glow`) and a solid roof above the eave in place of its upper band of glass. The canopy's frame is now one mesh per material, not a mesh per beam (about 40% fewer draw calls on the flight deck and panorama bridge). `VITE_PROFILE=1 TRAVELLER_UNCAPPED=1 npm run dev` times the frame with each part left out in turn, and the ten-second `[perf]` line names the bridge and the GPU.
- Beware when measuring: on that day the T600 was held at 300 MHz of 2,100 by the laptop's power management (`nvidia-smi -q`: SW Power Cap active, power limit 20 W against a default of 35), so every bridge ran at about 30 fps uncapped, the flight deck included. And a bridge window that is covered reports a false, high rate (the CPU's, 100 to 200 fps), because nothing is waiting on the GPU.
- Worlds are drawn 1.8 times larger through the glass: from orbit an Earth-sized world is about 52 degrees across (it was 30) and fills most of the height of the view. The largest gas giants are capped so their surface stays clear of the ship and the highport, and the downport's lights keep their old size. The surface texture stays at 1024 px: at 2048 Regina took 11.5 s to draw (PlanetHex's plate is worked out on the main thread), against about 3 s.
- A world's day side is always turned to the ship. The world has a sun of its own (space.ts: `sunWorld`), shining from the ship's side of it, 40 degrees off the line of sight towards where the true sun is, so it shows a mostly sunlit face with the night as a crescent on the far limb. Before, the true sun often sat beyond the world and left it all but dark (Regina from its highport). The station, ships and ground keep the true sun, so a world's lighting no longer quite agrees with where the sun disc sits. The downport's lights no longer pulse.

Rendering review (2026-11-18): everything the bridge window draws, read for cost and measured on the T600.

- The machine. The T600 was still held back all day: under load it sat at 300 MHz of 2,100, drawing about 22 W against its 20 W limit. So the frame rates here are the held-back machine's and only the ratios count. Idle, `nvidia-smi` shows 300 MHz anyway and "SW Power Cap: Not Active", so look at it while the game is running.
- How it was measured. Medium quality, 1920 x 1009, docked at Regina Highport, on a save kept for measuring (`TRAVELLER_USERDATA=<folder>`), so the player's game is not touched. `VITE_PROFILE=<groups>` counts frames a second with each thing switched off and on three times in turn (groups: base, parts, post, glow, fixes, outside, far, inside), and `VITE_OLD=all` (or one name: alpha, lamps, jumpLight, order, windows, screens, bake, merge, worker) starts the bridge the old way to compare. `VITE_PROFILE_NOWARM=1` holds back the worlds drawn ahead, `VITE_PROFILE_QUIT=1` closes the window at the end, `TRAVELLER_ONTOP=1` keeps it in front. The same scene measured against itself reads within 1 fps. But the limit on the GPU is on its power, so lighter work is rewarded twice over and the part-by-part figures are not sums: take them as an order of size. On the cockpit they did not repeat at all (the rate sat at about 27 fps or about 47 with nothing in the scene changed), so its makeup is not known.
- What the frame costs (panorama bridge, about 23 ms a frame before any change). After the scene is drawn: the glow layer 25% (over half of that is its own second drawing of the whole scene, its blur 5%), bloom 10%, FXAA 8%, chromatic aberration 2%, grain nothing, all of them together 40%. Inside: the four lamps 25% (about 6% each), the room 20%, the consoles 20%, the crew 15%, redrawing the six screens 5 to 11%, the chairs 5 to 8%, the reflected surroundings 4 to 7%. Outside: the station 6 to 11%, five traffic ships 7%, the world 2 to 6%, the glass 1 to 4%, the sky, stars, air and sun disc 2% or less each. High runs at about 25 fps where Medium runs at about 44 and Low (1280 x 672) at about 129. The earlier note that hiding the room changed nothing did not repeat.
- Nothing costs while switched off: the SSAO pre-pass is not drawn below High, the hover highlight is idle until a console is under the pointer, and with no sun indoors no shadow map is drawn (it is no longer made at all).
- Changed, with the picture the same. Compared frame against frame in the browser pane, old against new, 0.02% to 0.25% of colour values differed, all of them things that move (ships, blinking lights, console animations).
  - The jump light is off outside jump space. At no brightness it was still worked out for every pixel indoors: 6 to 7%.
  - The lamps and the jump light no longer light the world, the station, ships or the ground (`space.keepInside`). Babylon gives a light to every mesh whatever its range, so the world was shaded with five indoor lights that could not reach it: 2%, more with a large world in view.
  - Solid things are drawn nearest first (`nearestFirst`): the room, then what is outside, the world, the stars, the sky last. They were drawn in the order they were made, the sky and world first, so pixels hidden behind the room were shaded and then covered: about 1%.
  - The canvas has no alpha channel (nothing shows through it). Not measured apart from the rest. Taking away its own anti-aliasing as well looked right at Medium and Low, where the post-processing smooths the edges, and was worth 4 to 10% there, but at High the picture came out with heavy colour fringes, so the canvas keeps it. Worth another look once the cause is known.
  - Meshes that never move apart are one mesh (merge.ts): each console is four meshes, not seven, the station seven, not twenty-four, the downport's lights one, not eighteen, the landed port's lights and buildings three, not sixty-four, and every traffic ship's lamps of one colour are drawn in one go. Draw calls when docked fell from about 312 to 184: 2%.
  - The crew's fixed pose is set into their meshes (figure.ts, `still`), so they are no longer skinned every frame. Their cost did not move: it is their size, about 15,000 triangles a figure, not the bones.
  - The six screens are redrawn one a turn, not all in one frame, and only while in view. An LED bar is redrawn only when it changes. Babylon's own picking of the whole scene on every mouse move is off (the bridge does its own, against the consoles). The station's windows are no longer lit, being black to light. None of these moved the frame rate.
  - Together, old against new, with the smaller glow layer below: cockpit 24.5 to 28.9 fps (18%), flight deck 31.4 to 41.2 (31%), panorama bridge 37.5 to 43.5 (16%), command deck 30.3 to 40.1 (32%); at High the panorama bridge went from 20.7 to 24.9 (20%). The slowest frame in twenty went from 51 ms to 38 on the panorama bridge and from 58 to 42 on the flight deck. On the cockpit and the command deck it barely moved (about 75 and 51 ms).
- The stutter after arriving. The worlds of a system are drawn ahead, one after another, and each one froze the picture: in the player's save, 442 frames over 50 ms in the first 142 seconds, the longest 1.1 s. Two causes. PlanetHex worked the surface out on the bridge's own thread. And taking the ground's colour read the finished surface back from a canvas the GPU draws, which waited on the GPU: 2.4 to 2.5 s a world, on its own. Now a worker draws the surface (world.worker.ts, 0.6 to 0.9 s a world, pixel for pixel PlanetHex's own plate: `VITE_CHECK_PLATE=1` checks, and six worlds matched exactly), and the ground's colour comes from a copy on a canvas of the processor's. After the first 8 seconds nothing holds the picture for a fifth of a second any more. If the worker cannot start, surfaces are drawn as before. A 2048 px surface is now affordable: about four times the worker's time, none of the bridge's.
- Tried and taken out: drawing the console screens on the processor instead of the GPU. The rate swung between 18 and 53 fps, with stalls of a fifth of a second.
- What would change the look, for the player to choose, largest likely gain first:
  1. Done, at the player's word: the glow layer at the panorama bridge's size (ratio 0.25, blur 24) on the other three bridges, so it is now every bridge's. Measured on its own at 8% on the cockpit, 12% on the flight deck and 9% on the command deck. Thin light lines glow a little more coarsely. No glow at all would be 25%.
  2. Lighter crew figures, or none where the chair backs hide them (the panorama bridge): up to 15%. Settings' "Show the crew" already gives all of it.
  3. Bloom at a quarter size with a blur of 32: measured 8 to 12%. No bloom: 10%.
  4. One lamp fewer on a bridge, relit to match: about 6% a lamp.
  5. No FXAA at Medium: 8%, with stepped edges.
  6. The station's ring with fewer facets (it is 66,000 triangles): perhaps half of the station's 6 to 11%, when docked.
  7. The screens redrawn five times a second, not ten, or at half size: about half of 5 to 11%.
  8. Fewer traffic ships drawn: about 1.4% a ship.
  9. A setting between Medium and Low. Low draws the picture at two thirds of the size each way, without glow, grain or chromatic aberration, and runs at 129 fps against 44.
  10. Not worth taking out: grain and chromatic aberration, 2% between them.
- Left alone: skimming a gas giant reads twenty pixels back from the giant's surface the same slow way (skim.ts) and probably freezes the start of a skim for a second or more (not measured). Loading still holds the picture several times in its first 8 seconds, up to 1.1 s. The frame's CPU time was not gone into: with the GPU held back it is not the limit.

Chairs, desks and hands (2026-11-18):

- The chairs have no headrests, so the crew's heads show above the backs.
- Every chair stands 0.56 m from the middle of its console (it was 0.82) and the desks are 10 cm higher, with the pedestal set back under them for knees and feet. The crew's arms are 0.55 m long and could not reach a desk from the old place.
- The crew sit in the pack's driving pose, then each arm is bent to put the wrist on the near edge of the desk (people.ts: a two-bone reach, elbows down and out), the hand is laid along the panel palm down, and the fingers are let part of the way out of their grip, the left hand a little more closed than the right. The pose is then fixed into the meshes as before.
- The cockpit's two overhead lamps hang close under its ceiling and do not light it (`offCeiling`): they glared on it. It has their twins instead (`onlyCeiling`), as far below it as they are above the floor, so it is lit as the floor is.
- The panorama bridge's open floor, between the dais and the stations, has the game's emblem let into it in brass and dark stone (medallion.ts): a sixteen-point compass star with "TRAVELLER ONE" at its heart and the ship's class and name round the rim (class forward, name nearest the captain). It is drawn once as the bridge is built and kept as two textures. There was no logo to use, so this one is drawn in code; a real one would go in its place.
- The command deck's wall has a display in every bay between its ribs, above the crew's heads (wallscreens.ts): twelve readouts of nothing in particular (bars, traces, a plot, dials, a hull in outline, blocks standing for words), and in the two bays by the window the game's emblem, let into the wall in brass and dark stone as it is into the panorama bridge's floor (bent to the wall's curve, not a lit sign). None of them changes: the readouts are drawn once into one shared picture and are one mesh, the emblems another, so they cost two draw calls and nothing from frame to frame.
- The eight bays of the command deck's wall that no station uses each have a console nobody works: the same desk, its screen dark, no LED bar, an empty chair (`spares` in the layout). All eight together are three meshes, and their chairs are copies of the one chair.

Eleventh pass (2026-11-18): the bridge in motion, contraband marks and jettisoning.

- Astrogation, on a course of several jumps, has a button for the next stop's system map beside the one for the destination's; the "Arrive at" list names the next stop.
- Another system's map (from afar) draws no ship and no line from it: the line ran from the ship, parked off the map, to the body clicked.
- Traffic outside the windows turns with the ship, as the world and the highport do, so it keeps its place in space while the ship manoeuvres (ships.ts: setAngle).
- The ship's turns only go forward. Fast-forward squeezes a trip's real time, and the turn, worked out from that, used to start again from the beginning; a hold or an encounter that added hours counted as a new trip and turned the ship again. The turn on setting out takes three seconds; the turn that puts the body where it sits in orbit now runs through the second half of the approach, as the ship slows, instead of in the last three seconds (on a fast-forward that was a separate swing just before arriving).
- Skimming: the giant stays until the cloud deck has covered it (it went at 70% of the dive, leaving a moment of empty space), and the ship skims level, pulled up, with the horizon across the middle of the window ahead. Each bridge measures that when it is built, from the glass dead ahead of the eye (main.ts: windowMiddle): about level on the cockpit, 0.03 rad up on the panorama bridge, 0.035 on the command deck, 0.165 on the flight deck. The deck was tilted nose down, which put the horizon well above the window's middle.
- Asteroid belts show only in orbit, docked or landed at the belt: not under way (the field is laid out round the ship and neither turned nor moved as it manoeuvred) or out in open space. Landed at a belt's starport the field is lifted a kilometre overhead, clear of the port's buildings, and the port's own rock, which is the ground underfoot, is not drawn.
- The market's expected sale prices mark with 🚫 any world listed where the good is illegal (its tooltip gives the ban's Law Level and the world's). The Route view no longer prices a banned stop at its open market, where it can't be sold: such a stop shows its black market's price, or not at all if it has none.
- Trade goods can be jettisoned (Dump in the hold) when the ship is out in space or under way, not docked, landed or in jump: they are lost with what was paid for them, and logged. A way to be rid of contraband before a search. Freight and mail could already be dumped anywhere.
- Who sits where can be chosen by hand (Admin, Crew: Who sits where). Each console is on Automatic, the game's choice as before, or has someone put at it, anyone aboard, post or no post; putting someone at one console takes them from any other. Those put by hand are seated first and the rest fill in round them, so a console whose only post holder has moved goes empty. Whoever sits at Piloting, Astrogation or Engineering now makes its checks (docking and landing, the jump plot, the jump drive): a poor choice costs. The list shows each person's roll at each console's work (skill plus the characteristic DM; untrained is −3). The choice is kept on the crew member (`seat`), so it goes with them if they leave, and the bridge reseats the figures at once.
- The spare consoles (two on the panorama bridge, eight on the command deck) are seats too, listed under Who sits where for the bridge the ship has. A spare is empty until someone is put at it, and then works as the console for their role (a second pilot's is a Piloting console): its screen shows that station's picture, its LED bar (hidden while it is empty) shows what that station's console shows, the station's badge goes on the chair, hovering names the station and clicking opens it, and the station's page lists them ("Also at a spare console"). The station's own console still makes its checks. Someone left at a spare that the bridge no longer has (Settings changed it) is listed as "not on this bridge", to be cleared.
- The panorama bridge has a spare console at each end of its arc (±73°, a step beyond Broker and Admin), like the command deck's, and its carpet runs out under them.
- TravellerOne has an icon of its own, in the sister apps' style: Tabler's planet glyph in gold on their dark tile (public/icon.svg, made into electron/icon.ico for the windows and the desktop shortcut). The emblem on the panorama bridge's floor and the command deck's wall follows it: a dark planet edged in brass with its ring sweeping round, "TRAVELLER ONE" on its face and small stars about it, in place of the compass star.
- The source is the repository root (it was prototypes/bridge-corner): it is the game, not a prototype.
- Three stations renamed for what they do: Comms is Broker (the market, black market, freight and mail, passengers and the shipyard: dealing, and its seat rolls Broker), Gunnery is Weapons, and the Ship's office is Admin (the accounts, mortgage, salaries, crew and log; its seat rolls Admin). Earlier passes are written with the new names. The Traffic list moved from Broker to Weapons, which already had the range plot: a Range plot / Traffic switch in its side panel puts the system's traffic in the plot's place. Broker's badge is a trader's scales in place of the signal mast, and Weapons' badge reads WEAPONS (a long name is narrowed to fit the plate). The stations' ids in the code and the save are unchanged (comms, gunnery, office).
- Settings' Funds has Additional shares: ship shares the ship counts besides the crew's pooled ones, only ever changed there. They count as ship shares everywhere: MCr1 each off what the bank lent (so off the payments and the total owed), and in Admin's account of the shares. Nothing in the game spends them: paying the ship off or its repossession leaves them as they are. They belong to the ship they were set on: buying another at a shipyard, or picking another design in Settings, clears them, and a trade-in carries only the crew's pooled shares to the new ship (the bank is owed back only those).
- Settings' Credits, Mortgage repaid and Additional shares show thousands separators as they are typed.
- Passenger events (house rules, trade/paxevents.ts; the Core Rulebook has none, only its Steward checks, the stewards a ship needs and the chief steward's DM to finding passengers, which the game already had). Settled for each group as it disembarks:
  - The service, for high and middle passengers: the chief steward's Average (8+) Steward check with EDU (the book's fine meal), DM-2 when the stewards are stretched past one per 10 high and 100 middle, and the crew's morale DM. Its Effect is how they rate the trip: excellent (+4), good, poor, dreadful (-4).
  - An event on 1D 6 (5+ after poor service): a VIP's demands (high: Steward and EDU; a tip of 1D x Cr1,000, or a complaint), a sick passenger (the best Medic with EDU, Average (8+)), a fight (basic and middle: Steward or Leadership with SOC; 1D x Cr500 of damage if it fails). High passengers arriving more than ten days a jump after boarding are angry whatever the dice: the book's angry duke, Difficult (10+) Steward with SOC; if that fails one demands a quarter of the fare back, and the captain grants or refuses it on the Broker page (a card above the tabs).
  - The ship's name with passengers, -3 to +3, shown on the Passengers tab: each arrival moves it by what the groups made of their trips (good service +0.25, excellent +0.5, poor -0.5, dreadful -1, events gone wrong and low passengers who don't wake down too), held to a point down or half a point up an arrival. Refunding a complaint wins half a point back; refusing costs a point. It drifts back towards 0, a point every 60 days, and its whole points are a DM on the high and middle passenger traffic rolls.
  - The low passengers' lottery (the book's custom): each bets on how many won't wake; whoever guesses right takes the pot, else the ship's steward does. Logged, for flavour.
- Char-Gen's crew NPCs put their best characteristic rolls where their post needs them (a steward's in SOC, a pilot's in DEX, an engineer's in EDU), the rest at random. Before, taking the engine's hint, every NPC had their best roll in STR and their worst in SOC (Traveller-Char-Gen 035b20b; crew already aboard are unchanged).
- The landed view is the world's own ground (bridge/portground.ts, landed.ts). In the surface worker, beside the world's picture, PlanetHex's starport site is refined to the real shore near it (PlanetHex's grid is coarse: its "coastal" cell may be 300 km from the sea), and the port put a few km inland on gentle ground; then its open height field (the recurrence its local view uses) is sampled round the port in 72 rings out to 60 km, about 25 m apart by the ship and coarser further out, crater layer included, and coloured by its own orbital shader. Heights are 20 km per unit of PlanetHex's height (house rule: ground at 1.0 over a sea at 0.55 is 9 km high on a size-8 world, more on small ones). The ship faces the nearest sea, else the highest ground in view. On the bridge it is one mesh curving away with the world's radius; ground beyond 15 km is drawn pulled in towards the eye along its line of sight (the camera sees 20 km), with haze (scene fog) the colour of the horizon, none without air. Colours vary over PlanetHex's flat ones: steep slopes to rock, high ground browner, a speckle, and a fine mottle near the ship. The sea is its own mesh at sea level. The port stands on a concrete apron (560 m round the pad), the ground blending back by 1,150 m. A belt's port, which PlanetHex has no ground for, is a small cratered rock with a close horizon under the belt overhead.
- The starport by class (CRB p256): A and B a terminal with a glass front, a control tower with a glass cab and beacon, three or four curved hangars, spherical fuel tanks on legs, cranes at A, and three or four more pads with ships on some; C and D a smaller tower, a hangar or two, an upright tank and one more pad; E a ring of lights on the bare ground, a beacon mast and a hut; X nothing. Pads carry painted rings and a cross. The town beyond the port is blocks with lit windows, as many as the population digit wants (none at 0, 260 at A), on dry ground, taller nearer the port.
- Landed view polish: the terminal is a hall on a plinth with a lit glass front between mullions, a shallow vaulted roof and a canopy over its doors; ships on the other pads have flattened eight-sided hulls tapering to a nose, fins, legs and faintly glowing drives. The town is laid out in streets (64 m plots turned to face the port), tallest at its centre and falling away to its edge, on paved ground (the terrain greyed under it), with a road to it from the apron; its windows are sized to each building (one every 4 m, a floor every 3.6 m), and tall blocks step in near the top with plant on the roof. A skylight (the sky's colour from above, the ground's from below) lights everything outside, so faces turned from the sun aren't black; it lights the landed scene only. The flight deck's window starts at about eye level, so from its seat the ground itself is out of sight and only what stands above the horizon shows.
