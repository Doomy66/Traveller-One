# Space combat research for TravellerOne

Research for ship-to-ship combat (Mongoose Traveller 2nd edition, 2022 update), drawn from the Core Rulebook 2022, High Guard 2022 and the Drinaxian Companion. Rules are described in my own words with printed page numbers (Core and High Guard: printed page = PDF page − 1; Drinaxian Companion the same); the books' tables are summarised, giving only the values the game would need.

## Sources

| Book | Printed pages used | What is there |
| --- | --- | --- |
| Core Rulebook 2022 | 63, 68, 79, 152, 155-162, 164-177, 179, 181 | The whole space combat chapter (164-175), repairs (159), sensors (160), software (161), ship security (161-162), hull and armour (176-177), power (152, 179), sensor suites (181), Gunner skill (68), task chains (63), weapon traits (79) |
| High Guard 2022 | 10-13, 26-42, 43-44, 54-55, 73-78, 82-83, 95-98, 102-134 | Hull points and armour, weapons and screens, armoured bulkheads, emergency power, countermeasures, combat software, detection and stealth, crew roles, fighters, fleet battles, boarding actions |
| Drinaxian Companion | 63-79, 93 | Action stations, commerce raiding, the realities of piracy (response, watch lists, capture), cargo transfer, one surrender DM |

The Pirates of Drinax campaign book (which the Companion cites for a crew Morale value), the Traveller Companion and Specialist Forces are not on disk. The two Drinax adventures on disk (The King is Dead, The Once and Future Prince) add no combat rules.

## 1. The combat round

### Scale and length (Core p164)

- Space combat runs in six-minute rounds. Each round every crew member at a duty acts, or moves to another duty.
- Anything within Close range (10 km or less), or a fight with people or vehicles, switches to the dogfight rules with six-second rounds (p173-174). A dogfight is fought out to its end before the six-minute rounds resume.
- Ships fight the way submarines do, at long range and slowly; the book sets the mood but the rules are abstract: only the range between each pair of ships is tracked, not positions (p165).

### Starting a battle (Core p165; High Guard pp26, 76-77)

- Hostile encounters usually begin when the ships first detect each other, at Very Long or Distant range; fighting starts once someone closes to weapons range, usually Long or Medium. A pirate posing as a merchant may get as close as Close.
- **Pinpointing a target** before it can be fought (HG pp76-77): an Average (8+) Electronics (sensors) check, 1D minutes, EDU, with active sensors. DMs: +1 per TL the detector is ahead; +2 if the target runs active sensors; +1 per point of Thrust the target is using; +1 if its power plant is running; +6 if its transponder or radio is on; +2 for a deployed extended array; −2, −4 or −6 for stealth coating; plus the detector's sensor suite DM (Core p181: Basic −4, Civilian −2, Military 0, Improved +1, Advanced +2). Failure: position (or even that it is a ship) unclear; exceptional failure: taken for a rock or junk. Very large targets: +2 at 100,000 tons, +4 at 500,000 tons (HG p26).
- Once detected, contact holds for the battle (HG p98), except stealthy ships, which must be reacquired whenever the range opens by a band (HG p77; see section 8).
- **Surprise** (Core p165): hard in space, but a ship that approaches unseen (damaged sensors, an inattentive sensor operator, hiding behind a body, a disguise) gets a round in which its victim cannot act at all.

### Initiative (Core p165, p171)

- Rolled once per ship at the start: 2D + the pilot's Pilot skill + the ship's Thrust.
- At the start of the battle the captain (or fleet commander) may make a Tactics (naval) check; its Effect is added to the ship's (or fleet's) Initiative.
- In each Actions Step the captain may make a Leadership check; its Effect, positive or negative, is added to Initiative for the next round only.

### The three steps (Core p164)

Every round runs through three steps, and in each step the ships act in Initiative order:

1. **Manoeuvre Step**: each ship spends its Thrust on movement (changing range) and combat manoeuvring.
2. **Attack Step**: each ship fires its weapons, or launches boarding actions.
3. **Actions Step**: each crew member takes one action for their duty (repairs, sensor locks, electronic warfare, jumping, launching craft, reassignment).

Reactions (evasive action, point defence, dispersing sand, angling screens) happen during the Attack Step, in response to an attack (p171). High Guard calls this the Reaction step and notes that a lone pilot-gunner must choose between evasive action and point defence in it (HG p95).

### Range bands and movement (Core pp165-166)

| Band | Distance | Thrust to move one band | Typical |
| --- | --- | --- | --- |
| Adjacent | 1 km or less | 1 | docked ships |
| Close | 1-10 km | 1 | dogfighting |
| Short | 11-1,250 km | 2 | same orbital path |
| Medium | 1,251-10,000 km | 5 | surface to orbit |
| Long | 10,001-25,000 km | 10 | near a planet |
| Very Long | 25,001-50,000 km | 25 | within the jump limit |
| Distant | over 50,000 km | 50 | distant ships |

- The Thrust shown is what it costs to move from that band to the next one in or out. Thrust can be banked over several rounds to change a band.
- **Closing**: if both ships want to close, the Thrust each spends on movement is added together.
- **Chasing or escaping**: subtract the lower Thrust from the higher; the faster ship gains or pulls away by the difference.
- At Long and beyond it takes so much Thrust to change band that ships rarely bother unless boarding or fleeing.
- Moving to Close or Adjacent starts a dogfight at once (p166).
- High Guard extends sensor range beyond Distant (HG p26): Distant runs to 300,000 km, the practical limit for attacks; Very Distant (to 5 million km) makes all sensor checks Formidable (14+); Far (beyond) shows only jump flashes and size to the nearest 10,000 tons.

### Combat manoeuvring (Core p166)

Thrust not spent on movement buys manoeuvres, one point each, each at most once a round except evasive action:

