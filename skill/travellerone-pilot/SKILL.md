---
name: travellerone-pilot
description: Play or pilot the TravellerOne game (a Mongoose Traveller 2e starship game for Windows) for the user. Use when the user asks Claude to play TravellerOne, run a trading, mining or adventuring career in it, playtest it, or take the helm of their ship. Starts the installed game with --pilot and drives it by reading its screens and clicking its buttons.
---

# Piloting TravellerOne

TravellerOne is a single-player Mongoose Traveller 2e game: a 3D bridge window and a terminal with six stations.
This skill drives the released game through `pilot.mjs`, which reads what the game shows and clicks what a player
could click. Play by the same rule as the playtests: **decide only from what the game shows**. Don't read the save
(localStorage or files), and don't guess at hidden values.

## Install

Copy this folder (`travellerone-pilot`, holding this file and `pilot.mjs`) into `~/.claude/skills/`
(`%USERPROFILE%\.claude\skills\travellerone-pilot` on Windows). The game ships it in its install folder under
`resources\skill\travellerone-pilot`. Installed per user, that is
`%LOCALAPPDATA%\Programs\TravellerOne\resources\skill\travellerone-pilot`. It needs Node.js 22 or later, and no
packages.

## Starting

```
node pilot.mjs launch            # finds TravellerOne.exe, starts it with --pilot, waits for it
node pilot.mjs launch --exe "D:\Games\TravellerOne\TravellerOne.exe"
```

`--pilot` opens a debugging port on 127.0.0.1 only (9333; `--pilot=<port>` and `--port <port>` for another). A copy
already running without it must be closed first: the game allows one copy at a time. While it runs with `--pilot`,
any program on this computer can drive it, so close it when you're done (`node pilot.mjs quit`).

The game's windows cover the user's screen while it runs. With two monitors the terminal is its own window; with
one it pops up over the bridge. The script finds it either way.

## Commands

Run them from this folder: `node pilot.mjs <command>`. Each prints what changed.

| Command | What it does |
|---|---|
| `status` | Header (ship, place, date, credits), the clock, money due, the bridge HUD (what is under way), the last action's dice, notices. `NEEDS THE CAPTAIN` when a fight or encounter waits. |
| `station <name>` | Astrogation 1, Piloting 2, Comms 3, Sensors 4, Engineering 5, Admin 6, Settings 0. Opens the terminal if it is closed. |
| `tab <name>` | A tab inside the station: Market, Freight and mail, Passengers, Shipyard, Contacts (Comms); Local, Planet, Belt, Traffic, Last fight (Sensors); Accounts, Crew, Law, Ship's log (Admin); Ship, Refits and software (Engineering). |
| `read [css]` | The panel's text. `read aside` for the side panel only; `--max N` for more. |
| `buttons [regex]` | Visible buttons; disabled ones with the reason the game gives. `--row <regex>` limits to a table row. `--hud` lists the bridge HUD's buttons. |
| `click <regex>` | Clicks the first enabled match (case-insensitive). `--row <regex>` picks the row (a good in the market, a route in freight). `--nth N` for the Nth match. |
| `pick <regex>` | Clicks a row itself: a ship in Sensors > Traffic, a body in Sensors > Planet, a ship at the yard. |
| `controls [regex]` | Inputs, sliders, selects and checkboxes with their values and ranges. |
| `set <target> <value>` | Sets one: `#id`, a label regex or CSS. `on`/`off` for checkboxes and radios, option text for selects. `--row <regex>` with no target sets that row's slider. `--enter` presses Enter after typing. |
| `log [n]` | The ship's log, newest first (Admin > Ship's log). `--grep <regex>`. |
| `wait` | Waits until the clock stops: a trip, jump or task ends, or something needs the captain. Presses the HUD's fast-forward on the way (`--no-ff` not to; `--max` seconds, default 300). |
| `key <k>` | A key in the terminal: `f` fast-forward, `p` pause, `a` whole system on the Piloting map, `s` centre on the ship. `--bridge` for the bridge. |
| `shot [file]` | A picture of the terminal's page. Read it to see the system map. |
| `clickat <x> <y>` | Clicks at a picture's pixel, as a mouse would. |
| `quit` | Closes the game. |

A window confirm (buy a ship, dump cargo, open fire, refit) is **declined** and its text printed. Read it, then run
the same command with `--yes` to accept it.

### Examples

```
node pilot.mjs controls                                  # the new-game card or a panel's settings
node pilot.mjs set ng-design "^Free Trader"              # new game: design, then click "^Start the game"
node pilot.mjs station Comms; node pilot.mjs tab Market
node pilot.mjs set 9 --row "^Luxury Goods"               # the row's tons slider
node pilot.mjs click "^Buy" --row "^Luxury Goods"
node pilot.mjs station Astrogation
node pilot.mjs set find Ruie --enter; node pilot.mjs click "^Plot"
node pilot.mjs station Piloting; node pilot.mjs click "^Travel clear"; node pilot.mjs wait
node pilot.mjs station Astrogation; node pilot.mjs click "^Jump to"; node pilot.mjs wait
node pilot.mjs station Piloting; node pilot.mjs click "^(Dock at .*Highport|Land at .*starport)"; node pilot.mjs wait
```

