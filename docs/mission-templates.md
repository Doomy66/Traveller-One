# Mission templates (design, 7 December 2026: decisions agreed, not built)

The plan for turning missions into data: one JSON file a mission, written by hand, read by the game. Written with
the user before any code. Where something is the user's it is marked so; the rest is Claude's proposal, open until
agreed.

## What the user asked (the user's, 7 December 2026)

- Every mission a JSON file, so a person can design a mission and hook it into the game.
- **Multi-part missions**: completing one part brings on the next.
- **Prerequisites**: a mission can depend on a particular earlier mission having been completed, or attempted and
  failed, so there is a long-term mission tree.
- Plan steps 1 to 3 now (this document, the engine, converting the missions). Step 4, players' own files from a
  folder outside the game, waits.
- **A dialogue mission that allows a fork**: a conversation where the answer chosen decides where the tree goes.
- **Fixed places**: a template can name the bases, systems and bodies it happens at, not only have them rolled.

## Where we start

Nothing is a template yet. Each mission is TypeScript, its dice, pay and text written inline:

| Code | Missions |
| --- | --- |
| patrons.ts transportMission | Transport goods, quickly, secretly, dangerous goods, a person, data; survey a planet |
| patrons.ts navalPatronAt | Sealed dispatch, quiet cargo, reconnaissance (and anti-piracy through missions.ts) |
| patrons.ts corsairPatronAt | Picks piracy, assassination, rescue or a transport job, 1D |
| missions.ts rescueMission | Search and rescue: the vessel, the crew or the cargo (patron, Scout Service, corsair base) |
| missions.ts targetMission | Steal a cargo, steal it and destroy her, hijack, destroy, a renowned pirate, a data packet, take someone off her, assassination |
| missions.ts antiMission | Anti-piracy: the base, the ships, the captives |
| missions.ts newMission, patrons.ts patronAt | The Random Mission table (CRB p93) and who gets what (anti-piracy, espionage and official patrons) |

How they play (missionplay.ts: sweeps, the find, fights, prizes, captives, deliveries, reporting) is code and stays
code.

## The model: a cast, goals and words

A mission has three parts, and a template sets all three:

- **The cast**: the things in it, rolled when it is offered. A world, a body in a system, a ship (with a route, or
  lost somewhere), a person, goods, an area round a pirate base.
- **The goals**: what is to be done to the cast, each with its words and its pay. Each kind of goal is game code
  (finding a lost ship, taking a cargo off a ship in a fight); the template only says which, and to what.
- **The words**: the mission's name, its briefing and each goal's line, with the cast's names filled in.

Because goals act on the cast rather than being fixed per kind, a template can combine them: take a person off a
target ship *and* deliver them to a third world, or find a lost ship *and* destroy the pirate who left her there.
Something the game can't do yet (escort a convoy, run a blockade) needs a new goal kind in code first; a template
can't invent one.

### Cast kinds

| Kind | Rolled from | Holds |
| --- | --- | --- |
| `world` | jumps from here by the fuelled course, and filters: can trade, naval base, scout base, a hidden base within n parsecs, here, the patron's world | hex, name |
| `body` | a world's system: the main world, or any world or moon (1 in 3 the main world now) | seed, name |
| `ship` | kinds to pick from, a name (shipnames.ts, or a pirate's), a route of stops (as targetMission's), an escort | kind, name, tons, value, route, escort |
| `lostShip` | as now: where she was lost, the patches, what is found, her life, a rival | as Rescue |
| `person` | first and last names | name |
| `goods` | legal or illegal, a lowest price, tons | d66, name, tons |
| `pirateArea` | a hidden base within n parsecs, the systems round it, recent attacks | as AntiPiracy |

### Fixed places (the user's, 7 December 2026)

Any cast member can be named instead of rolled:

```json
"cast": {
  "home":  { "world": { "hex": "1910", "name": "Regina" } },
  "drop":  { "world": { "sector": "Spinward Marches", "hex": "1810" } },
  "cache": { "body": { "in": "drop", "key": "o5" } },
  "meet":  { "base": { "in": "home", "kind": "naval" } },
  "fence": { "person": { "name": "Ilse Marrok", "title": "Fence" } },
  "rival": { "ship": { "kind": "Far Trader", "name": "Copper Heron" } }
}
```

- **Worlds** by hex, with the sector when it isn't the home one ("Dene 0101" in the galaxy). The name is a check:
  if the world at that hex has another name, the map isn't the one the mission was written for.
- **Bodies** by their key in the system, which the game keeps stable ("o3" an orbit, "o7m2" a moon, "highport"),
  or by what they are ("the main world", "the largest gas giant", "the belt").
- **Bases**: naval, scout, the highport, or a corsair base's landing field.
- **People and ships** by name, so the same fence or the same rival turns up in every part.
- A world's place can mix: named for one cast member, rolled for another ("a world within 2 jumps of `drop`").
- **The map decides whether it can run** (agreed): players can load their own sector, so a template naming Regina
  1910 is only offered where that world exists. The checker reports a template whose places aren't on the loaded
  map rather than failing.
