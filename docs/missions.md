# Missions (design, agreed 4 December 2026)

The plan for a fuller mission system, written with the user before any code, and built on 4 December 2026 (see
Built, below). Where the books are clear they are followed; anything else is marked **House rule**.

The mission types the user wants: search and rescue, assassination, targeted piracy, anti-piracy, espionage and
counter-espionage.

## Built (4 December 2026)

- **The code:** missions.ts (the model, the offering tables, each kind's mission, contracts and safe conduct),
  missionplay.ts (playing them: sweeps, the find, her crew, cargo, prize crew and repairs, fights, deliveries,
  reporting, regulars), with hooks in patrons.ts, law.ts (offences and pardons), bases.ts (access),
  contraband.ts (safe conduct), traffic.ts (the missions' ships), combat/game.ts (escorts and a pirate's group),
  marque.ts (a mission's prize) and game.ts (a sweep's and a repair's results).
- **The screens:** Broker is now Comms; Contacts in its group boxes, with the mission or offer picked shown in
  full on the right; Piloting's search area and Search button; Engineering's second repair list; Admin, Law's
  offences, pardons and safe conduct; Astrogation's outlined systems; Sensors' "Mission target"; orange mission
  lines on the bridge HUD; Admin, Help's section on missions.
- **Tested** in the browser on a test save: offers of each kind, a search run to the find, her cargo taken,
  reported for a partial success (paid, and the patron a regular), a target ship in traffic at her stop, and an
  area's and a base's pirates.
- **Not built yet:**
  - A data packet is not yet something a customs search can find.
  - A rival searcher who is not a pirate never starts a fight; a pirate rival fights only if she reaches the find
    with us.
  - Piloting does not yet mark the place and time to intercept a target ship (her route is on Contacts, and she
    shows in orange once she is in the system); Astrogation marks her first stop, not her next once heard.
  - Piloting's selected-ship panel says "mission" in the ship's label, not which mission (Sensors does).

## What there was before

- Patrons (patrons.ts) are rolled on the Core Random Patron and Random Mission tables (CRB p93), keeping only the
  missions the ship can play out: the six transport jobs and survey a planet. Naval Intelligence and the Scout
  Service at bases add a dispatch, a quiet cargo, reconnaissance, a survey and a hunt for a corsair base.
- Found by asking round (Carouse or Streetwise, Average 8+, CRB pp60-63) on Broker's Contacts tab; taken there,
  paid on delivery, nothing if late.
- Already built and to be reused: lying in wait (lurk.ts), chases and intercepts (chase.ts), ship combat, prizes
  and prize crews (marque.ts), distress calls and the Salvage table (encounters.ts, CRB p156), faults, repairs and
  spare parts (upkeep.ts, CRB p159), the pirate rating and each power's law (law.ts), corsair bases (corsair.ts).

## The books

- **Random Mission table (CRB p93)** already names most of the types: 11 Assassinate a target, 24 Find a lost
  person, 55 Salvage a ship, 61 Hijack a ship, 63 Protect a target, 64 Save a target, 21 Retrieve data or an
  object from a secure facility, 45 Investigate a target, 26 Sabotage a target.
- **Random Targets and Random Opposition (CRB p94)**: ships as targets (61 Free Trader, 62 Yacht, 63 Cargo
  Hauler, 64 Police Cutter, 66 Warship) and opposition such as 21 Criminals (thugs or corsairs), 41 Target is in
  deep space, 42 Target is in orbit, 52 Hostile guard robots or ships.
- **Payment**: "a few hundred or a few thousand Credits", or a favour (CRB p93). The game's patrons already pay
  well above this (the user's word).
- **Companion p110**: adventure seeds, among them Distress Signal ("a crippled free trader ... a lone person lost
  in the wilderness"; the reward often small, "but sometimes a rescued person knows something important or may
  become a valuable friend").

## Across all missions

### A clean slate from official patrons (the user's, 4 December 2026)

- Official patrons, such as the Navy or the Scout Service, may offer to wipe the ship's criminal record if the
  mission succeeds. If it fails, the crew may still be in trouble.
- The book: the Drinaxian Companion p72 allows "a pardon or immunity from prosecution in return for particularly
  good information", and warns that "just because one world government has pardoned a pirate does not mean
  everyone will recognise him". So a pardon is the offering power's alone, which fits the game's law, where each
  authority keeps its own record (law.ts).
- What the record holds now, any of which a pardon might cover, with what wipes it today:
  - the Warning (D3+3 months; arrest on arriving at a starport): wiped by a starport official's doctoring or a
    corsair base's forger
  - the Advisory (1D months; harder checks and searches): the same
  - an extradition request, its bounty and agents: the same
  - hunters sent after the ship: the corsair base's forger only (Cr50,000 a hunt)
  - the Piracy Response Indicator: nothing; it falls by 1 every 2D weeks
  - the ship's name as a pirate: nothing; it drifts back a point every 90 days
  - cases, arrangements and exiles at ports
  - a Naval Intelligence job let down: a DM on its table, not a base closed (see Naval Intelligence's table)
- **Offered up front**, in addition to the pay (the user's).
- **Only for the mission** (the user's): the pardon covers crimes committed as part of the mission, nothing else.
  No sprees on the side because the job gives cover. A crime is part of the mission (**house rule**, agreed
  4 December 2026) if it is an attack on the mission's own target, or one inside the mission's area while the
  contract runs. Anything else stays on the record.
- **What a pardon wipes** (the user's, 4 December 2026): the Warning, the Advisory and extradition requests, with
  that power alone.
- **Clean to start with** (the user's): a ship needs to be pretty clean to get on a naval base at all, so she
  should have nothing outstanding when she takes the mission. The game doesn't enforce that yet: baseAccess
  (bases.ts) asks only for a veteran aboard or a letter of marque. So (**house rule**, agreed 4 December 2026) a
  Warning or an extradition request with that power keeps the ship out of its bases, unless she holds that
  power's contract.
- **Hunters** are left alone: they already stop on their own, after the 2D months the Action table gives them
  (Drinaxian Companion p69; law.ts), so a pardon needn't touch them. The PRI, the ship's name as a pirate, cases
  and exiles run on as they do now.
- **Safe conduct** (**house rule**, the user's): while the ship holds an official patron's contract, she is not
  inspected or arrested at that patron's base (a naval base for the Navy, a scout base for the Scout Service),
  whatever is outstanding against her. She docks and reports how far the mission succeeded.
  - Success: the pardon is given there and then.
  - Failure: the ship keeps her illegal status but is free to leave, and can clear it some other way. So a
    mission botched completely can still be reported without being arrested.
- **A Navy job let down** (the user's): only complete failure counts against us. A partial success is enough to
  avoid it. Every mission therefore needs its levels of success set out (as search and rescue has: vessel
  recovered, or only her location). It once closed the naval base for 84 days; since 16 December 2026 it is a DM
  on Naval Intelligence's table instead (see below), and only the officer who gave the job drops us.

## Search and rescue (the user's description, 4 December 2026)

### Offered

- By a patron, who gives a **last known position** or a suspected area. Marked on Piloting's map.
- Patrons and what each wants (the user's): any of the patron types might give it, with their own expectations
  and pay.
  - The ship's owners or insurers: the vessel recovered. Her location alone is a lesser success, for less.
  - Families, a navy or the Scout Service: the crew rescued; the vessel doesn't matter.
  - A company or a broker: the cargo retrieved.
- **Agreed**: who wants what, by the Random Patron table (CRB p93): the vessel for 41 Merchant, 42 Free Trader,
  43 Broker, 46 Financier (an insurer); the crew for 53 Naval Officer, 56 Scout, 64 Family Relative, 35 Noble, 24
  Minor Noble, and the Navy and Scout Service at bases; the cargo for 44 Corporate Executive, 45 Corporate Agent,
  12 Smuggler (her cargo contraband: an illegal mission). The rest the dice decide among the three.

### Run

- The ship flies to the last known position and begins a **search**: a time-passing task like lying in wait,
  but the ship sweeps the area.
- The search area is a **shaded area on Piloting's map that shrinks as it is covered** (the user's choice, in
  place of recording a track).
- The search uses Electronics (sensors), the Core's check to detect and identify a target in range (CRB p160);
  the Sensor Target and Sensor Detail tables (p160) say what is learnt at each range.
- **Agreed** (**house rules** except the check itself):
  - She was lost 1D x 2 days before the mission is offered. The last known position is a place in a system
    within two jumps: by a body, at a 100-diameter limit, or on the way between two. The area is a circle round it, cut into **patches**, and she lies in one of them, rolled when the
    mission is offered.
  - **The trail going cold**: the area starts at 4 patches and gains 1 for each week since she was lost, as she
    drifts and the position grows stale. Offered within days, it is small; left a month, it is twice the size.
  - **One sweep** is the Core's Analysing Sensor Data check: Average (8+) Electronics (sensors), 1D hours, INT
    (CRB p67), by the sensor operator, else the best at it, with the sensor suite's DM, the damaged-sensors
    quirk and morale, as the Detailed Scan has. Success covers one patch, and Effect 4+ two. Failure covers
    nothing: the hours are spent.
  - The patches covered are taken off the shaded area. When her patch is covered, she is found.
  - The search runs as a ship's task, as lying in wait does, that the bridge can fast-forward; it stops when she
    is found, when another ship comes within range, or when the captain calls it off. The area stays as covered.

### What is found

- **Agreed**: rolled when the mission is offered (1D): 1-2 **a wreck**, her crew lost; 3-5 **a crippled ship**
  with her crew alive; 6 a crippled ship, her crew **in the low berths**. On a patron's 66 (a trap), the find is
  pirate bait instead (CRB p156), as distress calls can be now.
- **A wreck is a wreck** (the user's, 15 December 2026): she never flies again; salvage only. A crippled ship whose
  crew died before we got there is still a crippled ship: repaired where she lies and crewed home for the owners'
  award, or salvaged instead, one or the other.
- **Wreckage**: salvageable or not, by the Salvage table (CRB p156: 2D, DM-0 to -6 for the damage; 8+ rolls D3
  times), as the game already does.
- **A crippled ship**:
  - Her crew taken off (staterooms or low berths needed).
  - Repaired where she lies by our own crew with our spare parts, if her damage allows: an Engineer or Mechanic
    check, 1D hours, and spare parts by the Effect for each critical hit; a Routine (6+) Mechanic check and a
    ton of spares for each hull point (CRB p159).
  - Then brought home with some of our crew aboard her, as a prize crew is now (the user's).
- **Agreed** for a crippled ship:
  - Her damage: 1D faults, with Severity 1D-2 (at least 1), on the m-drive, power plant, j-drive, sensors and
    hull, rolled when found, worked as our own faults are (upkeep.ts). Any fault on a 6 is **destroyed**: it
    must be replaced (CRB p159), which only a yard can do. Not the hull (the user's pick 2a, 13 December 2026): a
    ship whose hull is destroyed is gone, so a 6 there is Severity 4, and saves with one are read that way.
  - A destroyed m-drive or power plant means **she can't be moved**. Then the crew are taken off, the cargo
    carried off if there is room, and her position reported: the lesser success for an owner or insurer. So does
    a destroyed jump drive with home a jump away.
  - **Abandoned, she is a derelict** (the user's pick 1a, 13 December 2026; missionplay.ts neverMoved, wreckOf):
    once she can never be moved and all her crew are off, Salvage her is offered as for a wreck. "Universal law
    in space permits salvage" of a derelict (CRB p156); the Salvage table at DM-1 for each destroyed system, at
    most -6. While she can still be repaired and brought in, she isn't offered.
  - Our spares run short: the repair can't be finished until more are brought, from the nearest starport.
  - **Her crew**: they can stay aboard her once she is fit to move, and help the prize crew. Taken off, they need
    staterooms, low berths, or the hold as basic passengers (two tons each, CRB p158), as captives do.
  - **Survivors on the clock**: a crew awake has 2D + 7 days of life support from when she was lost; past it,
    she is found a wreck. A crew in low berths keeps (CRB: "many ships carry low berths where the crew can
    freeze themselves and wait for rescue", p156).

### Wrinkles

- The user's: **another ship searching for the same target**.
- **Agreed**, the rival: on 2D 10+ when the mission is offered (8+ for a cargo worth a lot). She arrives after
  1D sweeps and searches too: each of her sweeps covers a patch on 8+, no DM. If she finds her first, she starts
  stripping her, and we have 1D hours to reach her. Who she is (1D): 1-2 the pirate who crippled her, back to
  finish; 3-4 a claim jumper; 5-6 a company's ship after the cargo. She is a mission contact and coloured as one.
  - A pirate may be fought lawfully, as now.
  - A claim jumper or a company's ship is a lawful ship. Firing first on her is piracy; she firing first on us
    is her crime, and we may answer.
- **Agreed**, kept small: the trail going cold, survivors' clock and bait (all above). Dropped as over-scope:
  contraband or wanted crew aboard her, hazards near her, a flight recorder leading to another job, a misjump in
  deep space.

### The law

- Any ship that detects an SOS is "legally required to respond", and failing to give help is a crime (CRB p156).
- Universal law permits salvage, but the find must be registered first with the system's starport, if any
  (CRB p156).
- **Agreed** (**house rules**):
  - A crippled ship still has an owner. Bringing her in earns a **salvage award**, not ownership, paid by her
    owner or insurer. A wreck left by her owners (crew lost, nobody wanting her) is salvage as now.
  - The award (the user's, 4 December 2026): her owners pay **5% of her value** for the ship brought in, and **5% of
    her cargo's worth** for her cargo, wherever the patron didn't ask for them; paid on reporting, on top of the
    patron's pay, late or not. The offer says what it would be. Her crew brought home aboard her, under our prize
    crew, count as brought back.
  - A find is registered at the starport of the system it was found in, whoever's space it is, as salvage is
    now. Searching another power's space needs nothing more.

## Targeted piracy (the user's description, 4 December 2026)

### Offered

- By many kinds of patron, for many reasons. They want one of:
  - a ship **hijacked**
  - a specific **cargo stolen** from her
  - the ship **destroyed** (this may fall under assassination, or both)
- The book's Random Mission table has these: 61 Hijack a ship, 14 Steal from a target, 13 Destroy a target (CRB
  p93). And Core p156 describes pirates with "agents and spies in the starport" who "know exactly which ships are
  suitable targets": the patron is that agent.

### The target

- A **permanent ship** for the length of the mission, with a planned route, always somewhere definite (**house
  rule**). Ordinary traffic is seeded from the system and the clock and comes and goes (traffic.ts). The target is
  kept with the mission instead, and her route is fixed when the mission is offered.
- She **behaves like a normal ship**: she docks and undocks, and travels on to somewhere else.
- The patron says **roughly where she will be, or exactly where at a given time**. That is the chance to intercept.
- **Missed** at the place and time given, she is very hard to pick up again.
- Once **spotted and targeted** on Piloting, she can be followed. The game already fixes a targeted ship's course
  through a system (track.ts), ending where she docks, lands, jumps out or stays.

### Agreed (the user's, 4 December 2026)

- **A stolen cargo** goes back to the patron, who wants it. Now and then they ask for it to be delivered somewhere
  else.
- **Arrested for piracy with a hijacked ship**, the court takes her back (the user's, 16 December 2026), unless the
  job was that power's own official's; nothing is handed over to the patron while the court waits.
- **A hijacked ship** is taken to a destination the patron gives, with a prize crew aboard as now. Their contacts
  there pick her up once she is handed in as a prize.
- **Missed**: asking round at a port turns up her new whereabouts as a rumour that is very likely true (**house
  rule**; rumours can be wrong, as base rumours are now).
- **Her defence**: in most cases she answers a call to heave to like any other merchant. High-value, high-risk
  missions, especially the Navy's, may come with protection: an escort or more guns.
- **The law**: this is ordinary piracy. It counts against the pirate rating and that power's record as any attack
  does, and only an official patron can offer a pardon. No marque-like cover.
- **A trap**: the patron may be lying, and there is more protection than they said. Harder than claimed, but not
  overwhelming.

- **Her route**: the patron's information need only cover the first interception; after that, asking round
  gives where she went.

## Assassination (the user's description, 4 December 2026)

### Offered

- Much like targeted piracy: the target is a permanent ship on her own route, which may need tracking (see The
  target, above). The book: 11 Assassinate a target, 13 Destroy a target (CRB p93).
- Not always called assassination, as it covers many things. For example:
  - a **police action**: destroy a particularly dangerous, renowned pirate
  - **revenge**
  - **piracy at its worst**: take the cargo and destroy the ship
- **The law**: only an official patron can offer a pardon.

### Where each belongs (Claude's call, the user's leave)

- Both types share one **target ship** and set her goals: steal the cargo, take the ship, destroy the ship. What
  the mission is called comes from the patron and the goals, not from the type.
- **Targeted piracy** is where the cargo or the ship herself is the prize. Taking the cargo and then destroying the
  ship goes here, as a piracy mission with a second goal, since the cargo is what the patron is paying for.
- **Assassination** is where her destruction is the whole point: the renowned pirate, revenge, a rival.

### Agreed (the user's, 4 December 2026)

- **A renowned pirate** is a real pirate, so attacking her is lawful anyway (law.ts counts only attacks on lawful
  ships). She is more dangerous than the run of pirates, and the police action is offered by officials, the local
  government or the Navy. She may be on the Navy's wanted list already.
- **Disabled instead of destroyed**: for a police action, a pirate taken as a prize, our prize crew aboard her,
  counts as a full success (the user's, 17 December 2026: not merely disabled). For revenge and the rest, she must be destroyed.
- **Her crew let off first** (the user's pick, 30 December 2026: a spy had no way to spare a crew who had surrendered). A ship that struck to us or lies crippled, wanted destroyed, can be destroyed with her crew aboard, or once they have gone in her boats. The law
  then counts it as a ship taken, circumstances +2 and not +4, but they live to report it, unless they were paid off or frightened. There is no bounty on a pirate's crew let go. Where the job is to kill somebody aboard her, that one stays.
- **Proof**: the game knows when she is destroyed, so no proof is asked for.

## Anti-piracy (the user's description, 4 December 2026)

### Offered

- By the Navy, a local government or a corporation with trouble from pirates in an area. They want the pirates
  stopped.
- They name a system or a group of systems. They don't say which system the pirate base is in: finding it is
  part of the job.

### The goals, ticked off on the mission as they are met

- **Locate the pirate base** near the area (the game's hidden corsair bases, corsair.ts: found by a Detailed Scan
  at Effect 4+).
- **Deal with a number of pirate ships**, probably a small number. Destroyed, or disabled and taken in as prizes
  (marque.ts prize crews), both count.
- **Capture the pirate crews** and bring them back, or at least some of them, if the patron wants it.
- Meeting some goals and not others is a partial success, which is enough to avoid the navy bar (see Across all
  missions).

### Run

- While the mission is in play, **pirate activity is generated** around the base and in its system, so there are
  enough targets (the user's; a **house rule**). The game doesn't do this now: a corsair base adds no pirates.

### The books

- **How a navy hunts pirates** (Drinaxian Companion p71, the hunting force's table): escort duty; search the last
  attack site for clues or bases on outsystem worlds; a "logical search" (a centre point between attacks, then a
  nearby system that might hold a base); or a random search 1D parsecs from the last attack. **Agreed** (the user's, 4 December 2026): the
  patron hands over the sites of recent attacks, and these tables are how the player reasons towards the base.
- **Captured pirates talk**: "live pirates will often trade information for their lives" (Drinaxian Companion
  p172), and a pardon is possible "in return for particularly good information" (p72).
- **Holding prisoners**: low berths "are also used to house prisoners" (Drinaxian Companion p57). A brig holds
  six, "uncomfortably" twelve: 4 tons, MCr0.25 (High Guard p51), which the shipyard could fit. Today a prize's
  crew are handed over for the bounty at once (encounters.ts), never carried.
- **Bounties**: the game pays Cr2D x 5,000 for a prize's crew, after the Drinaxian Companion's Cr2D x 2,000 to
  x 5,000.

### Agreed (the user's, 4 December 2026)

- **The base is only found**, not attacked.
- **Captives** go in low berths, or in the cargo hold as basic passengers are carried now (two tons each; CRB
  p158, steerage).
- **Pay**: a bonus on top of the bounties. Finding the base is the least partial success, not the full payout.
- **Pirate activity** (**house rule**): a low number in the area given, more in the base's own system. If the
  player can't find the base by a rumour, they can follow pirates back to it.
- **The law**: a fight with pirates in the mission's area is part of the mission, and the pardon covers it. Attack
  a ship that turns out not to be a pirate and it is still a crime. So **mission targets are always coloured**
  (on the plot, the map and the contacts list), and the player can tell them from innocent traffic.
- **Ships to deal with**: 1 to 3. The bonus for each goal is Claude's to balance by the danger and the effort and
  time the mission takes (the user's): see Pay.
- **Following a pirate home** needs no chase and no closing in: target her on Piloting and her destination shows
  (the user's). Whether Piloting gives away too much about a contact is to be judged in actual play.
- **A captured pirate** may give the base's system, or the body it is on. A small extra, not to be over-scoped
  (the user's).

## Espionage and counter-espionage (the user's, 4 December 2026)

Not types of their own: the missions above, with the focus on **data packets** or **people to be captured or
killed**. The patron and the briefing make it espionage.

### Agreed (the user's, 4 December 2026)

- **Patrons** (Random Patron table, CRB p93): espionage from 33 Spy, 45 Corporate Agent, 65 Agent of a Foreign
  Power; counter-espionage from 36 Police Officer, 66 Imperial Agent, Naval Intelligence at a naval base.
- **Data packets**:
  - Espionage: carry stolen data (Transport data, as now), or take it from a target ship (targeted piracy, with
    the data as the cargo: she must heave to or be disabled and boarded, as a prize is taken now).
  - Counter-espionage: stop a courier carrying stolen data, the same way.
  - A data packet takes no hold space, but a search finds it as contraband, as Naval Intelligence's quiet cargo is
    now.
- **People**:
  - Captured: a person aboard a target ship, taken off once she has heaved to or been disabled, and held as
    captives are (low berths or the hold, see Anti-piracy). Espionage extracts a spy the same way, or carries one
    out (Transport a person, as now).
  - Killed: the target ship destroyed, as in assassination.
- **The law**: as for the type the mission is built on. A pardon only from an official patron, and only for the
  power that grants it.

## Escorts (the user's, 16 and 17 December 2026; escort.ts)

The book's 63, Protect a target (Core p93); it gives no fee.

- **Offered**: by the Navy on rows 15, 18 and 21 of its table (supply ships and transports), and by a patron at a starport
  on a 64, or a 63 that isn't anti-piracy (traders, yachts and liners; the 64 and row 15 since 17 December 2026, for more
  of them). One to three jumps, to a world with a starport, the
  Navy's to a naval base where there is one. One ship in our charge at a time.
- **Pay**: 4D x Cr10,000 a jump, half as much again from the Navy, when she comes in with us. Damage to her doesn't
  touch it. Late, nothing.
- **Run**: she keeps company as a prize does, and our jumps are no longer than hers (route.ts jumpRange), a
  jump plotted before we took her on too.
- **Attacks**: at each system on the way, the last too, attackers are waiting on 2D 8+, and come within two hours:
  pirates, or on a Navy job, 1D 1-2, a rival power's raiders, who go for her. They size up the two of us first.
- **Our own fights**: she stays out of any fight we start, and any with the law, well clear (the user's pick 3b, 17 December 2026).
- **Failed**: she is destroyed or taken, or left behind when we get away. If we jump out of the fight she jumps too, if
  her drive and plant work and nobody is docked with her. Giving in to them loses her.
- **Repairs**: a fight leaves her with what stops her (manoeuvre drive at Thrust 0, power plant dead, jump drive out or
  destroyed) and any hull loss over a tenth; her crew see to the rest. Each is an Average (8+) check at Engineering, as a
  lost ship's. A hull mended is whole again. A shipyard does all of it in 1D days at her owners' cost, and is the only
  cure for a destroyed jump drive. While she can't go on, neither can we.
- **Giving her up** (Comms, Contacts): the job has failed. Her crew come off with us if she is stuck.

## Giving a job up (the user's pick, 30 December 2026)

- **Give the job up** is on every job's page (Comms, Contacts), not only an escort's. It asks first, and says so if some of it is done and would be paid for if it were reported.
- It has failed and is unpaid, as a job never handed in is when it runs out: whoever gave it won't call on us again, and the Navy or the Scouts count it as letting them down.
- Whatever we have aboard for it is ours, as stolen goods. Passengers, survivors and captives go ashore at the next port, and a prize crew aboard a lost ship come back to us (missionplay.ts `giveUpJob`).
- Not in Jump Space, in a fight, or with our people out on foot.

## How missions are offered (agreed 4 December 2026)

- **Asking round** stays as it is (Carouse or Streetwise, Average 8+, 1D hours; Effect 2+ brings a patron), and so
  do the bases' patrons.
- **The book's tables decide** (rules as written first): the patron on the Random Patron table, the mission on the
  Random Mission table (CRB p93), rolled again only if the ship still can't play it out. The new types make more of
  the table playable:

  | d66 | The book's mission | Played as |
  | --- | --- | --- |
  | 11 | Assassinate a target | Half the time a killing on foot (docs/ground-combat.md, Jobs on foot); else as targeted piracy, a ship |
  | 13 | Destroy a target | Assassination; anti-piracy from an anti-piracy patron (below) with a corsair base within 4 parsecs |
  | 14 | Steal from a target | Targeted piracy, a cargo; half the time a theft on foot (docs/ground-combat.md, Jobs on foot) |
  | 15 | Aid in a burglary | A theft on foot |
  | 16 | Stop a burglary | A place defended on foot |
  | 21 | Retrieve data or an object from a secure facility | Targeted piracy, a data packet (espionage); half the time on foot, a theft or something stolen got back |
  | 23 | Find a lost cargo | Search and rescue, the cargo; a third of the time something stolen is got back on foot |
  | 24 | Find a lost person | Search and rescue, the crew; a third of the time somebody held is freed on foot |
  | 26 | Sabotage a target | On foot |
  | 31-36 | The six transport jobs | As now |
  | 52 | Survey a planet | As now |
  | 54 | Explore a ruin | On foot |
  | 55 | Salvage a ship | Search and rescue, the vessel |
  | 61 | Hijack a ship | Targeted piracy, the ship |
  | 63 | Protect a target | A third of the time a place or a person defended on foot; else anti-piracy, from an anti-piracy patron (below) with a corsair base within 4 parsecs; else an escort (rolled again after a 66) |
  | 64 | Save a target | An escort; with none to be had, as 24 |
  | 65 | Aid a target | A place or a person defended on foot |
  | 66 | It is a trap | As now: the job is rolled again, and a trap waits |

  Still rolled again: the other ground missions (frame, investigate, capture a creature,
  entertain a noble and the like).
- **Espionage** is not a roll of its own: a mission rolled for 33 Spy, 45 Corporate Agent, 65 Agent of a Foreign
  Power or 66 Imperial Agent is briefed as espionage, its cargo a data packet or a person where it fits.
- **Official patrons**, who can offer a pardon and safe conduct: Naval Intelligence at a naval base, the Scout
  Service at a scout base, and in port 36 Police Officer, 53 Naval Officer and 66 Imperial Agent (the world's own
  authority for a police officer; the power's for the others; outside the Imperium, an Imperial Agent is the
  local power's agent, and called a Government Agent). Their safe conduct holds at the base, or the starport,
  where they were met.
- **Naval Intelligence**: its own 2D table (see Naval Intelligence's table).
- **The Scout Service** at a scout base (now: survey only) offers search and rescue as well (the user's,
  4 December 2026): a lost scout ship, the crew rescued. 1D: 1-3 a survey, 4-6 search and rescue (agreed).
  Taken and reported at the scout base, paid half as much again, an official patron (pardon and safe conduct), as
  its surveys are now.
- **How long they last**: each mission has its days, as now; a target-ship mission ends when she leaves the
  patron's reach (her route's last stop).
- **Anti-piracy patrons** (agreed 4 December 2026; the Navy, a local government or a corporation): 22
  Administrator, 23 Mayor, 36 Police Officer, 44 Corporate Executive, 45 Corporate Agent, 53 Naval Officer, 55
  Starport Administrator, 66 Imperial Agent (8 in 36), and Naval Intelligence at a naval base.
- **Traps** (agreed): with more of the table playable, 66 comes up before a playable mission 1 time in 17 (5.9%),
  where it was 1 in 8 (12.5%). Accepted, as the book's table gives it.

### The odds

- **A patron on asking round** (a total of 10+, Effect 2+): DM−1 8.3%, DM+0 16.7%, +1 27.8%, +2 41.7%, +3 58.3%. A
  rumour (8+): 27.8%, 41.7%, 58.3%, 72.2%, 83.3%.
- **Who**: each Random Patron entry 1 in 36. Official 8.3% (36, 53, 66); espionage 11.1% (33, 45, 65, 66);
  anti-piracy 22.2% (above). Search and rescue goals: vessel 11.1% (41, 42, 43, 46), crew 13.9% (24, 35, 53, 56,
  64), cargo 8.3% (12, 44, 45), the other 24 by the dice; overall vessel 33%, crew 36%, cargo 31%.
- **What**, in port (rolled again until playable; 17 entries):

  | Played as | Was | Now | Anti-piracy possible |
  | --- | --- | --- | --- |
  | Transport (31-36) | 85.7% | 35.3% | 35.3% |
  | Survey (52) | 14.3% | 5.9% | 5.9% |
  | Search and rescue (23, 24, 55) | | 17.6% | 17.6% |
  | Targeted piracy (14, 21, 61) | | 17.6% | 17.6% |
  | Assassination (11, 13) | | 11.8% | 5.9% (11 only) |
  | Anti-piracy (13, 63) | | | 11.8% |
  | Escort (64, and 63 with no pirate base near) | | 11.8% | 5.9% |
  | A trap (66) | 12.5% | 5.6% | 5.6% |

- **At the bases**: Naval Intelligence's own 2D table (below). The Scout Service 1D, 1-3 a survey, 4-6 search
  and rescue.

### Naval Intelligence's table (the user's design, 16 December 2026; patrons.ts navalPatronAt)

2D plus our standing with that power's Navy (patrons.ts navalStanding). Each DM is small and has its own limit; the
total has none.

| DM | How | Limit |
| --- | --- | --- |
| Missions done for this Navy (marque.ts navalMissions) | +1 at 3, +2 at 8 | +2 |
| Missions done for this officer (a regular called on) | +1 at 2, +2 at 4 | +2 |
| Asking round's Effect, or calling on a regular | +1 at Effect 4+, +2 at 6+; a regular +1 | +2 |
| The ship | armed +1, a military hull +1 more | +2 |
| The crew's service (Char-Gen careers) | Navy, Marines or Scouts +1; an officer (rank O1 up) +2 | +2 |
| Letter of marque | from this power +2; against it −2 | |
| Jobs let down (ShipState.navyFails) | −4 at its own base for 42 days, then −2 for 42; −2 at the power's other bases for 42 | none |

A total of 2 or less: the officer has a job but says we're not up to it (a regular's call is used up all the
same). The rows run in order of pay, the hostile jobs and the escorts repeated at the top. A row that can't be played from here
gives the row below; so does anti-piracy against a pirate base this Navy has already offered or given us, open
offers and running missions only (the user's pick 1a).

| Total | Job | Total | Job |
| --- | --- | --- | --- |
| 3 or less | Sealed dispatch | 14 | Raid on foot |
| 4 | Munitions | 15 | Escort a transport |
| 5 | Agent or defector | 16 | Salvage a lost ship |
| 6 | Quiet cargo | 17 | Hijack a ship |
| 7 | Reconnaissance | 18 | Escort a transport |
| 8 | Data packet | 19 | Hunt a renowned pirate |
| 9 | Find a lost crew | 20 | Raid on foot |
| 10 | Raid on foot | 21 | Escort a transport |
| 11 | Destroy a courier | 22 | Hunt a renowned pirate |
| 12 | Hijack a ship | 23 | Hijack a ship |
| 13 | Salvage a lost cargo | 24 up | Hunt a renowned pirate |

Rows 10, 14 and 20 were a foreign agent, the pirates and a ship to destroy until 25 December 2026 (docs/ground-combat.md, Jobs on foot). Rows 17 and 23 are meant for a commerce raid (a short letter against one enemy, prizes and a Navy fee); until
that is built they are hijacks. Old saves' closed bases become failures (a base closed until a date failed 84 days
before it).


### Regular patrons (the user's, 4 December 2026)

- A patron whose mission has been completed at a place is **more likely to reappear there, and easier to find**.
- The book: Contacts pass on useful information, and Allies further the Travellers' careers, "passing on useful
  information and rumours"; with no faster-than-light communication, they are met only in the same system (CRB
  pp90-91).
- **Agreed** (**house rules**, 4 December 2026):
  - A mission ended in full or partial success makes the patron a **regular** at the world (or the base) where
    they were met. A complete failure doesn't, and ends a regular's standing.
  - **Easier to find**: at that world, a regular is called on directly from Contacts, with no check: 1D hours,
    in port or at the base. They don't expire after 28 days as other contacts do.
  - **More likely to reappear**: called on, a regular has new work on 1D 4+ (50%), DM+1 for each further mission
    completed for them (at most +4: 100%; it was +2 until 13 December 2026). Once in each 28-day period. With no work, they pass on a rumour
    instead on 1D 4+, as a Contact would (CRB p91).
  - Their work is rolled as any patron's is, on the Random Mission table, by their own title on the Random
    Patron table, so a Naval Officer goes on wanting crews found and a Corporate Executive cargoes.
  - **Better work the more done** (the user's picks 1c 2b 3b 4a 5b, 13 December 2026; missionplay.ts regularPay):
    from 3 missions done, two jobs are rolled and the better paid is offered. Pay by missions done: 1 to 2 x1,
    3 to 4 x1.25, 5 to 9 x1.5, 10 or more x2, on each goal's pay. A late or part-done job changes nothing; only a
    complete failure ends their standing, as before.
  - Listed among the patrons on Contacts, with the missions done for them.

## Pay (agreed 4 December 2026)

Balanced by danger, effort and time (the user's word), against what the game pays now:

| Now | Pay | Average |
| --- | --- | --- |
| Transport data | 2D x Cr6,000 | Cr42,000 |
| Transport a person | 2D x Cr10,000 | Cr70,000 |
| Survey a planet | 3D x Cr10,000 | Cr105,000 |
| Naval Intelligence's corsair-base hunt | 4D x Cr20,000 | Cr280,000 |
| A pirate prize's crew (bounty) | 2D x Cr5,000 | Cr35,000 |
| A pirate prize impounded (finder's share) | 1D x Cr100,000 | Cr350,000 |
| A prize condemned by a prize court | a tenth of her value new, and her cargo | |

Agreed (Naval Intelligence and the Scout Service pay half as much again, as now; a trap pays nothing):

| Mission and outcome | Pay | Average |
| --- | --- | --- |
| Search and rescue: her location only | 2D x Cr5,000 | Cr35,000 |
| Search and rescue: the crew rescued | 3D x Cr10,000 | Cr105,000 |
| Search and rescue: the cargo retrieved | a quarter of the cargo's value | |
| Search and rescue: the vessel brought in | a salvage award, 5% of her value new (as a prize court's) | |
| Anti-piracy: the base found (the least partial success) | 4D x Cr20,000 | Cr280,000 |
| Anti-piracy: each pirate ship destroyed or taken | 2D x Cr10,000, on top of bounties and finder's shares | Cr70,000 |
| Anti-piracy: each captive handed in | Cr5,000, on top of the bounty | |
| Anti-piracy: every goal met | half as much again on the whole bonus | |
| Targeted piracy: the cargo delivered | 2D x Cr100,000 (was its value, which paid Cr32M for 16 t of Radioactives; the user, 14 December 2026) | Cr700,000 |
| Targeted piracy: the ship delivered | 2D x Cr100,000 | Cr700,000 |
| Targeted piracy: her cargo still aboard her when delivered | a quarter of its value (what our hold had room for is ours when she is boarded; the user, 14 December 2026) | |
| Targeted piracy: and the ship destroyed | 2D x Cr10,000 more | Cr70,000 |
| Assassination: a renowned pirate | 3D x Cr20,000, plus her crew's bounty if taken | Cr210,000 |
| Assassination: revenge or a rival | 4D x Cr25,000 | Cr350,000 |
| Protection on the target (high risk) | double the pay | |
| Espionage | the mission's pay, half as much again | |

- A partial success pays its own line and no more. Late pays nothing, as now.
- A pardon, from an official patron, comes on top of the pay (the user's).

## The screens (agreed 4 December 2026)

- **Broker becomes Comms** (the user's, 4 December 2026), now that it deals with patrons, missions and contacts as
  much as cargo. Only the name and the badge change: its label everywhere (the console's badge "BROKER", the
  terminal's station name, its side panel, the bridge HUD's and other panels' links, the Help tab, design.md), and a
  new badge in place of the scales: a dish aerial with three arcs of signal. Who sits there is
  unchanged (looks.ts brokerHand), and every roll is still made by the crew member most skilled at it. Its
  internal id is already "comms", so saves are untouched.
- **Mission colour**: mission targets and places in one colour of their own, orange, wherever they show: the
  Piloting map, Sensors' plot and ship list, Astrogation's star map, the bridge HUD (contacts now: unidentified
  red, the law blue, marque-covered green, the rest pale; rumours gold).
- **Comms, Contacts: no new tab** (the user's, 4 December 2026). All patrons' work and the rumours stay on the
  Contacts tab, laid out better: the new mission types and the existing ones alike (the six transport jobs,
  surveys, Naval Intelligence's and the Scout Service's jobs), and every rumour (market tips, corsair bases, port
  news). Layout (agreed), each section in a group box as Engineering's are (a fieldset, its legend the
  section's name in the accent colour, as wide as the panel), in this order:
  1. **Asking round**: for work and rumours (Carouse or Streetwise, as now), and what the last ask found.
  2. **Missions**: each job taken, with its goals ticked off as they are met (base located, 2 of 3 pirate ships,
     captives aboard), the days left, the pardon and safe conduct, and a Report button where it is reported. A
     finished mission stays a while with how it ended.
  3. **Offers**: patrons met with a job not yet taken: the patron and whether official, the goals with the pay for
     each, any pardon offered, the days, and where (the area, the place and time to intercept, the last known
     position, or the world to deliver to). Take the job, Turn it down, as now.
  4. **Rumours**: newest first, those on the route in green, as now.
  5. **Black market**: looking for a contact (the port's law, who goes, the fixer, the officials a contact can
     buy), the black market and the contraband aboard, as now.
  - The right panel: the mission or offer picked, in full (its patron, briefing, goals and pay at each level, and
    its places), or with none picked, the black market contact here.
  - Places are links that open Piloting or Astrogation on them.
- **Piloting**: the search area shaded in mission colour, its covered patches cleared away; Search (start or go on)
  when the ship is in it, as Lie in wait is offered; the place and time to intercept a target ship, marked; a
  target ship in mission colour, targeted as any ship is, her course and destination shown as now.
- **Astrogation**: the systems of an anti-piracy area outlined in mission colour; a target ship's next stop, once
  heard, marked.
- **Sensors**: mission contacts in mission colour on the Local plot and the ship list; the reading says
  "Mission target" and which mission.
- **Engineering**: alongside a crippled ship, her faults listed as a second repair list ("The Xyz's damage"),
  repaired with our crew and our spares as our own faults are.
- **Admin, Law**: a pardon granted is noted by the entries it wiped; safe conduct shows while it holds.
- **Admin, Help**: a section on missions, kept up to date. The ship's log records each mission's offer, goals met
  and end.
- **The bridge HUD**: a goal met goes up in mission colour ("Mission: the pirate base found in the Zila system").
