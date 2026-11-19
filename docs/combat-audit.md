# Ship combat against the rules: inconsistencies

Checked on 2026-11-19 against the Core Rulebook 2022 (pp155-177), High Guard 2022 and the Drinaxian Companion, in both directions: where the code differs from the book, and where the book has a rule the code leaves out. Page numbers are the printed ones. Line numbers are as of the working tree on that date.

Each item says whether design.md already chooses it ("documented") or not ("undocumented").

## 1. Bugs: the code doesn't do what it says

All seven fixed on 2026-11-19 (design.md, Ship combat, "After the rules audit"). For item 6 the code now follows design.md, which also lets pirates force a dock on a ship down to 60% of its hull. Two related points went with them: a new hit on a patched location carries on from its Severity (item 27), and a jump is barred with the power plant down to 0 (item 18, in part).

1. **Overload Drive never gives its +1 Thrust.** The book (Core p171) adds +1 Thrust for the next round. engine.ts:795 sets it in the Actions step and `endRound` clears it (engine.ts:487) before the next round starts. The roll and its critical-hit risk still apply.
2. **Reloading costs nothing and never runs out.** The button says the turret can't fire next round, but the mark is cleared at the round's end (engine.ts:811, 478). Racks always refill to 12, with no stock of missiles kept. Sandcasters can't be reloaded at all, though Core pp168 and 172 allow it.
3. **A Severity 1 drive hit becomes a lost point of Thrust.** game.ts turns it into `max(1, sev - 1)` faults. The book (p170) and design.md both say Thrust drops only from Severity 2.
4. **Jumping out ignores what the fight did.** `canJump` is fixed when the fight starts (game.ts:59). After a fuel tank is destroyed, the power plant is knocked out (Power 0), or the jump drive is destroyed, "Jump" is still offered. standDown then takes the jump fuel without checking, so fuel can go negative (main.ts:294).
5. **Patches last the whole fight.** A combat repair deletes the hit for good (engine.ts:771-775). The book (p172) and the Engineering screen say a patch holds 1D hours.
6. **design.md and the code disagree on boarding.** design.md says pirates board only a ship with a disabled drive or one that has surrendered. The code docks whenever they reach Adjacent, by an opposed Pilot check (pirates.ts:59-67, engine.ts:827-840).
7. **pirates.ts says the pirates jam incoming missiles.** Their `actions()` never does.

## 2. The code contradicts the book

Fixed on 2026-11-19 (second pass; design.md, Ship combat, "Second rules pass"): 9-21, 23-26, 28-33 (item 29 with the High Guard Thrust rule), the combat jump in item 10, and items 11-12. Item 8 done too (dogfights, design.md). Still open: 22 (kept: a missile hit with Effect 0 still does ×1, as a reading of the book), 27 (done with the first pass), 34 (the power fault now says −10%; poor maintenance still uses the same fault). The boarding table's Superior Armour and Superior Weaponry DMs stay out: personal armour and weapons aren't modelled.

### The round and movement
8. **No dogfight rules within 10 km.** Core pp164, 173-174: within Close or Adjacent, ships fight in six-second rounds with opposed Pilot checks, the winner at DM+2 and the loser at DM-2. The code keeps the six-minute, three-step round, and the clock moves six minutes a round there too. Every boarding and the distress-call trap (which starts at Close) pass through this range. The +1 range DM for Close and Adjacent (engine.ts:169) has no source in the book; its table gives +1 only at Short. Undocumented.
9. **Evasive action only uses Thrust kept back on purpose.** Core pp166, 171: any Thrust not spent on movement or manoeuvres can dodge. The code uses only the "kept" points (engine.ts:513), so holding the range wastes all of it. Undocumented.
10. **Jumping in combat is at the wrong difficulty.** Core p171: one level harder than normal on both Astrogation and Engineer (j-drive), and Core p157 makes the Engineer check Easy (4+), so Routine (6+) in combat. A failed check is a misjump. The code rolls Engineer at 10+ (engine.ts:819), treats failure as "not in time" with no misjump, then makes the real jump afterwards at normal difficulty (main.ts:276-288). Undocumented.
11. **Tactics is compulsory and capped.** Core p165: the commander *may* roll Tactics (naval) and its full Effect goes to Initiative. The code always rolls it and caps it at ±3 (engine.ts:258-260), so a crew with no Tactics loses about 3 Initiative. Tactics and Leadership go to two different people (ships.ts:222-223); the book has one captain. Undocumented.
12. **Banked movement is lost after a standoff round.** Thrust can build up over rounds to change band (Core p166); one round of net 0 wipes it (engine.ts:523). Undocumented.

