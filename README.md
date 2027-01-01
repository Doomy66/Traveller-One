# TravellerOne

A merchant captain's life in Mongoose *Traveller*, from the bridge of your own
ship. One player, one ship, a crew rolled up by the Core Rulebook, and the
mortgage due every four weeks.

**[TravellerOne's page](https://doomy66.github.io/Traveller-One/)** ·
**[Download the latest release](https://github.com/Doomy66/Traveller-One/releases/latest)**,
version 2.3.0, for Windows: an installer, or a single `.exe` that runs without installing. It keeps nothing on a server.
It fetches a published sector from [travellermap.com](https://travellermap.com),
once, when you choose one, and at start-up asks GitHub whether there is a newer
release, saying so on the HUD with its release notes and download (Settings
turns the asking off).

![The bridge, landed beside a settlement](docs/images/bridge.jpg)

## Claude

I have 50 years of hand coding, I even reproduced the Spinward Marches on my
ZX-Spectrum, so I have earned the right and have the skills to use AI. At time
of writing, this is 100% Claude generated to my exacting requirements.

## What you do

You command a small merchant ship. Carry cargo, freight, mail and passengers
between the stars, take jobs from patrons, chase rumours, and decide how honest
to be about it. The ship came with a mortgage, and every four weeks the
salaries, the maintenance and the bank all want paying.

The bridge is in 3D: the crew in their chairs and, outside the glass, the stars,
the highport, Jump Space, or the ground where she set down. Each station has its
own screen, on a second monitor or over the bridge.

| Station | What happens there |
| --- | --- |
| **Astrogation** | The star map: plot a course, a jump at a time, with the fuel for each. |
| **Piloting** | The system map: fly to a world, a moon, the highport, a gas giant to skim, a naval or scout base; dock, land, or set down in the wilds. |
| **Comms** | The market and the black market, freight, mail and passengers, the shipyard; Contacts, for asking round, patrons and their missions, and rumours. |
| **Sensors** | Traffic in the system, ship-to-ship fights, the observation port, and the Planet tab: scan a world for its settlements and hidden corsair bases, mark a landing site and search for safe ground. At an asteroid belt, the Belt tab beside it: prospect for a field, scan it for sites, and mine them. |
| **Engineering** | The ship's condition, faults and repairs, the power plant, refits and software. |
| **Admin** | The accounts, the crew and hiring, the law (the ship's record with each power, letters of marque, corsair bases), the ship's log, and the help. |

![Comms: the market, with what each good should fetch nearby](docs/images/broker.jpg)

![Sensors: a world's map after a detailed scan, its settlements listed to land near](docs/images/planet.jpg)

### What's in it

- **Trade** by the book's tables: speculative cargo, freight, mail, high,
  middle, basic and low passage, brokers, and a black market with fixers,
  informers and contraband.
- **Patrons and rumours**: jobs to carry goods, people and data, surveys,
  courier runs for Naval Intelligence, and rumours of markets and hidden
  corsair bases. With a course plotted, half the jobs go to a stop on it.
- **Missions** from the Core Rulebook's Random Mission table: search and rescue
  (a lost ship to find, her crew to save, maybe a rival searching too), target
  ships to take, board or destroy, ships to escort, and anti-piracy. Each goal
  pays its own line; official patrons offer pardons and safe conduct, and the
  pleased ones call again.
- **The law**: each world's Law Level, police checks on approach, customs,
  searches, hidden compartments and bribed officials. Turn pirate and each power
  keeps its own record on the ship: watch lists, bounties, hunters, extradition
  and the courts. A letter of marque lets you raid a rival power's shipping
  and take prizes, and a corsair base's forger can make the record go away, for
  a price.
- **Encounters** on the way: traffic, distress calls, derelicts to salvage,
  pirates and corsairs. What you loot is stolen goods, to sell at a corsair base,
  clean on a black market or hand in.
- **Prospecting and mining** at asteroid belts: prospect for a field, scan
  it for sites and mine them with drones or the laser drills, a gunner on
  each, each step's Effect carried on as a task chain DM; the better the
  day, the richer the ore.
- **Ship-to-ship combat** from High Guard: ranges, thrust, initiative, turrets
  and bays, missiles, sandcasters, screens, critical hits, boarding parties who
  can be hurt or killed, and taking a beaten ship as a prize.
- **Fights on foot**, by the Core Rulebook, on real floor plans: board a ship or
  hold your own, raid a corsair base, and take jobs to raid, rescue, steal,
  sabotage, kill or defend at homes, offices, laboratories, prisons and ports.
  Sneak in and take the guards down quietly, or go in shooting, seen from above
  or in 3D. Neither side sees what it couldn't, unless the ship's sensors show it.
- **Ruins** to find with a scan or a rumour, each laid out differently, with
  animals, robots or looters in some and artefacts to sell.
- **A crew** of Travellers rolled by the
  [Traveller Generator](https://github.com/Doomy66/Traveller-Char-Gen): their
  skills make the checks, they draw salaries, hold ship shares, carry arms and
  armour of their own or from the ship's locker, get hurt, heal, and can die. Hire new hands at any starport.
- **The ship** from the
  [Traveller Ship Designer](https://github.com/Doomy66/Traveller-Ship-Design):
  her fuel, cargo, staterooms, weapons and software; wear, faults, repairs,
  maintenance, the annual overhaul and refits.
- **Worlds** drawn by [PlanetHex](https://github.com/Doomy66/PlanetHex): every
  world, moon and gas giant of a system, with a map of each world's surface,
  its settlements, and the ground you land on.
- **Every check shows its dice**, its DMs and what came of it, on the bridge and
  in the ship's log. A setting lets you roll them yourself, or type in what your
  own dice show.

## The rules

TravellerOne plays by the Mongoose *Traveller* 2022 Core Rulebook first, with the
Traveller Companion and High Guard where the core book stops. About 90% of its
rules are the books' as written, each with the page it came from; the rest are
house rules that fill the gaps the books leave (how long things take, what a
patron pays, docking at a naval base), and each says so where it is made.

How it plays, what it follows and what it adds are in
[docs/design.md](docs/design.md).

You need your own copy of the Core Rulebook to know the rules it plays by. None
of the books' text is here.

## Where you play

On a first run, choose a published sector. The Spinward Marches is picked to
begin with, but any will do. The eight sectors round it join the map too, and
more as the ship reaches them (untick *Whole galaxy* to keep to the one). Each
is fetched from travellermap.com once and kept on your computer. Or play in a
sector or subsector of your own, made in
[PlanetHex](https://doomy66.github.io/PlanetHex/), with any notes you put on its
worlds.

## Running it

**Windows.** The [latest release](https://github.com/Doomy66/Traveller-One/releases/latest)
has two downloads. Take either:

| Download | What it is |
| --- | --- |
| `TravellerOne-Setup-<version>.exe` | An installer: pick where it goes, with Start menu and desktop shortcuts and an uninstaller. It starts quickly once installed. |
| `TravellerOne-Portable-<version>.exe` | One file that runs from anywhere, nothing installed. It unpacks itself each time it starts, so it is slower to open. |

Both are the same game and share the same save. Neither is signed, so Windows
may warn that it doesn't recognise the publisher: choose *More info*, then
*Run anyway*.

It wants a graphics card that runs WebGL 2 well. Graphics start at Medium; press
**Q** on the bridge to change them, or set them in Settings. With two monitors
the bridge fills the main one and the terminal the second; with one, the
terminal opens over the bridge.

The game saves itself as you play, in `%APPDATA%\TravellerOne`. Settings can
save and load a game as a `.travellerone` file, and start a new one.

### From the source

It needs its sister repositories checked out beside it, and Node.js 22 or later:

```
git clone https://github.com/Doomy66/Traveller-One
git clone https://github.com/Doomy66/PlanetHex
git clone https://github.com/Doomy66/Traveller-Ship-Design
git clone https://github.com/Doomy66/Traveller-Char-Gen
cd Traveller-One
npm install
npm run dev
```

PlanetHex gives the universe and its worlds, the Ship Designer the ships and the
Generator the crew; their source is used directly. `npm run dev` starts Vite and
opens Electron; `npm run web` serves the game to a browser at
http://localhost:5180 (one window, with a save of its own); `npm run dist`
builds both Windows downloads, the installer and the portable `.exe`, into
`release/`.

## Controls

| Input | Does |
| --- | --- |
| Drag with the left mouse button | Look round from the captain's chair |
| Mouse wheel | Zoom in and out |
| Click a console | Open its station; the view turns to that console |
| 1 to 6 | Astrogation, Piloting, Comms, Sensors, Engineering, Admin |
| 0 | Settings (in the terminal) |
| F | Fast-forward whatever is under way; again to go back to real time |
| P | Pause and resume the game |
| Esc | Close the terminal, when it opens over the bridge |
| Q | Graphics quality: high, medium, low |
| C | The crew: figures, plain figures, or none |
| J | Show the Jump Space styles in turn |
| H | Show or hide the frame rate |
| F11 | Full screen |

On the Piloting map, **S** centres on the ship and **A** shows the whole system;
right-drag or Shift-drag turns and tilts it.

## What is where

| Path | Holds |
| --- | --- |
| `electron/` | The two windows, one per monitor, the channel between them, and where the universe file is read from |
| `src/bridge/` | The 3D bridge: the bridges (`layouts/`), consoles and screens, the crew in their chairs, and everything outside the glass (worlds, the highport, traffic, belts, skimming, jump space, the ground when landed) |
| `src/terminal/` | The stations' screens: the star map, the system map, trade, Sensors and the Planet tab, the ship's office, Settings with its About tab, and the help |
| `src/shared/` | The game itself, shared by both windows: the state and clock, travel and jumps, the crew and payroll, the mortgage, upkeep, encounters and traffic, the law, patrons and missions, bases, landing and scans |
| `src/shared/trade/` | Trade, freight, passengers, the black market and contraband |
| `src/shared/combat/` | Ship-to-ship combat: the engine, the foes, ordnance |
| `src/shared/designs/` | The game's own ship designs (`.ship` files from the Ship Designer) |
| `public/assets/` | The kit, crew figures, ships and HDRI (below) |
| `docs/` | The design document and research notes |

## Assets and credits

- Modular Sci-Fi MegaKit (free Standard edition) by Quaternius, CC0
  (`public/assets/megakit/LICENSE.txt`).
- Universal Base Characters and Universal Animation Library (Standard) by
  Quaternius, CC0, for the crew.
- Ultimate Spaceships Pack by Quaternius, CC0, for the few catalogue designs
  with no model of their own (`public/assets/ships/LICENSE.txt`). The Traveller
  classes in space and at the starports are our own, built in Blender
  (`scripts/ships/blender`).
- Aslan and Vargr heads (`public/assets/crew/LICENSE-heads.txt`): "Lion" by
  kenchoo (after daniel.jibi), CC BY 4.0; "LIONESS" by WildMesh_3D, CC BY-NC 4.0;
  "Wolf King" by mdikramul115, CGTrader Royalty Free licence.
- Hangar Interior HDRI from Poly Haven, CC0.
- The icon's planet glyph is from Tabler Icons by Paweł Kuna, MIT
  (`public/LICENSE-tabler-icons.txt`).
- [Babylon.js](https://www.babylonjs.com/) for the 3D, Electron and Vite.
- Everything else (canopies, stars, worlds, consoles, chairs, screens, the
  highport, the ground) is drawn by code.

## Also for Traveller

- [MainLine](https://doomy66.github.io/MainLine/): a turn-based war of fleets across a sector.
- [PlanetHex](https://doomy66.github.io/PlanetHex/): worlds, systems and sectors, generated and mapped.
- [Traveller Generator](https://doomy66.github.io/Traveller-Char-Gen/): Travellers, NPCs and crews by the Core Rulebook.
- [Traveller Ship Designer](https://doomy66.github.io/Traveller-Ship-Design/): ships to High Guard.

## What it is not

An unofficial fan game. *Traveller* is a registered trade mark of Far Future
Enterprises, and Mongoose *Traveller* is published by Mongoose Publishing; the
rules are their copyright, this repository contains none of their text, and
published setting data (sector files) is never committed here. TravellerOne is
made under Mongoose Publishing's Fair Use Policy.

The code is under the [PolyForm Noncommercial License](LICENSE.md): use it and
change it freely for anything that is not commercial, and do not sell it.

## Test hooks

`TRAVELLER_USERDATA=<folder>` runs on a save of its own, leaving the player's
alone. `TRAVELLER_CAPTURE=<folder>` saves screenshots of both windows and the
frame-rate readout after `TRAVELLER_CAPTURE_DELAY` seconds (default 12), then
quits. `TRAVELLER_EVAL` runs JavaScript in the bridge first; `window.__look(yaw,
pitch)` points the view and `window.__setGame(state)` changes the game state as
if a terminal had. `npm run save` copies the game's save to
`%TEMP%\travellerone-save` to read.