- **Aid gunners**: a Pilot check that starts a task chain with the gunners (the next check gets the task chain DM, Core p63: Effect −6 or worse −3; −2 to −5 −2; −1 −1; 0 +1; 1-5 +2; 6+ +3).
- **Docking**: a Pilot check; against an unwilling ship, opposed Pilot checks with the docking ship at DM−2. Docking allows boarding. (A willing dock is a Routine (6+) Pilot check, 1D minutes, p152.)
- **Evasive action**: unspent Thrust kept as a reaction (section 3).

### Dogfights (Core pp173-174; High Guard pp103-104)

- Six-second rounds and the ordinary combat sequence, not the three steps. Joining one is automatic when hostile ships are close enough.
- Each round both pilots make opposed Pilot checks: −1 for a ship of 50 tons or more, −2 at 100 tons or more and a further −1 per 100 tons above 100; −1 for each extra enemy in the dogfight after the first; +1 per point of Thrust committed to the dogfight.
- The winner puts the loser in whichever fire arc it likes and chooses which of the loser's arcs it sits in; the winner gets DM+2 to attacks this round, the loser DM−2. A draw means neither may use fixed weapons. Turrets fire in any arc, so usually only the penalty bites.
- If the dogfight carries on, last round's winner adds the margin of that round's opposed check as a DM to this round's.
- Spacecraft dogfighting vehicles in atmosphere take a further DM−2.
- Ships in a dogfight cannot act against ships further off, and those outside should not fire in (see section 7 for High Guard's DM−4).
- A dogfight starts when a craft ends its manoeuvre within Close or Adjacent of an enemy and ends when one gets beyond Close (HG p103).
- **Escaping a dogfight** needs more Thrust than the enemy, or the enemy's leave.

### Escaping (Core pp157, 171, 174; High Guard p128)

- Outrun: the faster ship opens the range by the Thrust difference each round. A ship with equal or better Thrust can, in principle, avoid being boarded for ever (HG p125).
- **Jump**: the Engineer's Jump action. Safe only beyond the 100-diameter limit of any body larger than the ship; inside it the jump is still possible at DM−4 (p157); in combat the plot is rushed to 1D minutes by making both the Astrogation and the Engineer (j-drive) checks one difficulty level harder. Jump power must be available (p152). A jumpbreaker missile hit imposes DM−8 on jump checks this round and next (HG p37).
- Jumping, or a micro-jump within the system, ends a pursuit outright (HG p128).

## 2. Crew duties and their actions

### Duties (Core p164)

Each crew member taking part is assigned one duty. There is one pilot and one captain; the other duties may have several people, and people may change duty during the battle (taking a round to do so).

- **Pilot**: Initiative, movement, combat manoeuvring, evasive action. May fire the weapons in one turret at DM−2, or fixed-mount weapons (p166).
- **Captain**: Tactics (naval) at the start, Leadership during it.
- **Engineer**: power plant, drives, damage control.
- **Sensor operator**: sensor locks, electronic warfare, missile detection.
- **Turret gunner**: one per turret (or barbette); chooses which turret at the start.
- **Bay gunner**: one per bay (small 1, medium 2, large 4 crew; HG p31).
- **Marine**: repels or makes boarding actions.
- **Passenger**: anyone else, in their stateroom.

### Actions by duty

| Duty | Action | Check | Effect |
| --- | --- | --- | --- |
| Pilot | Manoeuvre (Manoeuvre Step) | none, or Pilot for aid gunners/docking | spend Thrust (above) |
| Pilot | Evasive action (reaction) | none | each unspent Thrust point dodges one attack: that attack takes DM − pilot's skill (p171) |
| Captain | Tactics (start of battle) | Tactics (naval) | Effect added to Initiative (p165) |
| Captain | Improve initiative (Actions) | Leadership | Effect added to Initiative next round only (p171) |
| Gunner | Fire (Attack Step) | Gunner (turret, or capital for bays/spinals) + DEX, 8+ | see section 3 |
| Gunner | Point defence (reaction) | Gunner (turret) | removes missiles equal to Effect (section 5) |
| Gunner | Disperse sand (reaction) | Gunner (turret) | adds 1D + Effect to armour against one laser attack |
| Gunner | Angle screens (reaction, HG) | Gunner (screen) | section 3 |
| Gunner | Reload turret (Actions) | none; anyone with Gunner | that turret cannot attack this round (p172) |
| Sensor op | Sensor lock (Actions) | Electronics (sensors) | DM+2 to the ship's attacks on that target until the lock is broken (p172) |
| Sensor op | Electronic warfare (Actions) | opposed Electronics (comms) to jam comms; opposed Electronics (sensors) to break a lock; Difficult (10+) Electronics (sensors) against a missile salvo | p172-173 |
| Sensor op | Detect missiles | Routine (6+) or Average (8+) Electronics (sensors) | section 5 |
| Engineer | Jump (Actions) | Astrogation and Engineer (j-drive), each one level harder | 1D minutes (p171) |
| Engineer | Offline system (Actions) | Engineer (power), 1 round, EDU | shut down any systems to free Power for later rounds; another round to bring them back (p171) |
| Engineer | Overload drive (Actions) | Difficult (10+) Engineer (m-drive), 1 round, INT | +1 Thrust next round; Effect −6 or worse: Severity 1 critical hit to the M-drive; cumulative DM−2 on each further try until 1D hours of maintenance (p171) |
| Engineer | Overload plant (Actions) | Difficult (10+) Engineer (power), 1 round, INT | +10% Power next round; same failure and repeat penalties (p171-172) |
| Engineer | Repair system (Actions) | Average (8+) Engineer, 1 round, INT or EDU, DM − Severity | section 4 |
| Marine | Boarding action (Actions) | section 6 | only at Adjacent |
| Anyone | Reassignment (Actions) | none | takes the new duty next round, does nothing else (p172) |

The Core Rulebook leaves the sensor lock's difficulty unstated; Average (8+) is the default for any check (High Guard p98 uses Average (8+) for holding a contact).

### Automated duties and software (Core pp161, 164-165; High Guard pp73-75)

- **Fire Control/1-5** (TL9-13, bandwidth 5-25): the computer fires that many turrets a round on its own, or gives a gunner that DM, or a mix (Fire Control/2: two automated attacks, or one gunner at +2, or one automated attack at +1).
- **Evade/1-3** (TL9/11/13, bandwidth 10/15/25): every attack on the ship takes a negative DM equal to the rating.
- **Auto-Repair/1-2** (TL10/12, bandwidth 10/20): that many repair attempts a round, or a DM to one; needs repair drones.
- **Intellect plus Expert** software can act as engineer, pilot or sensor operator.
- High Guard adds: Advanced Fire Control/1-3 (DM+rating to all the ship's attacks; does not stack with Fire Control; fires nothing itself), Launch Solution/1-3 (DM+rating to missile and torpedo salvoes), Electronic Warfare/1-3 (DM+rating to electronic warfare), Broad Spectrum EW (an automatic, unskilled electronic warfare action against every salvo launched within Long), Point Defence/1-2 (point defence for other ships within Close, or Short at /2), Battle System/1-3 (DM+rating to Tactics (naval)), Battle Network/1-2 (sensor hand-off to allies within Medium or Long), Screen Optimiser (angles screens automatically at DM+0), Virtual Crew (replaces up to five pilots, gunners or sensor operators).
- A countermeasures suite (TL13) gives DM+4 to jamming and electronic warfare; a military one (TL15) DM+6 (HG pp54-55).

## 3. Attacks

### The attack roll (Core pp166-167)

- The attacker declares the attack and target; the target then decides whether to take evasive action; then the gunner rolls 2D + Gunner (speciality) + DEX DM, and 8+ hits. Damage is rolled and the attack's Effect added (section 4).
- A weapon cannot attack beyond its listed range band (p167).

### DMs to attack rolls

| DM | Source |
| --- | --- |
| +1 Short, 0 Medium, −2 Long, −4 Very Long, −6 Distant | range (Core p167) |
| +2 pulse laser, +4 beam laser | turret and barbette lasers (Core p167; HG pp28-29, 31) |
| +1 per full 1,000 tons of target, max +6 | target size (Core p167) |
| +2 | sensor lock on the target (Core p172) |
| − pilot's Pilot skill | target's evasive action, per Thrust point kept (Core p171) |
| − Evade rating | target's Evade software (Core p161) |
| + Fire Control or Advanced Fire Control rating | own software |
| −2 | pilot firing a turret (Core p166) |
| −2 | called shot (Core p169) |
| −1 | weapon with a Severity 1 critical hit |
| +1 to +6 | Smart trait: the weapon's TL minus the target's, at least +1, at most +6 (Core p79) |
| +2 / −2 | dogfight winner / loser |
| −2 vs targets of 2,000 tons or less, −4 vs 100 tons or less | bay weapons (HG p32) |
| −4 to −8 by target size, and more at Adjacent to Short | spinal mounts (HG pp34-35) |
| −3 | a laser drill used as a weapon (HG p28) |
| +2 / −2 and ×1/10 damage | Ground-scale weapon against a spacecraft; a Spacecraft-scale weapon against a ground target is −2 and ×10 damage with Blast 10 (Core p167) |
| task chain DM | pilot's aid gunners manoeuvre |

### Ship weapons (Core p168; High Guard pp28-31)

All are Spacecraft scale. The values a game needs (range is the maximum band; Power per weapon from High Guard; turrets also draw 1 Power each):

| Weapon | TL | Range | Damage | Power | Notes |
| --- | --- | --- | --- | --- | --- |
| Beam laser (turret) | 10 | Medium | 1D | 4 | DM+4 to hit; point defence |
| Pulse laser (turret) | 9 | Long | 2D | 4 | DM+2 to hit; point defence |
| Missile rack (turret) | 7 | special | 4D | 0 | Smart; 12 missiles a turret (4 on a firmpoint); Cr250,000 to refill 12; nuclear missiles 1DD, Radiation, Cr450,000 per 12 and illegal in most places |
| Sandcaster (turret) | 9 | special | special | 0 | 20 canisters a turret (4 on a firmpoint), Cr25,000 to refill |
| Particle beam (turret) | 12 | Very Long | 3D | 8 | Radiation |
| Plasma gun (turret) | 11 | Medium | 3D | 6 | |
| Fusion gun (turret) | 14 | Medium | 4D | 12 | Radiation |
| Railgun (turret) | 10 | Short | 2D | 2 | AP 4; 12 shots |
| Laser drill (turret) | 8 | Adjacent | 2D | 4 | AP 4; DM−3 as a weapon |
| Particle barbette | 11 | Very Long | 4D (×3) | 15 | Radiation; the only barbette in the Core Rulebook |
| Pulse / beam laser barbette | 9 / 10 | Long / Medium | 3D / 2D (×3) | 12 | keep the laser DMs; no point defence |
| Missile barbette | 7 | special | 4D | 0 | five missiles a salvo, 25 held |
| Torpedo barbette | 7 | special | 6D | 2 | Smart; three torpedoes held |
| Ion cannon barbette | 12 | Medium | 7D | 10 | Ion (section 8) |
| Plasma / fusion / railgun barbettes | 10-12 | Medium | 3D-5D (×3) | 5-20 | AP 2-5; the fusion barbette also Radiation |

- **Barbettes** are heavy turrets: one hardpoint, 5 tons inside the hull, one gunner, Gunner (turret), military only (black market otherwise). Damage after armour is multiplied by 3 (HG p29).
- **Bays** (military only, HG pp31-34): small (50 t, 1 hardpoint, 1 gunner, ×10), medium (100 t, 1 hardpoint, 2 gunners, ×20), large (500 t, 5 hardpoints, 4 gunners, ×100); Gunner (capital). Missile bays fire 12, 24 or 120 missiles a salvo; torpedo bays 3, 6 or 30. Rarely relevant to a merchant except as something to run from.
- **Spinal mounts** (×1,000) cannot attack ships under 2,000 tons unless they are stationary (HG p34): a merchant need only know they exist.

### Mounts (Core p168; High Guard pp26, 28)

- One hardpoint per 100 tons; one turret, fixed mount or barbette per hardpoint. Single, double and triple turrets cost 1 ton each. A fixed mount fires only straight ahead (facing then matters, Core p165).
- A turret may hold different weapons, but only one type fires in a round. Same-type weapons in one turret fire together: one attack roll, and each extra weapon adds +1 per damage die (three pulse lasers: 2D+4). Linked sandcasters add +1 each to the armour they give. Missiles in a turret do not take this bonus; they make one salvo.
- One gunner works a turret or fixed mount however many weapons it holds.
- **Pop-up mountings** hide weapons from an exterior scan until deployed (HG p28).

### Sandcasters and screens

- **Disperse sand** (reaction, Core p171): a successful Gunner (turret) check against an incoming laser attack adds 1D + Effect to the ship's armour against that attack only, using one canister. High Guard extends sand to energy and particle weapons (HG pp29, 38).
- Sand against boarders: on a successful check, each boarder takes 8D Ground-scale damage.
- Other canisters (HG p38): chaff (DM−1 to sensor and comms checks and missile attacks within the cloud; no laser protection), anti-personnel (3D Ground scale around the ship), pebble (1DD Ground scale against boarders), sandcutter (halves an enemy's sand at Adjacent or Close). A shockwave missile hit denies sand this round and the next (HG p38).
- **Screens** (HG pp40-41): Gunner (screen) checks, the Angle Screens reaction, once a round per gunner. A success reduces damage (after armour) by the screen's dice times the Effect. Meson screens (2D×10 against mesons, TL13) and nuclear dampers (2D against fusion weapons and nuclear warheads, removing Radiation; TL12). Military kit, not for a trader.

### Point defence

See section 5. Only turret lasers (beam or pulse) can do it, and a weapon used for point defence cannot attack in the same round, or the reverse (Core p171).

## 4. Damage

### Armour, hull and wrecks (Core pp168, 176; High Guard pp10, 12-13, 29)

- Damage is the weapon's dice plus the attack's Effect, then the target's Armour is subtracted (AP reduces the armour first); what is left comes off Hull. For barbettes and bays the remainder is then multiplied by the damage multiple.
- **Hull points**: 1 per full 2.5 tons of hull (1 per 2 tons for 25,000-99,999 tons; 1 per 1.5 tons above). Reinforced hulls +10%, light hulls −10% (HG pp10, 12), dispersed structures −10% (Core p176).
- **Armour** starts at 0 and is bought by type: titanium steel (TL7, max 9 or TL), crystaliron (TL10, max 13 or TL), bonded superdense (TL14, max TL), molecular bonded (TL16, max TL+4; tachyon weapons lose AP against it). Dispersed structures cannot be armoured.
- At 0 Hull a ship is wrecked: inoperable, beyond economic repair, with no power or life support (p168). It can still be salvaged (p156).

### Critical hits (Core pp168-169)

- **When**: an attack with Effect 6 or more that does damage after armour.
- **Where**: 2D on the location table, rerolling a location the ship lacks: 2 sensors, 3 power plant, 4 fuel, 5 weapon, 6 armour, 7 hull, 8 manoeuvre drive, 9 cargo, 10 jump drive, 11 crew, 12 bridge.
- **How bad**: Severity = Effect − 5.
- **Again to the same place**: the new Severity, or the old plus one, whichever is higher; new effects apply at once. A location at Severity 6 takes no more critical hits: each further one does 6D damage instead.
- Extra damage from critical hits ignores armour.
- **Sustained damage**: every time a ship has lost a further 10% of its starting Hull, it suffers a Severity 1 critical hit at a random location.
- **Called shots** (p169): at Short range or less, with direct-fire weapons (not missiles or torpedoes), DM−2; if it hits and is a critical hit, the attacker picks the location.
- "Hull Severity increased" in the effects below means the ship's Hull location gains that much Severity, and so takes the Hull damage for the new level.

### Critical hit effects by location and Severity (Core p170)

Summarised from Severity 1 to 6:

- **Sensors**: DM−2 to sensor checks; then blind beyond Medium, Short, Close and Adjacent in turn; at 6 disabled.
- **Power plant**: Power −10%, −10% again, −50%, then 0; at 5 also Hull +1, at 6 Hull +1D.
- **Fuel**: leak 1D tons an hour; leak 1D tons a round; lose 1D×10% of the fuel; tank destroyed; destroyed with Hull +1; destroyed with Hull +1D.
- **Weapon**: a random weapon at DM−1; one disabled; one destroyed; one explodes (Hull +1); D3 explode (Hull +1); 1D explode (Hull +1).
- **Armour**: −1; −D3; −1D; −1D; −2D with Hull +1; −2D with Hull +1.
- **Hull**: the ship takes Severity-many dice of damage (1D to 6D).
- **Manoeuvre drive**: DM−1 to all checks to control the ship; from 2 to 4 also Thrust −1 each time; at 5 Thrust 0; at 6 Thrust 0 and Hull +1.
- **Cargo**: 10% lost; 1D×10%; 2D×10%; all; all with Hull +1 (5 and 6).
- **Jump drive**: DM−2 to jump checks; disabled; destroyed; destroyed with Hull +1 (4 to 6).
- **Crew**: one random occupant takes 1D; life support fails within 1D hours; 1D occupants take 2D; life support fails within 1D rounds; everyone takes 3D; life support fails.
- **Bridge**: a random bridge station disabled; the computer reboots (no software this round and next); computer bandwidth halved; a station destroyed and its occupant takes 1D×1D; computer destroyed; a station destroyed, occupant 1D×1D, Hull +1.

Mitigations from High Guard: armoured bulkheads round a component reduce the Severity of critical hits there by 1, to a minimum of 1 (10% of the item's tonnage, MCr0.2 a ton, p43); an emergency power system gives five rounds at 90% Power after a power plant hit of Severity 3 or more, but fails at Severity 6 (p44).

### Weapon traits that change damage (Core p79; High Guard pp30-31)

- **Radiation**: the target's crew near the point of impact take 2D×60 rads (Spacecraft scale). High Guard's shortcut for big ships: a cumulative DM−1 to everything the ship does per 10% of Hull lost to radiation weapons (per 40% with radiation shielding).
- **Smart**: DM equal to TL difference, +1 to +6.
- **AP n**: ignores n points of armour.
- **Ion** (HG p30): ignores armour; damage comes off the target's Power instead of Hull, until it has finished its next set of actions; on Effect 6+ for D3 rounds. Hardened systems (/fib) can have Power set aside first. Ion missiles take 2D×5 × Effect Power, ion torpedoes 4D×10 × Effect. Pirates and customs use ion weapons to disable ships for capture.

### Repairs during and after a fight (Core pp159, 172; High Guard pp54, 121)

- **In combat** (Repair System, p172): an engineer makes an Average (8+) Engineer check (1 round, INT or EDU) at DM − Severity, gaining a cumulative +1 for each round spent on the same critical hit; a new critical hit to that location while working resets it. Success removes the effects only, for 1D hours (a jury-rig, p159). Lost Hull and destroyed weapons or equipment cannot be fixed this way: they need the ship to leave combat.
- **Repair drones** (Core p159; HG p54: 1% of tonnage, minimum 1 ton, MCr0.2 a ton): let someone with Electronics (remote ops) take a Repair System action, as if Engineer 1 or their remote ops level, whichever is lower. Auto-Repair software needs them.
- **Proper repair of a critical hit** (p159): an Engineer or Mechanic check (1D hours) plus spare parts by the check's Effect: Effect 1 needs 1 ton, 2 0.8, 3 0.6, 4 0.4, 5 0.2, 6 none; the book says the Severity is taken off the Effect for this. Destroyed weapons and equipment must be replaced, not repaired.
- **Hull**: each point back is a Routine (6+) Mechanic check, 1 hour, INT or EDU, and 1 ton of spare parts (p159). Spares cost Cr100,000 a ton.
- Overload drive and plant penalties clear with 1D hours of maintenance (p171-172).

### Power during a fight (Core pp152, 171, 179; High Guard pp28-33)

- Power needed: basic systems 20% of hull tonnage, manoeuvre drive 10% of tonnage × Thrust, jump drive 10% of tonnage × jump rating (only when jumping), sensors (Civilian 1, Military 2, Improved 4, Advanced 6), each turret 1 plus its weapons' Power (table above).
- Most ships have power for everything; underpowered designs and power plant hits make the engineer's Offline System and Overload Plant actions matter. If there is not enough for the jump drive it cannot be used.

## 5. Missiles and torpedoes (Core pp172-173; High Guard pp36-40)

### Launching

- A salvo is every missile one ship launches at one target in one round (one rack, a triple turret's three, dozens from several turrets or bays). Different missile types at the same target make separate salvos.
- A salvo flies at Thrust 10 and arrives after a number of rounds set by the launch range: Medium or closer: immediately; Long: 1 round; Very Long: 4; Distant: 10. A missile that has not arrived in 10 rounds is spent and inert.
- High Guard's flight times by Thrust (HG p37): Thrust 6 missiles take 1 round from Medium, 4 from Long, 6 from Very Long, 21 from Distant; Thrust 12 take 3 from Very Long and 9 from Distant; Thrust 15 take 2 and 7; Short and below are always immediate.
- High Guard also halves the missiles in a salvo for every full five rounds of flight (guidance and motor failures). Torpedoes and long-range missiles are exempt (HG p37).
- The target must have been detected before missiles are launched at it; at Distant, friendly-fire mistakes are easy.
- At Adjacent or Close, missiles lose the Smart trait.
- Reloading a rack takes the Reload Turret action.

### Detecting and countering

- **Detecting a launch** (p173): sensor operators on the target and other ships make an immediate Routine (6+) Electronics (sensors) check, Average (8+) if the firing ship itself is undetected, +1 per full 10 missiles in the salvo (max +6). Missed salvos can be picked up at the start of each later round on an Average (8+) check. Countermeasures need the crew to know the missiles are coming.
- **Electronic warfare** (Actions Step, p173): a Difficult (10+) Electronics (sensors) check against one salvo heading for this ship or another within Close; Effect = missiles destroyed. Repeatable over the rounds, cumulative, but once per salvo per round however many operators there are. (High Guard p34: big ships have one sensor operator on duty per 7,500 tons.)
- **Flee** (p173): opening the range buys rounds for more electronic warfare or a jump; outrunning a missile is not normally possible.
- **Point defence** (reaction, p171): as a salvo is about to make its attack roll, a gunner with a turret laser makes a Gunner (turret) check; Effect = missiles removed. +1 for a turret with two lasers, +2 for three. Once per round per gunner; that weapon cannot attack this round. Torpedoes halve point-defence Effect (rounding down); decoy and multi-warhead missiles and bomb-pumped torpedoes impose DM−2 on it (HG pp36-39). Point-defence batteries (HG p40) remove 2D, 4D or 6D a round automatically, split as wished.
- Fragmentation missiles aimed at a salvo remove missiles one for one; anti-torpedo missiles remove 1D + Effect torpedoes (HG pp36-37). Repulsor bays remove 1D × Effect (HG p34).

### Impact

- An arriving salvo attacks in the Attack Step. It uses no Gunner skill and no range DM; it gets DM+1 per missile left in the salvo, the Smart DM (using the higher of the missile's TL and the firing ship's), Launch Solution software, and suffers the target's evasive action and other defensive DMs normally. Missiles launched at Distant take DM−2.
- **Damage**: roll one missile's damage, subtract armour, then multiply by the attack's Effect, the multiplier being capped at the number of missiles left. The Effect is not added as for other weapons. Damage multiples do not apply to missiles and torpedoes (HG p29).
- **Torpedoes** are missiles in every way but bigger: 6D standard, three a barbette, DM−2 against ships under 2,000 tons, and they ignore the halving rule (HG pp31, 39).
- Missile types a game might use (HG p36): standard (TL7, Thrust 10, 4D), fragmentation (TL8, 3D; hits a target and up to three others within Adjacent), long range (TL8, 3D), nuclear (TL6, 1DD, Radiation), decoy (TL9, 2D), advanced (TL14, Thrust 15, 5D), ion (TL12), jumpbreaker (TL13), shockwave (TL7, denies sand). Twelve missiles take a ton.

## 6. Escaping, surrender, boarding and prizes

### What pirates want and how they work

- **Core p156**: pirates ambush ships heading for outlying moons and colonies, lurk at the 100-diameter limit for ships about to jump, or use agents in the starport to choose targets. They usually fly armed free traders or scout/couriers.
- **High Guard p128**: pirates are criminals after cargo (and perhaps the ship), often in ramshackle, badly maintained ships; corsairs are commerce raiders with a letter of marque and their patron's better ships. Both want the freight. Other enemies who board want something or someone aboard; otherwise they would just destroy the ship.
- **Drinaxian Companion pp65-71**: a pirate who wants a long career keeps the damage down: taking only cargo, harming no one and leaving the ship serviceable keeps the response small. Commerce raiders are expected to declare themselves (uniform, transponder) before opening fire; pretending to be a merchant until the moment of attack is an accepted ruse, but opening fire without revealing one's true nature marks a pirate. Amateur pirates, desperate crews turning to it once, are the commonest and the easiest caught. A raider's full crew is sized for damage control and putting a prize crew aboard a captured ship (p63).

### Surrender

Neither the Core Rulebook nor High Guard has a surrender or morale rule for single ships; surrender is left to the referee. High Guard notes that ion weapons are used to force a surrender (p30). The Drinaxian Companion's one rule: talking a merchant into surrendering takes Persuade, at DM+4 with the raider at Short range and DM+2 at Medium (p93); it refers to a crew Morale value in the Pirates of Drinax campaign book, which is not on disk. High Guard's fleet rules have a morale check for fleets (section 8).

### Boarding: the Core Rulebook's quick resolution (Core p175)

- Needs the ships at Adjacent range (after a docking manoeuvre, or by free boarding); marines launch it in the Actions Step. It takes 2D rounds before it is resolved.
- Both sides roll 2D plus DMs; the defender's total is taken from the attacker's. DMs: superior armour +1, superior weapons +1, superior skills and tactics +2, superior numbers +1 (vastly superior +3), defender with no marines on duty −2.
- The difference decides it:
  - −7 or less. The attackers are routed. If their ship is docked, the defenders may board it in turn at DM+4.
  - −4 to −6. The attackers are beaten back to their ship or into space, or killed or captured if they can't get there.
  - −1 to −3. Fighting goes on. Resolve again in 1D rounds with the defender at DM+2; the boarded ship loses 2D Hull.
  - 0. Resolve again in 1D rounds.
  - 1 to 3. As −1 to −3, but the attacker gets the DM+2. The boarded ship still loses 2D Hull.
  - 4 to 6. The boarders are in. The ship takes 1D damage ignoring armour and is theirs after a further 2D rounds of pacifying.
  - 7 or more. The ship is taken at once.
- Sandcasters can be turned on free boarders (8D each, Ground scale). Defenders can also use the ship's security systems (Core pp161-162): alarms, zero gravity, raising gravity to 3G, tranquilliser gas (END checks at a cumulative DM−1 a round, unconscious 2D minutes), venting a compartment to space, locked doors (mechanical Average (8+) Mechanic; electronic Difficult (10+) Electronics (computers); biometric and intelligent Very Difficult (12+)), and computer security (taking key systems from inside is Formidable (14+)).

### Boarding: High Guard's detailed procedure (HG pp125-134)

- **Requirements**: the target must be inert or unable to evade: not manoeuvring by choice or because it is disabled. A forced boarding under thrust needs the attacker to have more Thrust and a way in.
- **Phases**: Approach (space combat until one ship is subdued), Contact (mated airlocks, a breaching tube, or free boarding in suits), Entry, Conflict, Secure.
- **Tumbling** (p129): a pilot can set the ship tumbling to stop docking: Routine (6+) Pilot, D3 rounds; docking then suffers a DM of D3 + the check's Effect and normal docking is impossible. Cancelling it is an Average (8+) Pilot check at DM − severity; automatic systems reduce it by 1 a round; a forced linkage apparatus or a gentle ram (Difficult (10+) Pilot; failure damages both ships) also stops it.
- **Contact**: linking airlocks is an Average (8+) Pilot check; a forced linkage apparatus gives DM+2.
- **Entry** (pp130-131): forcing an airlock is a Formidable (14+) Mechanic check (2D rounds, STR) plus 1D rounds to open it; a hatch or cargo door Very Difficult (12+); cutting tools remove their cut rate (1, 3, 6 or 8 by type) plus Effect in resilience each round on an Average (8+) Mechanic check, against resilience from 4 (an unarmoured hatch, holed) to hundreds (an armoured hull). On a civilian ship, 2D 9+ means the breached section was still pressurised and decompresses.
- **Conflict** (pp131-133): carbines DM−1 in corridors, longer guns −2, heavy weapons −4; combat armour DM−1 and battle dress −2 to physical actions; shots in a corridor hit the first in line on 2D 9 or less; missed shots ricochet or damage systems by a 2D table. Taking the bridge gives control of the ship, though a crew member can win back local control of a section with a Formidable (14+) Electronics (computers) check (1D minutes). A ruptured fuel line explodes for 8D, Blast 10 (3DD if the compartment had air).
- **Secure** (p134): the boarders round up the crew, clear traps and hold the bridge, engineering and the turrets; a failed boarding leaves the attacker to decide whether to leave the crippled ship, destroy it or negotiate.
- **Routine inspections** (pp125-128): naval or police boarding parties of 4-12 for ships of 100-1,000 tons. On reaching a system's main world, roll Average (8+) for an inspection: population 5 or less −2; Law 0-2 −2, 3-5 −1, 10+ +2; government 7 or 10+ +1; naval base +1; Amber Zone +2, Red Zone +4; war or unrest +1. Evading one invites a forced boarding.

### Taking a prize

- There are no prize-court or prize-money rules in the books. A ship reduced to 0 Hull is a wreck, salvageable under the Core Rulebook's salvage rules (pp155-156); a ship taken by boarding is simply under the boarders' control.
- What a pirate gains is the cargo: the Drinaxian Companion's transfer rules (pp78-79): throwing a container from one ship to another is a Difficult (10+) Pilot or Vacc Suit check (Mechanic with a crane), Formidable (14+) beyond 100 metres; a cargo net catches it automatically; an improvised catch is a Very Difficult (12+) Mechanic check per container, failure costing D3 hull (1D with no catch at all). Landing both ships on a moon to transfer is slow but safe.
- **Consequences** (Drinax pp69-77): each raid risks a response: 2D + DMs for the port (X −4, E −2, D 0, C +2, B +4, A +6) and for how violent it was (−4 for a polite cargo-only raid up to +8 for an atrocity), + the current Piracy Response Indicator; on 12+, a further 2D + PRI gives the response, from statements and bounties (Cr2D×2,000 or ×5,000) through a corvette sent for 2D months to 2D×100, ×200 or ×500 tons of warships hunting for 4D months. PRI falls by 1 every 2D weeks. Ports circulate watch lists: Advisories (DM ±1 to ±4, 1D months) for suspicious ships and pirate-friendly designs, Warnings (DM ±6, arrest on arrival, usually lapsing after D3+3 months), and Alerts. A captured pirate in the Imperium faces death; an Average (8+) "airlock pitch" (Persuade, Deception or Diplomat, with DMs for reputation) decides between spacing on the spot, a trial and a deal.

## 7. Small craft and fighters

- **Firmpoints** (HG p26): craft under 100 tons have firmpoints instead of hardpoints: one under 35 tons, two at 35-69, three at 70-99, one weapon each, fixed and usually forward. On a firmpoint, weapons of Medium range or less work only to Adjacent, Long or more only to Close; missiles and torpedoes are unaffected; Power is cut by a quarter; a barbette takes three firmpoints. One firmpoint can be a single turret.
- **Fixed mounts** must be pointed at the target, so facing matters (Core p165); the pilot fires them (Core p166). A pilot who is also the gunner acts in both the Manoeuvre and Attack steps but must choose between evasive action and point defence as reactions (HG p95).
- **Dogfights** (above) suit small craft: the tonnage penalties fall on bigger ships.
- **Fighter squadrons** (HG pp102-104): a fighter is an armed small craft of up to 50 tons with Thrust 5+. Up to about 12 fighters within Close of each other act as one ship: hull is pooled, and each time the squadron loses its total divided by the number of fighters, one fighter is destroyed; any critical hit simply destroys a fighter. The squadron has the worst TL, armour, Thrust, software and skill among them and the best sensors. Every fighter takes the same pilot action. Weapons of one type make one attack roll at DM+1 per fighter after the first, damage rolled once and multiplied by the Effect, as for a salvo. Dogfights use the average fighter tonnage.
- **Firing into a dogfight** from outside: DM−4 (HG p104); optional alternative in section 8.
- Fighters with lasers can provide point defence for ships within Adjacent or Close, or intercept a salvo in flight if faster than it and placed in its path (HG p104).
- **Recovery** (HG p104): Routine (6+) Pilot (1D minutes, DEX) from within Short of a carrier with a recovery deck, DM−1 per point of Thrust either craft used that round and −1 per other fighter landing (unless the same squadron); failure does 1D × the Thrust they used to both, ignoring armour.
- The Core Rulebook's small craft and drones: drones are flown with Electronics (remote ops) out to Medium range (p158).

## 8. Optional and expanded rules

These are either labelled optional in the books, left to the referee, or High Guard expansions a merchant game could leave out at first.

- **[Referee's option, Core p175] Boarding at Ground scale**: on any "fighting continues" result the referee may play the boarding out as personal combat.
- **[High Guard p104] Free fire into a dogfight**: instead of DM−4, roll 1D: odd and the defender picks which craft in the dogfight is hit, friends included.
- **[High Guard p77] Stealth**: a stealthy ship detected once must be reacquired (Average (8+) Electronics (sensors)) whenever the range opens by a band; DMs +1 per TL ahead, +2 if it fires, +1 per Severity of damage it has taken, +2 if it uses active sensors, +1 per Thrust, +6 for transponder or comms. Stealthy captains "go dark" after opening the range.
- **[High Guard pp77-78] Sensor hand-offs**: ships share a detection over comms, one bandwidth point at each end per recipient; lost beyond Distant or if electronic warfare cuts that ship's comms.
- **[High Guard p27] Critical hits on large ships**: over 2,000 tons ignore crits from turrets and barbettes; over 10,000 tons from everything but medium and large bays and spinals; over 100,000 tons from everything but large bays and spinals; sustained-damage crits still apply. Cargo, weapons and crew hits on large ships destroy percentages by Severity; a frozen watch in low berths can replace lost crew.
- **[High Guard p31] Radiation shortcut** for crews of large ships (DM−1 per 10% of Hull lost to radiation weapons).
- **[High Guard pp30, 36-37, 39] Ion weapons**, jumpbreaker, antiradiation torpedoes (they only attack a ship that used electronic warfare this round or last, at DM+6), multi-warhead and other special missiles.
- **[High Guard pp40-42] Screens and black globes**: meson screens and nuclear dampers; black globe generators (TL15+, never for sale) absorb all energy into capacitors (50 damage a ton; overflowing them destroys the ship), with a flicker rate that trades protection for Thrust, sensor and attack DMs.
- **[High Guard pp82-83, exotic technology] Deflector screens and energy shields**, for settings that have them: deflectors take 1D × Effect off any weapon's damage; energy shields are a 10-, 20- or 50-point buffer regenerating 1, 2 or 5 a round.
- **[High Guard pp105-124] Fleet battles**: an abstract system for a dozen ships or more: Initiative 2D + crew skill + fleet Thrust + offensive DM; fleets move as units within Short; only spinals roll to hit; a crew earns repair points (twice crew skill plus Auto-Repair) each round; breaking off costs DM−1 defence; a morale check each round (+1 if half the enemy or their flagship is gone, −1 per 25% of own ships lost, −1 if own flagship lost). Optional vector movement (p116) tracks accumulated velocity when the battle is tied to a place.
- **[High Guard p127] Routine inspection roll** (section 6).
- **[Drinaxian Companion pp69-77] Piracy response, watch lists and the airlock pitch** (section 6): campaign rules for a pirate game.

## 9. Gaps a game must settle

- No surrender or morale rule for a single ship's crew (the Drinax Morale value lives in a book not on disk).
- No rule for how long a fight lasts before an attacker gives up, or for what an NPC captain does: the referee decides when pirates break off, accept surrender or press on.
- The sensor lock's difficulty is unstated (Average (8+) by default).
- Which Pilot speciality counts for Initiative and evasive action is not said; spacecraft for ships of 100 tons and up, small craft below (HG pp94-95), is the natural reading.
- How spare-part needs and Severity combine in a proper repair is worded loosely (Core p159).
- No prize rules: what a captured ship is worth, who owns it, and what the law does about it.
- Missiles at Long and beyond take whole rounds: a six-minute round means a missile fight at Distant lasts an hour of game time.

## What TravellerOne has already

- **Contacts** (`src/shared/traffic.ts`): `contactsIn` places the system's ships (name, kind, tons, Thrust in use, transponder on or off, what it is doing, where), seeded by the six-hour watch; `KINDS` gives each kind's tonnage, typical Thrust and how often it runs dark; `contactPosition` and `kmBetween` give positions and distances.
- **Range bands and sensors** (`src/shared/traffic.ts`): `rangeBand` maps km to the Core Rulebook's seven bands; `detailAt` says what a civilian suite makes out at each; `identified` is the Average (8+) Electronics (sensors) check with DMs for Thrust in use, a running power plant, the Damaged sensors quirk and crew morale (a transponder identifies outright); `sensorOperator` picks who reads the sensors.
- **Encounters** (`src/shared/encounters.ts`): the Space Encounters table rolled hour by hour (1 in 6 a day) with the kind of space's DM. Pirates (11, 21, 61) start a fight (`src/shared/combat/game.ts`); hostile vessels (24, 51) become a ship without a transponder that shadows the ship and breaks off, logged; police can hail, scan and board (with `policeBoard` in `src/shared/trade/contraband.ts`); distress calls and salvage wait on the captain as a pending event. An encounter stops a fast-forward.
- **Weapons station** (`src/terminal/main.ts` `gunnery()`): the range plot, or the traffic list in its place; a picked contact shows its range band and km, bearing, transponder, tonnage, mission, drive and what the sensors see, and whether it is within the turrets' working range; "Weapons safe" stands in for combat. The picked contact is kept in `gunTarget`; `atStation("gunnery")` shows who sits at the console.
- **Range plot** (`src/terminal/rangeplot.ts`): `mountRangePlot` draws the ship at the centre and contacts out to 300,000 km on a log scale, with rings at the band edges (Close to Distant), click to select.
- **The ship** (`src/shared/ship.ts`): `SHIP` is built from a Traveller-Ship-Design design through its own `sheet()`: tons, Thrust (current and designed), jump, hull points, Power, TL, whether it is armed or military, and the crew roles. Weapons, armour, sensors and software are not yet copied into `Ship`, but the parsed design has them: `design.weapons` (turret, barbette, bay, spinal and point-defence lines, each turret with its mount and weapons), `design.armour` (type and Protection), `design.sensors` (grade), `design.software` and `design.computer`; the sheet gives `armourProtection`, `hardpoints`, `powerRequirements` and software bandwidth. Ship-Design's `rules/weapons.ts` has the High Guard weapon tables (range, Power, damage, traits, ammunition) and `DAMAGE_MULTIPLES`; `rules/sensors.ts` the sensor grades. The default Far Trader has a double turret with a pulse laser and a sandcaster, crystaliron armour 2 and civilian sensors.
- **Hull, faults and repairs** (`src/shared/game.ts`, `src/shared/upkeep.ts`): `ShipState.condition` is the fraction of hull left (`hullLost` turns it into points); `repairHull` is the book's Routine (6+) Mechanic, an hour a point and spares by Effect (2022 update); faults (`mdrive` Thrust −1 and Pilot DM−1, `jdrive` disabled, `weapon` DM−1, `power` −25%) already match some Severity 1-2 critical hit effects in kind (the book's power plant hit is −10%, not −25%), with `thrustNow` and `jumpDriveWorks`; `repair` takes spares by Effect from the Core p159 table; `spares` and `SPARES_PRICE` (Cr100,000 a ton); `quirks` from the shipyard (Damaged sensors, awkward repairs).
- **Crew and consoles** (`src/shared/crew.ts`, `src/shared/looks.ts`): crew members with skills, specialities and characteristic DMs; `skillOf` (−3 untrained); `bestFor` uses whoever sits at a station's console, else the best of its posts; `seatsFor` seats people by hand first, then fills `FILL_ORDER` from `STATION_POSTS` (Weapons, id `gunnery`: gunners and marines; piloting, engineering, and the sensor operator among the Broker console's posts) using `rollFor` (Weapons rolls Gunner (turret) + DEX, Piloting Pilot (spacecraft) + DEX, Engineering Engineer (j-drive) + EDU); spare consoles; `moraleDM` (`src/shared/payroll.ts`) for unpaid crews.
- **Time and checks** (`src/shared/game.ts`, `src/shared/rules.ts`): `Task`, `addTask` and `tasksLeft` on the busy clock, which runs in real time or fast-forwards (`stopFastForward` when something happens); trips with their own hours; `later`; jumps (`startJump`, 148 + 6D hours) and the jump plot; `clearOf` in `src/shared/travel.ts` for the 100-diameter limit; `check` and `describeCheck` for 2D checks with labelled DMs and Effect; `spanD` for 1D-style durations; seeded random numbers throughout.