### Damage and critical hits
13. **"Hull Severity increased by +1 / +1D" is taken as 1 (or 1D) hull points.** Core p170: these results raise the Hull location's Severity, and a Hull hit does that many dice of damage. The code takes a point or a die of hull and never raises the Hull Severity (engine.ts:713-728). These hits do far too little. Undocumented.
14. **Hull lost to critical hits skips the sustained-damage rule.** `hullMore` bypasses `damage()` (engine.ts:709), so no extra critical hit for each 10% of hull lost (Core p169). The same is true of hull lost in boarding. Undocumented.
15. **Weapon hits.** Core p170: Severity 5 makes D3 random weapons explode and Severity 6 makes 1D explode. The code hits one whole mount, sandcaster included (engine.ts:715-721). With no weapons left, a weapon hit goes to the hull instead of being rolled again. Undocumented.
16. **Fuel leaks.** Core p170: Severity 1 leaks 1D tons an hour, Severity 2 1D tons a round, until repaired. The code takes a fixed 2% or 5% once (engine.ts:714), and fuel isn't offered for repair. Undocumented.
17. **Sensor damage.** Severity 1's DM-2 applies only to the sensor lock, not to breaking locks, jamming or spotting a launch (engine.ts:739, 747, 759, 621). Any Severity 2+ hit drops the lock even when the range is still inside what the sensors can see. Undocumented.
18. **Power plant hits at Severity 1-3 do nothing.** Only Severity 4+ (Power 0) has an effect. Power 0 still allows sensor locks and jumping. Undocumented.

### Missiles and reactions
19. **Point defence removes Effect + 1 missiles.** Core p171: it removes the Effect, so Effect 0 removes none (engine.ts:643). Undocumented.
20. **A salvo is made per mount, not per ship.** Core p172: a salvo is all the missiles one ship launches at one target in a round (engine.ts:614-626). It matters only if a ship has more than one missile mount. Undocumented.
21. **Missile hits never give critical hits from Effect 6+** (engine.ts:662; Core pp168, 173). Undocumented.
22. **A missile hit with Effect 0 still does ×1 damage** (engine.ts:660). Core p173 multiplies damage by the Effect. Medium confidence on the book's intent. Undocumented.
23. **Countering missiles nobody saw.** Core pp172-173: the crew must know a salvo is coming to counter it, and may spot it at the start of each later round (8+). In the code, point defence and evasion work against unseen salvos, the pirates' AI ignores whether it saw them, and the spot roll is never repeated. Undocumented.
24. **Barbette lasers can do point defence.** High Guard pp29, 31 says they can't (ships.ts:161, engine.ts:299). Undocumented.

### Repairs in the fight
25. **Destroyed systems can be repaired in combat.** Core p172: only a hit's effects can be quick-repaired, and destroyed equipment can't. The code offers repair at any Severity (engine.ts:355-358), including a destroyed jump drive (after which Jump is offered again) or a destroyed computer. Undocumented.
26. **Repairing the Weapon location doesn't change any weapon.** It clears the hit and leaves the turret's state as it was. Undocumented.
27. **A patched location starts again at Severity 1** when hit again (engine.ts:703), so a location at Severity 6 can escape the 6D rule. Medium confidence on the book's intent. Undocumented.

### Boarding and docking
28. **The quick boarding rule is cut short** (Core p175; engine.ts:843-856). Undocumented.
    - The Superior Armour and Superior Weaponry DMs are missing.
    - A result of 7+ (storm the ship at once, no damage) is treated like 4-6, so the ship always takes 1D.
    - The 2D rounds of pacifying after a 4-6 never happen.
    - -7 or worse (the defenders may board back at DM+4) is treated like -4 to -6.
    - "No marines" is tested as nobody with Gun Combat or Melee.
29. **Docking.** Undocumented.
    - A willing dock needs no roll; Core p152 asks a Routine (6+) Pilot check.
    - Docking costs no Thrust; Core p166 treats it as a manoeuvre costing a point.
    - Forcing a dock on a ship still under power needs more Thrust than the target (High Guard p125).
    - Boarding starts in the Manoeuvre step; Core p175 puts it in the Actions step.

### After the fight
30. **Faults lose how bad the damage was.** Any number of drive faults enters the next fight as Severity 2 (ships.ts:239-244), so a drive at Thrust 0 fights as Thrust −1. Weapon faults always land on the first turret. A destroyed turret comes back merely damaged. Undocumented.
31. **Destroyed equipment is mended with spare parts.** Core p159: destroyed items must be replaced. A destroyed jump drive becomes one ordinary fault, and a turret marked "refit needed" is repaired like any fault (upkeep.ts:234-255). Undocumented.
32. **A turret patched in the fight leaves no fault** (engine.ts:786, game.ts:143). Core p172: a patch only lasts hours. Undocumented.
33. **Proper repairs ignore Severity.** Core p159 takes the Severity off the Effect that sets the spares needed; battle faults keep no Severity (upkeep.ts:225-227). Undocumented.
34. **The power fault says -25%.** The book's figures are -10%, -10%, -50%, 0 (game.ts:128, upkeep.ts). Undocumented.

