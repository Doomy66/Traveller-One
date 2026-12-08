# Sample chain: The Hollow Rock (Claude's draft, 8 December 2026, for the user to edit)

A first chain to ship with the game, written in the format of docs/mission-templates.md (the user's, 8 December
2026: Claude drafts, the user edits). It is meant to use every part of the format at least once: a fixed world and
body, a story place that makes old scans out of date, a chain's own cast, success, partial, failure and declined
branches, a dialogue fork with a skill check, a message waiting at a world, endings that do more than pay, and a
mission whose prerequisites are met later. Nothing here is built.

It is set at Jenghe (Spinward Marches 1810: a C starport, a scout base, two belts), next door to Regina, where the
1.3.0 mining brings ships.

## The tree

```
1  Find a lost prospector (Jenghe's belt, a search and rescue)
   ├─ paid ───────────┐
   ├─ partial ────────┤ (her crew dead; her log speaks for her)
   ├─ failure: a rumour, and the chain ends
   └─ declined: offered again another time
                      ▼
2  What she found (a dialogue, at the report)
   ├─ "Tell the Scout Service" ............ told-scouts ─► 3a
   ├─ "Keep it quiet, go and look" ........ kept-quiet ──► 3b
   └─ "What's it worth?" (Broker 8+)
        ├─ pass: paid to keep quiet ....... kept-quiet ──► 3b
        └─ fail: she says no more ......... silent: a rumour, and the chain ends

3a The hollow rock (the Scout Service at Jenghe: find the base, deal with the claim-jumper)
   ├─ success: a pardon, the scouts a regular ─► 5 (when it turns up)
   └─ failure: the claim-jumper waits for us at Jenghe (an ambush)

3b The cache (find the base yourselves)
   └─ success ─► 4 (a message waiting at the base when found)

4  The captain's offer (a dialogue at the hollow rock)
   ├─ "Work for them" ..................... joined: a quiet cargo for them (an ordinary template, with this cast)
   ├─ "Not interested" .................... refused: an ambush on the way out ─► 5
   └─ "We'll think it over" (and tell the scouts) .. turned: 3a is offered at the scout base

5  The Hollow Rock's captain (a renowned pirate; any anti-piracy patron within 4 parsecs of Jenghe)
   needs 3a success, or 4 refused; never after 4 joined
```

## 1. Find a lost prospector

```json
{
  "id": "hollow-rock-1",
  "chain": "hollow-rock",
  "once": true,
  "title": "Find a lost prospector",
  "offered": { "table": "random-mission", "d66": [24, 64], "at": ["jenghe"], "where": ["port"] },
  "cast": {
    "jenghe":     { "world": { "hex": "1810", "name": "Jenghe" } },
    "belt":       { "body": { "in": "jenghe", "what": "the largest belt" } },
    "prospector": { "person": { "keep": "chain.prospector" } },
    "her":        { "lostShip": { "kind": "Mining Ship", "at": "belt", "lost": "1D*2 days", "keep": "chain.prospectorShip" } },
    "jumper":     { "ship": { "kinds": ["Far Trader"], "pirate": true, "keep": "chain.jumper" } }
  },
  "rival": { "ship": "jumper", "always": true },
  "patron": { "title": "Belter" },
  "goals": [
    { "find": "her", "part": true, "text": "the {her.name} found and reported at {back}", "pay": "2D*5000" },
    { "rescueCrew": "her", "text": "{prospector.name} and her crew brought back to {back}", "pay": "3D*10000" }
  ],
  "brief": [
    "My partner {prospector.name} took the {her.name} into {belt.name} {her.lostDays} days ago, after a claim, and hasn't called in.",
    " Another ship, the {jumper.name}, was seen out there. Find her."
  ],
  "next": [
    { "on": ["paid", "partial"], "mission": "hollow-rock-2", "when": "at report" },
    { "on": "failure", "do": [{ "rumour": "Belters at Jenghe say a ship called the {jumper.name} jumps claims in the outer belt." }] },
    { "on": "declined", "do": [{ "again": "later" }] }
  ]
}
```

## 2. What she found (a dialogue)