### Bodies on the system map (the one canvas)

Most actions have buttons. Going into orbit round a gas giant, a moon or a belt is picked on Piloting's map, a canvas,
and there is no list to pick it from. Use the picture route:

1. `station Piloting`, `key a` (whole system), `shot` then read the PNG. Bodies are labelled (Regina-6 and so on).
2. `clickat <x> <y>` on the body (zoom with the slider: `set Zoom <n>`, or `key a` again).
3. `buttons "^(Orbit|Go to|Land|Wild)"` then click "Orbit <body>", "Go to <field>" or "Wild refuelling...".

Screenshots read the GPU back: on a weak laptop GPU the game can freeze for a couple of seconds. Take them only for
the map. Belt sites, once scanned, have "Travel to Site" buttons at Sensors > Belt, and contacts are rows in
Sensors > Traffic (`pick`), so neither needs the map.

## The loop

1. `status`. Then deal with anything marked `NEEDS THE CAPTAIN`, a `Notice` or `Due` first.
2. Do the port's business (below), one click at a time, reading the game's message after each.
3. Leave: Piloting "Undock"/"Lift off", then "Travel clear of the jump shadows", then `wait`.
4. Astrogation: find the system, "Plot the jump" (a timed task: `wait`), then "Jump to ..." and `wait`.
5. Arrive: `status`. An encounter on emerging comes first. Then Piloting "Dock at ... Highport" or "Land at ...
   starport", `wait`, and the port again.

`wait` ends at every hail, fight, distress call or find. Then go to the station the HUD names, `read` it and decide.
In a fight the clock is held. Sensors shows the round's choices: `buttons`, then click fire, sand, "Done" or
"Stand down". A find (a derelict, a pod) waits at Piloting with "Close in on her" or "Leave her". Never leave one
without reading it.

## In port, in this order

1. **Passengers first** (Comms > Passengers): a high passenger brings a ton of luggage, and with a full hold none
   will board. Basic passengers sleep in the hold, 2 t each: about what freight pays, so leave them when the hold is
   wanted.
2. **Goods** (Comms > Market): buy for the next port. Tick the local broker box when the crew's Broker is poor.
3. **Freight and mail** (Comms > Freight and mail) to fill what is left.
4. **Fuel** (Engineering, or Piloting for skimming): fill up **before** leaving. Check that the destination sells
   fuel. A class E or X port has none, and a Free Trader's 21 t is one jump.
5. Answer any passenger complaint at Comms: the ship can't leave port until it is answered.

## What pays (from three playtests)