- **Story places** (the user's, 7 December 2026): a template may add a place the map doesn't have at a named world:
  a corsair base, a wreck, a station. It exists from the day its mission or chain begins. A Detailed Scan from
  before that day doesn't count for it, so the player has to scan again to find it (scans are kept by the body and
  the date, so a scan older than the place is simply out of date for it; the planet screen says so).

### Goal kinds (each one code)

| Goal | Met when |
| --- | --- |
| `deliver` goods / a passenger / data / a dispatch to a world | unloaded there (as the transport jobs now) |
| `survey` a body | a Detailed Scan of it reported |
| `find` a lost ship | her position found (a lesser success) |
| `rescueCrew`, `recoverCargo`, `bringIn` a lost ship | her crew, her cargo or the ship herself brought back |
| `destroy` a ship | destroyed (or disabled and brought in, for a pirate) |
| `takeCargo`, `takePacket`, `takePerson` off a ship | taken off her and brought to a world |
| `hijack` a ship | taken under a prize crew and handed in |
| `locateBase` of an area | a Detailed Scan finds it |
| `pirates` in an area, `captives` | n pirate ships dealt with; n captives handed in |

Each goal has `text`, `pay`, and as now `part` (a lesser success) or `need` (a count).

### Pay and numbers

- **Dice expressions** in quotes: `"2D*5000"`, `"1D*4"`, `"3D*10000"`, `"worth(cargo)"`, `"value(ship)/10"`,
  `"freight*4"`. A small reader of its own, no `eval`. Pay rounds to Cr100 as now.