```json
{
  "id": "hollow-rock-2",
  "chain": "hollow-rock",
  "title": "What she found",
  "kind": "dialogue",
  "offered": "chain",
  "cast": {
    "prospector": { "from": "chain.prospector" },
    "her":        { "from": "chain.prospectorShip" },
    "jumper":     { "from": "chain.jumper" },
    "belt":       { "from": "prev.belt" }
  },
  "speaker": { "if": "prev.partial", "then": "patron", "else": "prospector" },
  "start": "found",
  "lines": {
    "found": {
      "says": [
        { "if": "prev.partial", "text": "{patron.name} plays the last of the {her.name}'s log. " },
        "\"The {jumper.name} didn't want our claim. She came out of a rock in {belt.name} that's hollow. There's a station in it, and her friends.\""
      ],
      "answers": [
        { "text": "The Scout Service at Jenghe should hear of this.", "end": "told-scouts" },
        { "text": "Keep it quiet. We'll take a look ourselves.", "end": "kept-quiet" },
        { "text": "What is it worth to you that we keep quiet?", "check": { "skill": "Broker", "target": 8 }, "pass": "deal", "fail": "clammed" }
      ]
    },
    "deal": {
      "says": "\"Half the claim's first month, and you never heard it from me.\"",
      "answers": [{ "text": "Done.", "end": "kept-quiet", "pay": "2D*2000" }]
    },
    "clammed": {
      "says": "\"I've said too much already.\"",
      "answers": [{ "text": "Leave it.", "end": "silent" }]
    }
  },
  "next": [
    { "on": "told-scouts", "mission": "hollow-rock-3a", "when": "next time at the scout base" },
    { "on": "kept-quiet", "mission": "hollow-rock-3b", "when": "at once" },
    { "on": "silent", "do": [{ "rumour": "Something in Jenghe's belt doesn't show on the charts." }] }
  ]
}
```

## 3a. The hollow rock (the Scout Service)

```json
{
  "id": "hollow-rock-3a",
  "chain": "hollow-rock",
  "title": "The hollow rock",
  "offered": "chain",
  "patron": { "title": "Scout Service surveyor", "at": "jenghe", "where": "scout", "official": true },
  "cast": {
    "jenghe": { "from": "chain.jenghe" },
    "belt":   { "from": "chain.belt" },
    "rock":   { "storyPlace": { "kind": "corsairBase", "at": "belt", "keep": "chain.rock" } },
    "jumper": { "from": "chain.jumper" }
  },
  "goals": [
    { "locateBase": "rock", "text": "the station in {belt.name} found (a Detailed Scan finds it)", "pay": "4D*10000" },
    { "destroy": "jumper", "text": "the {jumper.name} destroyed, or disabled and brought in", "pay": "3D*20000" }
  ],
  "brief": "Our charts of {belt.name} are out of date: scan it again. If the {jumper.name} is there, deal with her.",
  "next": [
    { "on": "success", "do": [{ "regular": true }, { "rumour": "The station's captain got away before the scouts came." }] },
    { "on": "partial", "do": [{ "regular": true }] },
    { "on": "failure", "do": [{ "ambush": { "ship": "jumper", "at": "jenghe", "for": "28 days" } }] }
  ]
}
```

The story place exists from the day the chain began (part 1), so a Detailed Scan of the belt from before then
doesn't find it.

## 3b. The cache

```json
{
  "id": "hollow-rock-3b",
  "chain": "hollow-rock",
  "title": "The cache",
  "kind": "own",
  "offered": "chain",
  "cast": {
    "belt": { "from": "chain.belt" },
    "rock": { "storyPlace": { "kind": "corsairBase", "at": "belt", "keep": "chain.rock" } }
  },
  "goals": [
    { "locateBase": "rock", "text": "the hollow rock in {belt.name} found", "pay": "0" }
  ],
  "brief": "Nobody is paying for this. Scan {belt.name} again and see what is there.",
  "next": [
    { "on": "success", "mission": "hollow-rock-4", "when": "message at", "at": "rock" }
  ]
}
```

`"kind": "own"`: a job with no patron, which the ship sets itself; no pay, no report, done when its goal is met.

## 4. The captain's offer (a dialogue)