- **Mining beat trading about 6.5 times** over the same 906 days (Cr237.7M against Cr36.4M, from Cr100,000). Start in
  a Seeker Mining Ship (Core) at a system with belts and a downport (Uakye 1805 worked).
  - Hire at once a sensor operator with Electronics (remote ops), and someone with Science (planetology) or
    Profession (belter). The drones roll on remote ops; prospecting rolls on planetology, and untrained it failed
    three times in four.
  - Radioactives are the money (80% of income); Crystals & Gems are filler. Sites with radioactive traces first. Once
    the hold is precious, leave Uncommon Ore on the rock (the field's checkbox at Sensors > Belt).
  - Markets glut: a buyer takes only the good's Tons figure, each further buyer is DM-1, and our own sales halve the
    price for 28 days. A Crystals market takes about 100 t a visit at a fair price and needs about six weeks to
    recover. Rotate sales among ports one or two jumps away (Efate, Alell, Boughene from Uakye).
  - Go straight to the Lodestar Mining Ship (Cr296M new at a class A yard) when the trade-in and cash allow: it digs
    about 70 t of Crystals a day. The Rockhound step wasn't needed. A "standard" hull is partially streamlined and
    can use a downport.
- **Trading**: freight (Cr1,000 a ton) and mail (Cr25,000 a container) don't cover a Cr192,675 mortgage.
  Speculative goods do. The best runs were Luxury Goods to a Rich world (+Cr1.44M on 9 t), Robots Enope to Knorbes
  (+Cr8.0M on 40 t), Advanced Vehicles bought at 65% and sold at 115-140%. Trust the market's "chance of a profit"
  only on small lots: big lots of dear goods lost Cr162,000 and Cr400,000 at 84-91%. The Swan (J-3, 230 t hold) paid
  for herself quickly by reaching better markets.
- **Adventuring** (a Corsair at a border, Tenalphi): hire Sensors, Admin and Streetwise people from the board at
  Admin > Crew (Tenalphi's charged nothing to hire). Ask round at Comms > Contacts for patrons and rumours. A first
  scan job paid Cr150,000.
  - A **letter of marque** is asked for at Admin > Law at a class A or B port: Cr50,000 an asking, refused on a bad
    roll (rolled 2 at 92%). It took two askings. The answer comes days later, and only out of Jump Space.
  - A merchant called on to heave to may yield at once. Take her as a prize: two crew go aboard as the prize crew.
    **Prizes go to the issuer's class A or B port's prize court** (Admin > Law). A Free Trader brought Cr4.64M
    (a tenth of her value, plus her cargo); a 600 t liner brought Cr15.37M. Two prizes at most at a time.
  - **Bounties are paid only for a pirate whose crew surrenders** (about Cr10,000 a head, plus a tenth of her value
    at the prize court). A pirate shot to pieces pays nothing but what her wreck salvages (Cr541,000 once). Order a
    pirate to heave to before opening fire.
  - **Refuel before a fight**: tanks full and ready to jump before calling on anyone, since a patrol or the victim's
    friends may come. Never start a raid with the fuel you need to reach the prize court still to find.
  - **Pay her crew off** rather than threaten them: Cr6,000 to Cr12,000, +2 on the roll, and nothing is reported.
    A failed threat put the ship on the Sword Worlds' watch list for five months, and so did Iron's extradition
    request.
  - **Hunt at the main world or the jump limit**, not out among the moons: ships seen from the outer moons jump out
    before they can be reached. A quiet border world (Iron, 0.5 ships a day) took 1 to 6 days a target.
  - Answering a distress call is the law, and it drops any chase in hand. It paid Cr11,000 and a wreck to salvage.
  - A Corsair's design counts as piratical: DM+1 on every authority's response.
  - **Corsair bases**: a pirate on the sensors usually means a base nearby. Check her destination or where she came
    from: either may be a pirate base. This works far better once you hold a "find a pirate base" mission, because
    then pirates are plentiful and easy to find. Scanning every body is slow by comparison: a Detailed Scan needs
    Effect 4+ within 50,000 km, so each moon has to be visited, and belts and gas giants can't be scanned. Rumours
    ("Corsairs are said to come and go from somewhere in the X system") name the system.

## Costs, odds and pitfalls

- **Unrefined fuel is fine when the engineer is good.** It is DM-2 on the jump, but a good engineer makes the jump
  near-certain: don't wait for the fuel processor. Gas giant skimming in the Extreme Shallows is safe and costs only
  time. Wild refuelling at a shore takes hours, not days, but a rough landing hurts the crew. It isn't offered
  landed at a starport: lift to orbit first.
- **Pay the crew or take a DM-1**: unpaid, the crew roll at DM-1 until paid. Keep enough for the payroll and the
  mortgage every four weeks (or turn on automatic payment in Settings).
- **Never sit on the header's Wait (the clock button) unless waiting for a target.** Use `wait`, which ends at what
  you were doing. A wait on the header only passes time, and time costs salaries, berthing and the mortgage.
- **Carry spare parts** (Cr100,000 a ton at a starport). With none aboard, a manoeuvre drive hit can leave the ship at
  Thrust 0 with no way on. The crew mend a drive with under a ton. Patching the hull eats about 0.4 to 1 t a point;
  the yard charges spares plus 10% (about Cr66,000 a hull point).
- **Keep up the annual overhaul** (the HUD warns four weeks ahead): skipped, poor maintenance broke the jump drive in
  port.
- **Distress calls**: the law says answer. Most pay Cr4,000 to Cr10,000 from the insurers, but about one in four was a
  pirate's trap. An unarmed ship in a dogfight can't jump out, and can't break away without more Thrust than theirs.
  Surrender cost about Cr700,000. Once armed (a Pulse Laser turret, Cr1.32M) the next trap was a win.
- **Know when to give in**: a merchant like the Swan is no warship. Two hailers, or one of 400 t, against a merchant
  means heave to. Pirates take the cargo and the cash aboard (Cr10,000 petty cash and Cr1,000 a head), never the
  account. An 800 t ship in a dogfight is DM-9 and loses to 200 t ships.
- **Stranded at Thrust 0**: the jump drive may still work. Jump to the port you want, then send the SOS from inside
  its system (Cr273,000 against Cr1.07M from next door).
- A jump is only from clear space: travel clear of the shadows first (100 diameters). From a berth there's no jump.
- Market hints like "(1 jump)" can mean a Jump-2 of 2 parsecs, to a port with unrefined fuel only. Check the
  destination's port at Astrogation before plotting.
- A big buy can empty a market for weeks (Efate sold out; Louzy restocked in about 10 weeks).
- Don't wave away a find: a derelict's notice stays at Piloting until answered. Read its odds (a Hazard on 2D N or
  less) before closing in; at DM-3 or worse the Salvage table can't reach the ship's value.