- **Checks**: `"1D 6+"`, `"2D 10+"`.
- **How the goals pay**: `"sum"` (the default), `"best"` (search and rescue's levels), `"sum, all met x1.5"`
  (anti-piracy).
- The rules across all missions stay in code, not in each file: espionage and the bases' half as much again,
  official patrons' pardons and safe conduct, traps, lateness, regulars, the Navy's bars.

### The words

- Placeholders: `{ship.name}`, `{ship.kind}`, `{cargo.tons}`, `{to.name}`, `{patron.who}`, `{back}` (where it is
  reported), `{when}` (a target's first stop and time), and for chains `{prev.…}` and `{chain.…}` (below).
- A piece of text only when something holds: `{ "if": "escort", "text": " She has an armed escort." }`.

### How a mission is offered

- **The book's tables stay in charge** (rules as written first): the Random Mission table (CRB p93) and the bases'
  1D tables become one file, `offers.json`, each entry naming a template and when it applies (anti-piracy patrons,
  espionage, official, a corsair base within 4 parsecs). The odds stay what docs/missions.md gives.
- A template that isn't on a table is offered only through a chain (`"offered": "chain"`), or once its
  prerequisites are met (below).

## Chains and the mission tree (the user's, 7 December 2026)

### The record

Patrons are dropped 28 days after a job ends, so the game forgets missions. A new record, kept for the whole game,
holds each mission finished: its template, its chain, how it ended, when, the patron (who and where) and its cast's
names and places.

How a mission can end (the code has most already):

| Ending | When |
| --- | --- |
| `paid` | every goal met, on time |
| `partial` | some met, on time |
| `failed` | nothing met |
| `late` | reported after it fell due |
| `lost` | the cargo or the passenger no longer aboard |
| `betrayed` | the patron's trap sprung |
| `declined` | the offer turned down |
| `lapsed` | the offer let go past its 28 days |

Groups for templates to use: `success` (paid), `failure` (failed, late, lost, betrayed), `attempted` (any taken).
`partial` and `declined` are named on their own.

### What comes next

On a template, what follows each ending:

```json
"next": [
  { "on": "success", "mission": "fence-2-rival-cargo" },
  { "on": "failure", "mission": "fence-2-the-debt" }
]
```

Agreed (the user's, 7 December 2026):
- **Who**: the same patron by default; a template can name anyone in its cast instead, at any world.
- **When**: the template chooses: as soon as the part is reported (in the report's lines and on Contacts), after
  a delay (`"after": "1D weeks"`) the next time the ship is at that world, or as a message waiting at a named world.
- **Turning it down**: allowed, and `declined` is an ending like any other, so a template can follow it.
- A contact for 28 days, like any other offer.

### What a mission needs first

```json
"requires": {
  "all": [{ "mission": "fence-1-quiet-cargo", "on": "success" }],
  "none": [{ "mission": "fence-2-the-debt", "on": "attempted" }]
}
```

Once they are met, the template chooses (the user's, 7 December 2026): it joins the ordinary offers wherever it
fits, or it is offered only by a named patron at a named place.

### Dialogue: a fork in the tree (the user's, 7 December 2026)

A dialogue is a conversation with the patron (or anyone in the cast), shown on Comms, Contacts, where the offer is
shown now. It can be a mission of its own, or come at a mission's offer or its report. Each line has answers, and
an answer leads to another line, or ends the dialogue with an ending of its own name, which the record keeps like
any other:

```json
{
  "id": "fence-3-the-choice",
  "title": "The fence's offer",
  "kind": "dialogue",
  "cast": { "fence": { "from": "chain.fence" }, "rival": { "from": "chain.rival" } },
  "start": "offer",
  "lines": {
    "offer": {
      "says": "{fence.name} leans in. \"The {rival.name}'s captain will pay double to know who took her cargo. So will I, to keep it quiet.\"",
      "answers": [
        { "text": "Take the fence's money.", "end": "loyal" },
        { "text": "Sell the fence out to the {rival.name}.", "end": "sold-out" },
        { "text": "Ask for more (Persuade, Difficult 10+).", "check": { "skill": "Persuade", "target": 10 },
          "pass": "more", "fail": "offended" }
      ]
    },
    "more": { "says": "\"Fine. Half as much again, and we never met.\"", "answers": [{ "text": "Done.", "end": "loyal", "pay": "2D*1500" }] },
    "offended": { "says": "\"Get out. You'll find no more work here.\"", "answers": [{ "text": "Leave.", "end": "refused" }] }
  },
  "next": [
    { "on": "loyal", "mission": "fence-4-the-big-job" },
    { "on": "sold-out", "mission": "rival-1-new-friends" }
  ]
}
```

- **An answer can**: go to another line; end with a named ending; pay or cost credits, or do any of the other
  things an ending can (below); need a skill check, with a line for passing and one for failing; be shown only
  when something holds (a mission done before, the credits to pay).
- **Checks** (agreed): the book's tasks, one roll with the difficulty and the Effect shown. The crew member best at
  the skill speaks for the ship and rolls.
- **When** (agreed): at a mission's offer or its report, as a mission of its own, or as a message waiting at a
  world on the way.
- **Endings name the fork**: `requires` and `next` can test them (`{ "mission": "fence-3-the-choice", "on":
  "sold-out" }`), so one conversation splits the tree.

### Carrying the cast on

- `{prev.ship.name}`: the part before's cast.
- `{chain.rival}`: a chain's own cast, rolled once with the first part, kept in the record and the same in every
  later part (the fence's rival, the ship that got away, the world the trail leads to).
- In a template's cast: `"ship": { "from": "chain.rival" }`.

### Endings that do more than pay (the user's, 7 December 2026)

An ending, or a dialogue's answer, can also: pass on a rumour; give a pardon; make the patron a regular (or end
their standing); put a bounty on the ship; close a port or a base to her for a time; set an ambush (a ship waiting
for her at a named world). Each is code, built with the engine. Items, equipment and ship upgrades are not in this
list.

### Endings, grouped (the user's, 7 December 2026)

Every ending stays separate in the record. `success` and `failure` are only shorthand for templates: `partial` is
in neither, a branch of its own that a template names when it wants it.

### `once`

The template chooses (the user's, 7 December 2026): `"once": true` plays a story once a game; without it a chain can
come round again with new people and places.

### An example tree (for discussion)

1. **The fence's quiet cargo** (a corsair base): carry 2D t secretly to a world 1 jump off.
   - Success → 2. Failure → 2b.
2. **The rival's cargo**: steal a cargo from the rival's ship (`chain.rival`, rolled in part 1).
   - Success → 3.
3. **Her sister ship**: hijack the rival's other ship and bring her to the corsair base.
2b. **The debt**: the fence wants the cargo's worth paid off, carrying for nothing.

## Files

- Built in: `src/missions/`, one file a template, a folder a chain if wished (`src/missions/fence/1-quiet-cargo.json`).
  Read in at build time.
- `offers.json`: the tables.
- `mission.schema.json`: a JSON Schema, so an editor such as VS Code checks a file and offers the field names as it
  is typed.
- Players' own folder: step 4, later.

## Saves

- A mission already offered or taken keeps all it was rolled with, so old saves play on.
- Each new one also keeps its template's id. The record starts empty in an old save, so no chain follows a mission
  from before.

## Testing

- Every file checked against the schema and the cast and goal kinds, with errors naming the file and the field.
- The converted transport jobs and surveys give exactly what the code gives from the same dice. The fuller missions
  should too; where combining goals forces the dice into another order, 1,000 offers from each are compared with the
  old code's (the kinds, the pay, the days) instead. Only offers rolled after the change differ.

## Steps

1. This document, agreed.
2. The engine: the reader for expressions and words, the cast and goal kinds over the existing code, the checker
   and schema, the record, chains and prerequisites.
3. Converting, a commit each: transport and survey, then search and rescue, target ships, anti-piracy, the bases'
   tables and the Random Mission table. The game plays the same after each.
4. Later: players' own files.

## Agreed next (the user's, 8 December 2026)

- **The first sample chain**: Claude drafts, the user edits: docs/sample-chain.md, The Hollow Rock. Drafting it
  showed nine things this format still needs (its last sections); they are to be agreed there, then written in here.
- **Review before code**: the user reviews this document and the sample before any code. No building until the
  user says so.