```json
{
  "id": "hollow-rock-4",
  "chain": "hollow-rock",
  "title": "The captain's offer",
  "kind": "dialogue",
  "offered": "chain",
  "cast": {
    "rock":    { "from": "chain.rock" },
    "captain": { "person": { "title": "Corsair captain", "keep": "chain.captain" } },
    "flag":    { "ship": { "kinds": ["Unknown"], "pirate": true, "keep": "chain.flagship" } }
  },
  "speaker": "captain",
  "start": "offer",
  "lines": {
    "offer": {
      "says": "\"You found us, so you're either useful or trouble. I'm {captain.name} of the {flag.name}. Useful pays better.\"",
      "answers": [
        { "text": "We could be useful.", "end": "joined" },
        { "text": "We're not interested.", "end": "refused" },
        { "text": "Say you'll think it over, and tell the scouts at Jenghe.", "end": "turned" }
      ]
    }
  },
  "next": [
    { "on": "joined", "mission": "transport-secret", "when": "at once", "cast": { "patron": "captain", "from": "rock" } },
    { "on": "refused", "do": [{ "ambush": { "ship": "flag", "at": "jenghe", "for": "1D weeks" } }] },
    { "on": "turned", "mission": "hollow-rock-3a", "when": "next time at the scout base" }
  ]
}
```

## 5. The Hollow Rock's captain

```json
{
  "id": "hollow-rock-5",
  "chain": "hollow-rock",
  "once": true,
  "title": "Hunt the Hollow Rock's captain",
  "offered": { "table": "random-mission", "d66": [11], "patrons": "anti-piracy", "within": { "of": "chain.jenghe", "parsecs": 4 } },
  "requires": {
    "any": [{ "mission": "hollow-rock-3a", "on": "success" }, { "mission": "hollow-rock-4", "on": "refused" }],
    "none": [{ "mission": "hollow-rock-4", "on": "joined" }]
  },
  "cast": {
    "captain": { "person": { "from": "chain.captain", "else": "rolled" } },
    "flag":    { "ship": { "from": "chain.flagship", "else": { "kinds": ["Unknown"], "pirate": true } } }
  },
  "target": { "ship": "flag", "route": "3 stops", "escort": "always" },
  "goals": [
    { "destroy": "flag", "text": "the {flag.name} destroyed, or disabled and brought in", "pay": "4D*25000" }
  ],
  "brief": "{captain.name}, who ran the station in Jenghe's belt, is raiding again in the {flag.name}. {when}"
}
```

## What drafting it showed the format needs

These are in the drafts above but not yet in docs/mission-templates.md; each is for the user to agree or change.

1. **`keep` and `from`**: `"keep": "chain.x"` saves a cast member for the chain; `"from": "chain.x"` or `"prev.x"`
   uses it. `"else"` rolls one when the chain never made it (part 5 can come by part 3a, where the captain was
   never met).
2. **`requires.any`**, besides `all` and `none`.
3. **`do`**: what an ending does, as a list: `rumour`, `regular`, `pardon`, `bounty`, `close`, `ambush`, and
   `again` (a declined first part offered again later).
4. **`offered`**: on a table with its d66 entries (`"table"`, `"d66"`), and narrowed by world (`"at"`), place
   (`"where"`), patron (`"patrons": "anti-piracy"`) or distance (`"within"`); or `"chain"` for parts offered only
   by the chain.
5. **`when`** for a next part: `"at report"`, `"at once"`, `"next time at the scout base"`, `"message at"` a place.
6. **`speaker`**, and `if` on the part before's ending (`prev.partial`), for one dialogue that reads differently
   down two branches.
7. **`storyPlace`**: a place the map doesn't have, kept for the chain.
8. **`"kind": "own"`**: a job the ship sets itself, with no patron and no pay (3b). New: the game has none now.
9. **An ordinary template used in a chain** with the chain's cast (4's "joined" offers the transport-secret
   template with the captain as patron).

## Questions the draft raised

1. A declined first part of a `once` chain:
   - a. Offered again another time (as drafted)
   - b. The chain is over
2. Part 5's captain and flagship when 3a led to it, and they were never met:
   - a. Rolled then, as drafted (`"else"`)
   - b. Part 5 only comes through part 4
3. "Own" jobs (3b), with no patron:
   - a. As drafted: shown on Contacts with the missions, done when the goal is met
   - b. No own jobs: 3b becomes a rumour that the player follows or not, and 4's message waits at the rock either way