## 3. The book has it; the code doesn't

- **Surprise** (Core p165): the distress-call trap, a ship pretending to be harmless, is the book's own example. The victim can't act in round 1. The trap opens with the usual hail.
- **Ship software** (Core p161): Fire Control (DM+n to a gunner, or automated attacks) and Evade (DM-n to attacks on the ship). The player's Far Trader has Fire Control/1, and the Corsair Fire Control/1 and Evade/1.
- **Crew hits hurt nobody** (Core p170): no damage to anyone, no life support failure. Bridge station hits, the computer reboot and halved bandwidth have no effect.
- **One action per crew member** (Core pp164, 171): the code gives one per duty, so a second engineer does nothing, while one person can fill five duties. Not done either: reassignment (p172), the pilot firing a turret at DM-2 (p166), and the pilot-gunner's choice between evasion and point defence (High Guard p95).
- **Sand:** against energy and particle weapons too (High Guard pp29, 38); +1 for each linked sandcaster (Core p168); against boarders, 8D each (Core p171).
- **Missiles over long flights** are halved for each five rounds in flight (High Guard p37). Flight time is fixed at launch, so fleeing can't buy time.
- **Called shots** at any location (Core p169); the code offers only the drive and the weapons.
- **Defences against boarders:** the ship's security systems (Core p162), and tumbling or forced entry (High Guard pp129-132).
- **The player boarding or taking the pirate ship** (Core pp172, 175; High Guard p129; prize crews in the Drinaxian Companion p63). The player also can't fire at a docked pirate (engine.ts:325).
- **Moving the loot:** cargo transfer between ships is slow and risky (Drinaxian Companion pp78-79). The code's plunder is instant. Heaving to at the hail costs no time at all.
- **Pirate ships in poor condition** (High Guard p128); the code flies them as built.
- **Hostile vessels** (24, 51) are in bold in the book, so they can't be ignored, with a roll for type. The code still only has them shadow the ship. Ship in Distress doesn't roll for type, and 61 "Unusually Daring Pirate" is an ordinary pirate.
- **Starting range** comes from an Electronics (sensors) check (Core p156), and most hostile meetings begin at Very Long or Distant (p165). The code picks Medium, or Long two times in five. Documented as a choice.
- **Barbette types:** fusion, plasma, railgun and ion barbettes are dropped from designs without notice (ships.ts:159). Railgun ammunition, the Radiation trait, and firmpoint limits for ships under 100 tons are missing too.
- **Jumping inside the 100-diameter limit** is allowed at DM-4 (Core p157). The fight only offers a jump from clear space.
- **Smaller:**
  - the Battle System DM to Tactics (High Guard p74);
  - holographic controls, DM+2 to Initiative (High Guard pp51-52);
  - Offline System and Overload Plant (Core p171);
  - the overload penalty lasting until the drive is maintained, not just the fight;
  - Engineer specialities and characteristics: overload is Engineer (m-drive) with INT, jump is Engineer (j-drive) with EDU, but the code uses the engineer's best hand for both.

Since done (design.md): surprise (as DM+6 Initiative), ship software (Fire Control, Evade, and buying them), crew hits as personal damage, and the sensor suite's DM on identifying traffic.

## 4. Choices design.md already records (for the record)

- Escape by opening past Distant (High Guard p26 has bands beyond it).
- A ship at Hull 0 ends the game (Core p168: a wreck, those aboard left without power or life support).
- The crew patch up sensor, bridge and armour hits after the fight for free. Core p159 asks a check, time and spares, and replacement for anything destroyed.
- The user's loot rule: cargo and 25% of credits. The books have pirates take the most valuable cargo and supplies (Core p156), and fuel, ammunition and parts (Drinaxian Companion p65), and perhaps the ship itself (High Guard p128).
- 4-9 raiders. The total aboard (8-13) is more than a Scout/Courier's four staterooms can hold even sharing. The Drinaxian Companion p63 calls 12 a large complement for a 200-ton raider.
- Torpedoes, bays, fighters, stealth, screens, fleets: "later".

## 5. Errors in the docs and comments

- combat-research.md:87 says a jump is possible only beyond the 100-diameter limit. Core p157 says it is only *safe* beyond it.
- combat-research.md:383 still says pirates only shadow the ship.
- combat-research.md:387 says the -25% power fault matches a Severity 1-2 hit (the book: -10%).
- combat-research.md cites High Guard p97 for contact holding through a battle; it is on p98.
- ships.ts:116 cites Core p171 for the 1D-hour patch; it is p172 (and p159).

## 6. Found on the way, outside combat

- The ordinary jump (jumping.ts:48) rolls Engineer (j-drive) at 8+, then a second "Jump" roll at 8+. Core p157 has one Easy (4+) Engineer check, modified by the Astrogation task chain, with misjumps on a failure.
