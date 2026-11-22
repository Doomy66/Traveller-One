# TravellerOne

A single-player Mongoose Traveller 2e game, set in the Spinward Marches. You run
a ship from its bridge: the bridge in 3D on the main monitor, and a terminal for
each station (Astrogation, Piloting, Broker, Weapons, Engineering, Admin) on
the second. Electron, Babylon.js, Vite and TypeScript.

How it plays, the rules it follows and the house rules it adds are in
[docs/design.md](docs/design.md).

## Running it

It needs these beside it:

- PlanetHex checked out at `../PlanetHex` (D:\GitHub\PlanetHex),
  Traveller-Ship-Design at `../Traveller-Ship-Design` and Traveller-Char-Gen at
  `../Traveller-Char-Gen`. Their source is used directly: PlanetHex for the
  universe and its worlds, Ship-Design for the ships, Char-Gen for the crew.
- A PlanetHex `.sector` or `.subsector` file to play in. By default
  `%USERPROFILE%\OneDrive\Games\Traveller\PlanetHex.Saves\Spinward Marches.sector`;
  set `TRAVELLER_UNIVERSE` to use another. The file is read from disk and never copied
  into this repository. Without one, the first run asks which published sector to play in
  (the Spinward Marches to begin with), fetches it from travellermap.com (as PlanetHex's
  importer does) and keeps it on the player's machine.

```bash
npm install
npm run dev
```

`npm run dev` starts Vite and opens Electron: the bridge on the primary
monitor, the terminal on the second. With one monitor the terminal opens over
the bridge instead. `TravellerOne.cmd` does the same (the desktop shortcut runs
it). `npm run web` serves the game to a browser at http://localhost:5180
(one-monitor mode, with a save of its own).

The save lives in `%APPDATA%\TravellerOne`; Settings can save and load it as a
`.travellerone` file.

## Controls

| Input | Does |
| --- | --- |
| Drag with the left mouse button | Look around from the captain's chair |
| Mouse wheel | Zoom in and out |
| Click a console | Open its terminal; the view turns to that console |
| 1 to 6, 0 | Astrogation, Piloting, Broker, Weapons, Engineering, Admin; Settings |
| P | Pause and resume the game |
| Esc | Close the terminal (one-monitor mode) |
| Q | Cycle quality: high, medium, low |
| C | Show or hide the crew |
| H | Hide the frame-rate readout |
| F11 / F12 | Full screen / developer tools |

## What is where

| Path | Holds |
| --- | --- |
| `electron/` | The two windows, one per monitor, the message channel between them, and where the universe file is read from |
| `src/bridge/` | The 3D bridge: the four bridges (`layouts/`), consoles and screens, the crew in their chairs, and everything outside the glass (worlds, the highport, traffic, belts, skimming, jump space) |
| `src/terminal/` | The station terminals: the star map, the system map, trade, the ship's office and settings |
| `src/shared/` | The game itself, shared by both windows: the state and clock, travel and jumps, the crew and payroll, the mortgage, upkeep, encounters and traffic |
| `src/shared/trade/` | Trade, freight, passengers and the black market, with the book's tables |
| `src/shared/designs/` | The game's own ship designs (`.ship` files from Traveller-Ship-Design) |
| `public/assets/` | The kit, crew figures and HDRI (see below) |
| `docs/` | The design document and research notes |

## Assets and credits

- Modular Sci-Fi MegaKit (free Standard edition) by Quaternius, CC0.
  `public/assets/megakit/LICENSE.txt`.
- Universal Base Characters and Universal Animation Library (Standard) by
  Quaternius, CC0, for the crew.
- Aslan and Vargr heads, cut from Sketchfab animal models: "Lion" by kenchoo
  (after daniel.jibi), CC BY 4.0; "Lioness" by WildMesh_3D, CC BY-NC 4.0; "Grey
  Wolf Rebuilt" by kenchoo (after Xfdfgd), CC BY 4.0.
  `public/assets/crew/LICENSE-heads.txt`.
- Ultimate Spaceships Pack by Quaternius, CC0, for other ships in space and
  parked at starports (`public/assets/ships/LICENSE.txt`), their textures
  simplified by `scripts/ships/convert.mjs`.
- Hangar Interior HDRI from Poly Haven, CC0.
- The icon's planet glyph is from Tabler Icons by Paweł Kuna, MIT
  (`public/LICENSE-tabler-icons.txt`), on the same tile as the sister apps'
  icons. `public/icon.svg` is the source; `electron/icon.ico` is made from it.
- Everything else (canopies, stars, worlds, consoles, chairs, screens, the
  highport) is drawn by code.

TravellerOne is made under Mongoose Publishing's Fair Use Policy. Published
setting data (sector files) is never committed here.

## Test hooks

`TRAVELLER_USERDATA=<folder>` runs on a save of its own, leaving the player's
alone. `TRAVELLER_CAPTURE=<folder>` saves screenshots of both windows and the
frame-rate readout after `TRAVELLER_CAPTURE_DELAY` seconds (default 12), then
quits. `TRAVELLER_EVAL` runs JavaScript in the bridge first; `window.__look(yaw,
pitch)` points the view and `window.__setGame(state)` changes the game state as
if a terminal had. The game state is kept in localStorage under
`traveller1.game`; removing it starts a new game at Regina.
