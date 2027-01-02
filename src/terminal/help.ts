/**
 * Admin's Help tab: how to play. What the game has and how to use it, station by station, in plain words; no tables
 * of figures (the screens and their "How this works" folds give those). A station named in the text ("at Piloting")
 * becomes a link to it (whynot.ts linkStations).
 */

/** The guide's sections: an id for the contents list, a title, and what it says. */
export const HELP: readonly { id: string; title: string; html: string }[] = [
  {
    id: "start", title: "Getting started", html: `
      <p>You run a small merchant ship and its crew, by the Mongoose Traveller rules, in the Spinward Marches or any
      sector you choose. The ship comes with a mortgage, and every four weeks the salaries, the maintenance and the bank
      want paying. Carry cargo, freight, mail and passengers between the stars, take jobs from patrons, and decide how
      honest to be about it.</p>
      <p>There are two windows. The <b>bridge</b> is the 3D view: the crew at their consoles, the view outside, and a
      notice panel at the top right. The <b>terminal</b> has a screen for each station. Click a console on the bridge,
      or press its number, to open its screen.</p>
      <p>The clock runs in real time. <b>P</b>, or the Pause button at the top of the terminal, stops it. It stands still while the game is closed.</p>
      <p><b>Fast-forward.</b> Anything that takes time (a trip, a jump, refuelling, repairs, plotting a jump, loading
      cargo, refining fuel) shows in the notice panel with a fast-forward button (&#x23E9;). Press it, or <b>F</b> in
      either window, and it plays out in seconds. The clock still moves on by the whole time, so bills fall due and
      things happen on the way as they would have. <b>F</b> again, or the stop button in its place, goes back to real
      time. Settings can fast-forward every trip and every jump as it starts. In a fight the clock is held.</p>
      <p><b>Wait until.</b> To wait for a date and time, press <b>&#x1F552;&#xFE0E;</b> (the clock, Wait until) beside Resume on the bridge's
      pause bar, or at the top of the terminal. Set the date and time with &minus; and +, type them in, or pick In 1
      hour, 6 hours, a day or a week; at most 28 days ahead. The clock is fast-forwarded there, a trip, a jump or the
      ship's work moving on with it, and the game goes back to real time at that moment. An encounter on the way stops it, as it stops
      any fast-forward, and so does a trip, jump or task that ends first: the notice panel then offers <b>Carry on
      waiting</b> until the time.</p>
      <p><b>Roll Dice.</b> On, in Settings, each skill check your crew makes stops the game and opens a small window: what
      it is for, who makes it, their DMs and what they need. Press Enter or click the dice to roll them. If you have thrown
      your own, type them first (62 is a six and a two) and these land the same. Tick <b>Skip rolling for this</b> and
      the game rolls that kind of check itself from then on; turning Roll Dice off and on brings them all back. Crew left
      to fight by themselves on foot make their own rolls.</p>
      <p>A new game is set up before it starts: the sector, the ship's name and design, the date, where she starts and
      the money in the account. The crew are rolled up to fly her. Save, load or start a game on Settings' tab The
      game.</p>`,
  },
  {
    id: "bridge", title: "The bridge", html: `
      <ul>
        <li>Drag to look round. Click a console, or press <b>1</b> to <b>6</b>, to open that station. <b>Esc</b>
        closes the terminal when it opens over the bridge, and <b>F11</b> goes full screen.</li>
        <li>The notice panel shows where the ship is, the date and time, and what is going on: a trip under way, a
        fight, an encounter, a bill the account can't cover (with its own Pay button), and the annual overhaul four
        weeks before it falls due. "See Sensors" and the like open that station.</li>
        <li>Under it, the crew's checks, with the dice and DMs (Settings can show just the outcome); &#x2715; puts
        one away. Everything is kept in the ship's log (Admin).</li>
        <li>If a crew member is killed, a notice says who, at what post, how, when and where, and what followed.</li>
        <li>A red alert means a fight. A yellow alert means the transponder is off and the ship is running dark.</li>
        <li><b>Q</b> changes the graphics quality, <b>C</b> how the crew are shown, <b>J</b> shows the Jump Space
        styles in turn, and <b>H</b> shows the frame rate. The bridge layout and the graphics are in Settings.</li>
        <li>If the frame rate drops, the bridge eases its graphics by itself and restores them when it can. A
        setting turns this off.</li>
      </ul>`,
  },
  {
    id: "piloting", title: "Getting about: Piloting", html: `
      <p>Piloting shows the star system. Click a world, moon, gas giant or the highport to go there: into orbit, to
      land at its starport, or to dock at the highport. A streamlined hull lands anywhere. A partially streamlined one (a
      standard hull, a sphere, a close structure) can land too: as a streamlined ship where the air is thin (Atmosphere 0-3),
      and ponderously, its Pilot checks at DM−2, where it is thicker. An unstreamlined hull only lands where there is no air. Landing
      and docking are Pilot checks: a bad landing at a port costs a hull point, and one in the wilds can do far worse.
      The wheel or the Zoom slider at the top right zooms the map.</p>
      <ul>
        <li><b>Before a jump</b>, travel clear of the jump shadows: the button says how far out that is. Docked or landed there is no jump. Out in space, a jump from inside a shadow is a last resort, tucked under "Jump from here anyway": DM−4 to the engineer's check inside 100 diameters, DM−8 inside 10 (in orbit, say), as the Companion has it.</li>
        <li><b>Prepare for Take Off</b>, at the top of Piloting when docked or landed, fills the tanks if there isn't enough
        fuel for the next jump of the course picked in Astrogation (none picked: for the ship's longest jump), and
        fast-forwards past whatever is holding her. It buys unrefined fuel (refined if the ship has no fuel processor, or
        that is all there is), or in the wilds pumps water or melts ice. Greyed out, there is nothing to do, or it can't
        be done: its tooltip says which.</li>
        <li><b>Coming in to a starport</b>, traffic control may hold you off for a berth, and customs may inspect the
        ship (the Navy, at a naval base): 2D, 8+, once a visit, with DM−2 for five or less population, −2 to +2 for the
        Law Level, +1 for government 7 or 10+, +1 for a naval base, +2 in an Amber Zone and +4 in a Red Zone. Being
        black-listed is +2, and your renown there comes off the roll. A world of TL12 or more only scans you, with no
        delay. At TL8 to 11 they come aboard for 1D x 10 minutes, and at TL7 or less for 1D hours, unless your best
        Diplomat keeps them off (10+ on EDU or 8+ on SOC). If they find contraband, or there is an Advisory out on you,
        the ship is black-listed or it is a Red Zone, they search the whole ship for 4D hours. Until a
        search is over the ship can't leave and nothing comes off her: no goods sold, no freight, mail or passengers
        delivered, nothing moved in or out of hidden compartments. Refuelling, hiring and asking round carry on. A
        Dock or Land button marked &#x26A0;&#xFE0F; means the crew would be arrested there; its tooltip says why (see
        The law).</li>
        <li><b>Land anywhere:</b> on Sensors' Planet tab, click the map to mark a landing site, or after a detailed
        scan press <b>Land near it</b> by a settlement. The right panel says what the ground is like and how hard the
        landing is: Average (8+) on flat ground or water, Difficult (10+) on rough ground, Very Difficult (12+) on
        steeper ground. Piloting then has "Land at the marked site". A poor landing tilts the ship, hurts the crew, or
        crashes her, holed and stuck until dug free. Before landing, <b>Search for a safe site</b> has the sensor
        operator look for firm ground near the mark (a Difficult (10+) Electronics (sensors) check, 2D &times; 10
        minutes, DM-2 for each search already made round the same mark); found, the landing is Routine (6+). There is
        no port in the wilds: no trade, fuel or crew. A world of Law Level 6 or more keeps ships to its port, so there
        is no landing in the wilds there, for fuel or anything else, except at a corsair base.</li>
        <li><b>Fuel from the wild:</b> with fuel scoops, go into orbit round a gas giant to skim it: the Deep
        (quickest, Pilot DM-2), the Shallows (twice as long, DM-1) or the Extreme Shallows (ten times as long, no DM).
        Each layer crossed is a Pilot check, and a ship bounced back can be damaged. On a world or moon with water or
        ice, no good port and a Law Level of 5 or less, "Wild refuelling: land on" sets down in the wilds to pump water aboard, from orbit or
        straight from its starport, or from anywhere else she is landed there; once landed, the
        pumping is started at Piloting or Engineering. Both give unrefined fuel. A ship exiled from a world's port can do
        this there too.</li>
        <li><b>Army bases</b> stand away from the starport. If someone aboard served in an army or the Marines, or we are in good standing there with the Navy or the Scouts, the Kit page sells their surplus arms and armour at three quarters of the price,
        of a better Tech Level than most ports, while we are at the starport. A <b>maintenance facility</b> does every repair, and the overhaul in a week.</li>
        <li><b>Naval and scout bases</b> are stations of their own, further out than the highport: red on the map for
        the navy, amber for the scouts. Docking needs someone aboard who served in the Navy or the Marines (naval) or
        the Scouts (scout), good standing with the service there, or a letter of marque from the power. A Warning or an extradition request keeps us out. A base has refined fuel and spare parts at the starport's price, and
        no market, freight, passengers, bank, hiring, shipyard or berthing fee. A naval base fits navy-surplus weapons
        at three quarters of the yard's price (Engineering, Refits), and its hospital treats the crew as a class A
        port's does if someone aboard served in the Navy or the Marines. Asking round there (Comms, Contacts) has
        DM+2 at a scout base, and at a naval base with ex-Navy aboard. The Scout Service rolls 2D on its own table, plus
        your standing with the Scouts, and pays half as much again: an express dispatch to another scout base, near
        or three to four jumps away, a surveyor or contact specialist carried, a hazard beacon at a system's jump limit
        to service, a planet or a whole system to survey (every world and moon in it), near or three to four jumps
        out, a watch of 2D days kept on an unusual world from orbit, a lost crew, cargo or ship to find, a suspected
        corsair base to find, and at the top a lost scout ship to bring back whole with her crew. Jobs three or four
        jumps out pay twice as much (a planet's survey, three times). Jobs are found, timed and paid for as for a
        Jump-2, Thrust-2 ship, whatever yours is (a Jump-1 ship's by her own jump), so a better drive finishes them early;
        a base's have a tenth longer than anyone else's. The beacon and the watch are worked at Piloting once there: the beacon from clear
        of the jump shadows (1D hours, Electronics or Mechanic 8+, tried again if it fails), the watch from orbit round
        the world. Its standing counts the
        jobs done for the Scouts, the surveyor you know, the asking round, a hero, and anyone aboard who served in the
        Scouts (+1, an officer +2); only the first +4 of it picks the job, and each point over adds a tenth to the
        pay. A job of the same kind as the last from that base is rolled for once more. A Scout job let down loses that
        surveyor for good. A power with naval bases and no scout base (the Zhodani, the Sword Worlds, the Aslan
        clans) has its scouts at its naval bases: a contact found there is Naval Intelligence's or a scout's, evenly, each
        with their own table and standing, and a scout's job is reported at any of its naval bases. Naval
        Intelligence rolls 2D on its own table, plus your standing with it, and pays half as much again; a job the same
        as the last from that base is rolled for once more. The more it
        trusts you, the bigger the job: a sealed dispatch, munitions, an agent or a defector, a quiet cargo (contraband
        if found, and they will deny it), a data packet, a foreign agent to seize, a courier
        to destroy, a ship to hijack, pirates to stop, a renowned pirate to hunt or a transport to escort. Your
        standing: +1 for 3 missions done for that Navy, +2 for 8; with an officer you know, +1 for 2 done for them, +2
        for 4, and +1 for calling on them (asking round instead, +1 at Effect 4+, +2 at 6+); +1 for an armed ship, +1
        more for a warship; +1 for anyone aboard who served in the Navy, the Marines or the Scouts, +2 for an officer;
        +2 for its own letter of marque, −2 for one against it. A total of 2 or less: the officer has a job, but says
        you're not up to it. An officer won't offer pirates their Navy has already offered or given you. A job not done
        by its due date is over that day, and its officer never offers you work again; the Navy remembers it as −4 at
        that base for 42 days, then −2 for 42 more, and −2 at its other naval bases for the first 42. The Navy may search a ship that docks, and arrests one its power has a
        Warning out on. A naval base also tightens security at its system's starport.</li>
        <li><b>Other ships</b> show on the map. Click one to chase it. A ship that hails you is answered here; a
        fight is played at Sensors.</li>
        <li><b>Encounters</b> (a distress call) and a court hearing wait at the top of Piloting for your answer. A
        derelict, junk or a cargo pod met on the way is put on the sensors a few thousand km off, in tan and labelled
        "salvage": see Salvage.</li>
        <li><b>Salvage</b> (Core p156) is done at Sensors, from the find's own panel: stopped within 10,000 km of her,
        or keeping station on her after an intercept. She says how damaged she is before anyone goes aboard. Salvage
        her once: 2D on the Salvage table, with a DM for her damage, D3 rolls on 8+, taking 1D hours for each 200 tons
        of her, plus an hour. Her fuel comes from her own tanks and her cargo from her own hold, no more than they
        held. A Hazard ends the work and damages us. A 12 on a ship means she can be repaired: crew her home with a
        prize crew of two and sell her at any starport, naval base or scout base, or claim her, paid once you dock or land at that system's
        starport. A 12 on anything else is a claim paid the same way. Leave her, and she's gone from the sensors. A
        mission's lost ship found a wreck is salvaged the same way, besides taking her cargo off, and so is a ship we
        destroyed in a fight, though what we take from her hold is stolen goods unless a letter of marque covers it.
        When several were beaten, pick one: once work starts on her, the others drift away.</li>
        <li><b>Asteroid belts</b> show as dotted rings; click one to go there. A belt's sites, once scanned, are
        marked on it (see Prospecting and mining).</li>
        <li>The find box at the bottom shows another system's map, to look at but not to fly to. On the map, <b>S</b>
        centres on the ship and <b>A</b> shows the whole system; right-drag or Shift-drag turns and tilts it. When a
        fast-forward ends (a trip, a jump, or a task such as a search sweep), the map comes back to the ship.</li>
      </ul>`,
  },
  {
    id: "jump", title: "Jumping: Astrogation", html: `
      <p>Astrogation shows the sector. Click a system, or find one by name, and the course appears: the fewest jumps
      the drive and the fuel allow, refuelling on the way where it can. Where several courses take as few, it keeps to the
      trade lanes (the Trade view draws them), the busiest of them. A Red Zone is closed to travel, so no lanes run there. Turn off <b>Trade lanes</b>, beside the zoom, for the
      shortest of them instead, which burns the least fuel. Each stop opens to show its world and what fuel there is. The buttons at the top right colour the map by star, population, trade, Law Level or Tech Level; Political colours
      each system by who holds it. A red ⚠ at a system's bottom right means its ports will try to arrest us: a Warning
      out on us from whoever holds it, or another world's extradition request reaching it. Hover the system, or pick
      it, for whose and until when.</p>
      <ol>
        <li>Pick where to arrive under "Arrive at": the main world, a moon or a gas giant. "Fuel there" says what that
        body has, and where else in the system there is fuel.</li>
        <li><b>Plot the jump.</b> The astrogator makes an Astrogation check, 1D × 10 minutes (about half an hour). A good plot helps the
        jump.</li>
        <li><b>Jump</b>, with fuel enough, once clear of the jump shadows (inside one, as a last resort, DM−4, or DM−8 within 10 diameters). The engineer makes a check. Fail, and the
        ship may arrive days late, far from the target, or misjump. Unrefined fuel makes it harder.</li>
      </ol>
      <p>A jump takes a week, skipped through in about fifteen seconds (Settings can make you sit it out). Freight,
      mail and passengers are booked one jump at a time.</p>`,
  },
  {
    id: "engineering", title: "The ship: Engineering", html: `
      <ul>
        <li><b>Fuel:</b> buy it docked or landed at a starport. Class A and B ports sell refined fuel; C and D only
        unrefined. A fuel processor, if the ship has one, refines what is in the tanks. With the tanks dry the power plant
        stops: no drive and no guns until there is fuel aboard, and Piloting can send an SOS, or, where this system's port can put things right, pay for a tow.</li>
        <li><b>Maintenance</b> falls due every four weeks; skip it and things start to break. A yearly overhaul at a
        class A or B shipyard keeps the ship in the yard for two weeks, or for one at a maintenance facility, whatever the port's class. Late, the first four weeks are free; each
        four weeks after adds 1 to the Poor Maintenance roll. It doesn't mend faults: Shipyard repairs does.</li>
        <li><b>Faults</b> show here, each with who would repair it and their chances. The engineers use spare parts
        from the hold, or a starport's yard does the work for a price (class A to C everything, D the hull only). Buy
        spares here at a starport or a naval or scout base, or sell them back at half the price. Each lost hull point is a Routine (6+) Mechanic
        check of an hour. The best mechanic aboard does it, whatever their role, with everyone in a maintenance role and
        any engineer who has Mechanic above 0. Each takes a point of their own, so two patch the hull in half the time.</li>
        <li><b>The Ship Designer:</b> "Edit her in the Ship Designer", on Refits, opens the ship in the designer, in a window of
          its own (it needs the internet). Change anything but the hull and armour and press Save there: she comes back as
          a planned refit, priced by High Guard, for you to order at a yard. The power plant, drives, spinal mounts and
          launch tubes cost 1.5 times the new part (half the old one just to take out) and can't grow bigger, and a jump
          drive needs a class A starport. Her software and ammunition stay as they are.</li>
        <li><b>Refits and software:</b> plan a minor refit (weapons, sensors, computer, repair drones, fuel kit,
        accommodation, hidden compartments) and have a class A or B yard fit it. The yard takes a day for
        each MCr1 of what it fits, less at Tech Level 12 and up, at least a day a job, one job after another (a house
        rule: the book's tenth of the ship's build time ran to weeks for any job). The ▲ and ▼ by each hardpoint move
        it up or down the list, at once and free, anywhere: the gunners take the guns in that order, the best gunner
        the first. <b>Double occupancy</b>, under
        Accommodation, puts bunks in the staterooms, two crew to a room (High Guard p24): it is free, and on its own
        takes no time in the yard. <b>Barracks</b> sleep a marine a ton (High Guard p51): each berth added or taken out
        adds or takes away a marine post, and marines left without a berth there move into the staterooms. Software for the ship's computer is
        sold at class A and B ports; the list shows each package's bandwidth. Software bought goes with the crew to a
        new ship, and every level bought is kept: where the highest won't fit the computer, a lower one runs.
        <b>Expert software</b> (Core p110) is sold there too, one package to a skill: Expert/1, /2 and /3 at Cr1,000,
        Cr10,000 and Cr100,000, TL11, 12 and 13, bandwidth 1, 2 and 3. Someone without the skill checks as if they had
        it at the package's level less one; someone with it gets DM+1; only checks made with INT or EDU. It needs the
        ship's Intellect package, and runs with the bandwidth the ship software leaves: switch a package off to make
        room.</li>
        <li><b>Mining drones</b> lost at a belt are listed here, and replaced at any starport.</li>
      </ul>`,
  },
  {
    id: "trade", title: "Making money: Comms", html: `
      <ul>
        <li>The chair goes to a steward, administrator, officer or captain, else the best at Broker with no console of
        their own.</li>
        <li><b>Market:</b> what the supplier here sells and at what price, and what each good should fetch at the best
        markets nearby, or along your plotted route. Pick the tons with the slider. Your cargo is listed below, with
        what it would sell for here. Goods can't be sold back at the world they were bought at (its highport or
        downport) for a month; another world or moon in the system will do. A local broker gets a better deal, for a
        cut; without one, whoever aboard has the highest Broker skill deals, on the skill alone. Each buyer who takes all
        they want of a good puts later offers for it at that port down a step (DM−1). Half of that wears off every four
        weeks, or every twelve for goods with a base price of Cr100,000 a ton or more.</li>
        <li><b>Freight and mail:</b> contracts to worlds a jump away, paid on delivery. Freight is due within three
        weeks; mail is taken all or none. Loading takes 10D minutes. Deliver late or dump it, and the shippers
        remember.</li>
        <li><b>Passengers:</b> high and middle passage need a stateroom each and enough stewards; basic passengers
        double up or bed down in the hold; low passengers go in low berths. The crew need staterooms too: nobody is hired
        without a berth to sleep in. Change to a ship with too few beds, and the crew left over sleep in her hold at 2
        tons each; if they don't fit, you can't change. Boarding takes 1D hours. Good service
        builds the ship's name with passengers; lateness or poor service costs it. Four weeks past the time they were
        promised, all but low passengers leave at the next starport and take their whole fare back.</li>
        <li><b>The starport:</b> some ports have a feature of their own (a trade nexus, a freeport, one short of a
        service...), listed with the port's details. Some have something going on for four weeks (a boom, a clampdown,
        piracy in the region...), shown on Comms while you are in the system. Each says what it changes.</li>
        <li><b>Shipyard</b> (class A and B ports): buy another ship, trading this one in, or at a class A yard lay
        this one up (as many as you can pay for, one mortgage among them) and take her back or sell her later. The
        ship picked shows under her name, to drag round and zoom with the wheel.</li>
        <li><b>Contacts:</b> ask round the startown (Carouse or Streetwise, 1D hours) for a rumour, and on a good
        result a patron with a well-paid job. Some patrons mean to betray you. Rumours are sometimes overheard on
        arriving, and show in gold on the bridge; a market tip is worth DM+4 on that good's price at that world for
        28 days. With a course plotted (or a system picked in Astrogation), rumours and jobs on it are named in green,
        and half of a patron's jobs go to a stop on it; one several jumps off pays a jump at a time.</li>
        <li><b>The black market</b>, also on Contacts: send crew to find a supplier, or hire a fixer. The contact
        stays 28 days, deals in what is banned here, and knows which officials can be bought (see The law). Hide
        contraband in concealed compartments, if the ship has them: a search finds them on 2D 8+, at DM-4 (DM-6 in a
        fuel tank compartment). Pirates who board, and a patrol that searches after a fight, roll the same way, and
        take only what they find there. A world of Law Level 0 bans nothing and has no
        black market: its open market buys the Imperium's illegal goods, though it never sells them.</li>
        <li><b>Stolen goods</b> are what we loot from a ship, a pirate's too, unless a letter of marque covers it,
        and a job's cargo still aboard when its time has run out. They
        have their own place in the hold, under a pirate flag. Carrying them is no crime and searches don't look for
        them, but the open market won't buy them. A corsair base or a world of Law Level 0 pays full price for them, though a small world has few buyers who ask no questions, each wanting less, and a world nobody lives on has none. Any black market contact
        cleans them for 10% of their market value, and then they sell like any others. Or hand them in at a starport,
        or a naval or scout base, for 5%. If we're arrested for piracy, goods stolen in that power's space are taken.</li>
      </ul>`,
  },
  {
    id: "prospecting", title: "Prospecting and mining: Sensors' Belt tab", html: `
      <p>A ship with mining drones or a laser drill can work an asteroid belt for ore. It all happens on Sensors' Belt
      tab, there while the ship is at a belt (the Planet tab keeps to the world, at a belt that is a main world): down the page in the order of the work, prospecting for a new field, the belt's field and its scan for sites,
      the sites in a table, and the site the ship is at with its mining; and on the right the belt's log, one line an
      event, with its dice behind a click on the line. Piloting only travels to the field and its sites. Each step's Effect carries on to the next as a DM, as the book's
      task chains do (Effect 6 or more DM+3, 1 to 5 DM+2, 0 DM+1, worse below). The line above the sites gives the scan's
      prospects as a word, the Effect and the DM ("rich: Effect +6 &rarr; DM+3, the maximum"), the same for every site,
      and the site panel's The checks each check with its skill, its DMs and the total.</p>
      <ol>
        <li><b>Go to the field.</b> Each belt has a <b>field</b>, the stretch of it worth working, a small hollow
        square on its ring on the map, named beside it. A belt's first field is there when you arrive: at most belts,
        the belt's own place; at a belt that is the main world, whose rock near the starport is worked out, 0.15 to
        0.35 AU round the ring from the port, about a day out at Thrust 2. The Belt tab and Piloting have a button to
        travel there. Out there the port's patrols don't reach: encounters are the system's own, not those near a
        highport. A system with several belts has a field on each, each with its own sites.</li>
        <li><b>Scan for sites</b> at the console, within 5 million km of the field: a Routine (6+) Electronics
        (sensors) check with INT or EDU, 1D hours. A densitometer helps, a mineral detection suite more; the suite
        also shows what each site holds. It finds 1D+1 sites round the field and says how good their prospects are.
        Its DM goes on every day's mining at them. A good scan finds more and better: a site more at Effect 4+, each
        site's tons × (1 + Effect/13.5), and radioactive traces on 1D of 2 + Effect/7 or less (at most 5) instead of 1
        or 2. A field is scanned once: a failure can be tried again, but once it has found sites, more come only from
        a new field.</li>
        <li><b>Travel to a site</b>, with its <b>Travel to</b> button in the table; the ship holds station by its rock.
        Sites lie up to 3 million km along the belt from the field, a few hours out.</li>
        <li><b>Mine</b>: <b>Mine for a day</b>, or <b>Mine until the hold is full</b>, which goes on day after day
        until the hold is full, the site is mined out, or something goes badly wrong. Either one fast-forwards the clock.
        Each day's tons come at an even rate through it, so the work ends at the hour the hold fills or the rock runs
        dry, and <b>Stop mining</b> keeps the share of the day already dug. Something going badly wrong (Effect −6 or
        worse) happens at a random hour of the day: what was dug till then counts. The drones are a Routine (6+) Electronics (remote
        ops) check with DEX each day, every working drone digging 1D tons. A laser drill must first close in on the
        rock, a Routine (6+) Pilot check once a site (a failure costs 1D hours getting in close), then cuts with an Average (8+) Gunner
        (turret) check with DEX, 2D tons a turret and more for each extra drill in it. The best of the crew makes
        each check, and each drill turret has a gunner of its own: the one on it in the weapons table on Sensors' Local
        tab (the crew list's Gunners button goes there), or, for a turret with no gunner, the best of the rest of the
        crew.</li>
        <li><b>Prospect for a new field</b> (at the head of the Belt tab) once the sites are worked out, or you don't like them: an Average (8+)
        Science (planetology) or Profession (belter) check with INT or EDU, from anywhere at the belt. Anyone can try,
        at DM−3 without either skill. <b>Prospect</b> takes 1 to 60 hours; <b>Prospect quickly</b> 1 to 24 hours at
        DM−2; <b>Prospect carefully</b> 1 to 6 days at DM+2. A failure finds nothing. The Effect sets how near the new field
        lies, round the ring, to the starport on a belt with one, or to the old field on a belt without: 0 or 1 anywhere on it more than 0.5 AU away, 2 or 3 within 0.5 AU, 4 or 5 within 0.2 AU, 6 or more
        within 0.05 AU; and it gives the field's scan its DM. The new field replaces the belt's old one, and the old
        field's sites go with it: mine them first. It is office work, done in the background: the ship can travel,
        mine and even jump while it goes on, and the clock isn't fast-forwarded for it. The Belt tab and the bridge's
        HUD show how long it has to go, and the HUD's &#x23E9; fast-forwards to its end.</li>
      </ol>
      <ul>
        <li><b>The ore</b> follows the day's Effect on smooth curves: a poor day is mostly Common Ore; from Effect 3 or
        so it is nearly all Uncommon Ore; above Effect 6 Crystals &amp; Gems take a growing share, up to nearly half.
        A site with radioactive traces (about one in three) also gives a little Radioactives above Effect 6, under 1% of
        even the best days' ore. The sites table marks them with a yellow radiation symbol, greyed where a
        site is known to have none. The ore goes into the hold as goods that cost nothing, and sells at any market.</li>
        <li><b>Common Ore</b> is left on the rock unless you untick <b>Leave Common Ore on the rock</b> beside the
        mining buttons: it still comes out of the site, but not into the hold. <b>Leave Uncommon Ore on the rock</b>
        does the same for the Uncommon Ore; it is off unless you tick it.</li>
        <li><b>How long a site lasts:</b> until it is mined out, or a new field is found on its belt. A site has
        50 to 300 tons in it. Without the suite, the first day's mining shows whether it has traces,
        and its tonnage shows when it is mined out.</li>
        <li><b>A bad failure</b> (Effect −6 or worse) stops the work: a drone smashed on the rock and lost, the drill
        burnt out (a fault to repair at Engineering), or the hull grazed closing in. Lost drones are replaced at a
        starport, from Engineering.</li>
        <li>On the bridge, the site's rock is out ahead; while mining, the drill's beam plays over it and the drones
        fly out and come back with their lumps.</li>
      </ul>`,
  },
  {
    id: "missions", title: "Missions: Comms, Contacts", html: `
      <ul>
        <li><b>Where they come from:</b> a patron met asking round (Comms, Contacts) may offer more than a cargo to
        carry: a search and rescue, a ship to intercept, a ship to escort, or pirates to stop. A naval base's Naval Intelligence offers
        anti-piracy work, raids and ships to intercept (to a lightly armed ship, only targets with no escort, and no pirates to stop); a scout base's Scout Service surveys and searches for lost ships. Asking round at a corsair base's landing
        field turns up work for those outside the law: piracy, assassinations, smuggling, freight, data and passengers
        carried, and searches for lost ships, taken and reported there. A criminal job (smuggling, piracy, theft, murder)
        carries a red skull and crossbones; hover it for what the crime means. A contact met at a base has its
        mark from the star map after their name: a red ★ for a naval base, an amber ▲ for a scout base (or a scout met at a naval base), a violet ◆ for a
        corsair base. Contacts lists them in group boxes:
        Asking round, Missions (those taken), Offers, Rumours and the Black market. Pick a mission or an offer for
        it in full on the right: the briefing, each goal and what it pays, and its places (click one to open it in
        Astrogation).</li>
        <li><b>Goals:</b> each mission has goals, ticked off as they are met, each with its own pay. Report back to the
        patron where you met them (the starport or their base): you are paid for the goals met by the due date, even
        if the report comes after it (a ship handed in on the day, say, a jump from the patron). Anything delivered
        when you report counts on the day you report; a job's goods lost on the way are paid by the ton that came through. A goal met after the due date pays nothing; with nothing met in
        time, the job is late and pays nothing. A search and rescue pays its best level met; anti-piracy pays half as
        much again when every goal is met. Report before every goal is met and you are asked first: it ends the job.
        Some patrons mean to betray you.</li>
        <li><b>Days remaining:</b> a mission's title shows the days left to its due date, and an offer's the days left
        to take it. Four weeks after its due date, a job that would pay nothing, with nobody aboard for it, is over and
        leaves the list.</li>
        <li><b>Distance and time:</b> a job "two jumps away" is two jumps by the course Astrogation would plot with
        this ship's tanks, refuelling where it can. The time allowed is at least ten days a jump, there and, for a job
        reported back, back again, with a little more for the work itself.</li>
        <li><b>The mission colour:</b> a mission's ships and places show in orange everywhere: on Piloting's and
        Sensors' plots and lists, on Astrogation's map (its systems outlined), and on the bridge HUD, where a goal met
        goes up as "Mission: ...". A mission's target can be told from innocent traffic.</li>
        <li><b>Jobs on foot:</b> some jobs are at a place, not a ship. The Navy wants bases, compounds, laboratories and stations raided. Patrons want something stolen from an estate, offices, a mall or a
        laboratory, something stolen from them got back, somebody held brought out, a ruin explored (so now and then do the Scouts), somebody killed, something blown up, or a place or a person defended. In the system, Piloting says where to take the ship (the starport, a landing out near the place, with a <b>Search for a safe site</b> to do from orbit first, or orbit)
        and then has <b>Choose who goes</b>. A square marks the world it is at on Piloting's map and in Sensors' list of worlds; a station in orbit is on Sensors' Local plot and out of the bridge window too, once we are in orbit there. The bases, research stations and prisons that Astrogation marks are shown in the same places, job or not. Nobody expects us the first time, so there are two ways in. <b>Go in fighting</b>, and everybody takes turns from the first step. Or <b>Sneak in</b>: there are no turns until they know of us, and we can take guards down quietly on the way. Tick who is to sneak ahead (<b>Only the quiet ones</b> does it by their Stealth), then click where they are to go, or <b>Sneak up on</b> a guard in sight: the <b>Take down</b> buttons come up once somebody is within reach. The rest wait out of sight by the way in until you tick them, and join in if the alarm goes; only a guard who walks right up to them sees them. <b>Go down</b> and <b>Go up</b> take a way to another level, and <b>Everybody back</b> brings us all to the way in, round what the guards we know of can see where there is a way. In a raid, take the room named and hold it: three rounds in a row that end with some of us in there, and none of them in it who can still fight. One or two of theirs are always on post in it, and once we are in, the rest come for it. In the others, get to what we came for and carry it, or bring them, back
        to the way in: click there, then <b>Slip away</b>. If whoever has it falls, send another of us to where it lies. The offer says how hard it is: <b>lightly guarded</b> (two or three toughs), <b>guarded</b>, <b>strongly guarded</b> (a dozen or so soldiers or the like) or <b>guarded like a fortress</b>
        (elite troops, one perhaps in battle dress). Most are about what we could manage when it is offered, by how many of us could go, how well they fight and what they have; some are easier or harder, and a strong crew hears of easier ones too. The pay goes with it. Strongly guarded jobs, and those guarded like a fortress, are only offered once <b>our name for work on foot</b> is 5, and 15 (Comms, Contacts, under Ask round). The Navy keeps its strongly guarded raids for those in good standing with it, and its fortresses for the second level of that. Each job that comes off is worth 1 to 4 points, by how hard it was, to everyone who went and lived, up to 20 each (on their record in Crew), and our name is the average for the eight or fewer we would send. It never fades, but somebody new starts at 0, and whoever dies or leaves takes theirs. Whoever doesn't get back is lost, unless nobody is left to stop us. <b>Carry</b> brings out somebody unconscious: one hand is left free, and most people go at half speed under the weight and fight badly, less so in low gravity.
        Once two of theirs lie dead in sight they stop coming out and wait for us under cover. In a town, at a secret base or at a compound, two minutes with nobody attacking brings them help. Once the alarm
        has been given they are ready for us for 14 days. A theft is a crime, and so are killing or blowing up what belongs to people who aren't outlaws, and a raid on another power's base, to that power (the offer says so): never seen and nobody hurt, nobody hears of it. Otherwise it is reported, worse for
        anyone hurt or killed, but if nobody living saw us there is nobody to describe, and nothing is held against us.</li>
        <li><b>Killing, sabotage and defence:</b> somebody we are sent to <b>kill</b> makes for another way out once they know of us, with two of theirs by them, and if they get away the job has failed. Reach them if they are only down, to make sure
        of it. For <b>sabotage</b>, get somebody into the room with nobody there to stop them: the charge is set, and everybody gets out. To <b>defend</b> a place, <b>Take post</b> moves the game on to when the attack comes, up to six days, but in time for the job to count. Put
        everybody where you want them, then <b>Let them come</b>. If a round ends with some of theirs in the room, and none of ours in it with them who can still fight, it is lost: ours anywhere else don't count. A witness is no fighter, but can be moved, and must live. A strong attack comes in two waves, by
        different ways where there are enough. Lose, and they go with what they came for: our people come home if any are still on their feet.</li>
        <li><b>Marked places:</b> some jobs are at a research station, a prison or an army base the charts mark (Astrogation's key has their signs). Research stations are out of the way: on a moon or an empty world, in a belt, or round a gas giant. Getting somebody out of a prison is a crime. On a <b>reserve</b> nobody may land away from the port, unless they have a job on foot there.</li>
        <li><b>What the charts say:</b> a world's panel at Astrogation shows who owns it and what it owns, the peoples who live there, and the survey's figures for its importance, economy, culture and nobles. Some main worlds, Regina among them, are moons of a gas giant: the giant's jump shadow has to be cleared as well, so it is a longer way out.</li>
        <li><b>Ruins:</b> about one system in ten has ruins on one of its worlds or moons. A scan with Effect 4+ finds them, and rumours tell which world to scan, though not all are true. Found ones are marked <b>Π</b> on the maps and stay so, with a line through it once they are empty.
        Land out near them from Piloting, then <b>Choose who goes</b>. Animals live in them where there is air and water, robots guard them where there isn't, and now and then there are looters, or nobody. How many, and what kind, is matched to our crew when we first go in and stays so.
        Animals bite, can't open doors and don't tell each other about us, and run once they are badly hurt; one with no way out turns and fights. A few never leave the lair, whatever they hear, so what is in there has to be fetched. Robots can't be stunned, and signal each other. What we bring out is a <b>relic</b>, kept at the top of Comms' Market:
        the Scouts buy them at their bases, and collectors on worlds of Tech Level 12 or more. Harder ruins hold dearer ones. Once it is out there is no more to find there. A system the charts mark with a site of the <b>Ancients</b> always has ruins, and what is in them is worth three times as much again. No two ruins are alike, and the ship's sensors show nothing of what is underground.</li>
        <li><b>Search and rescue:</b> fly to the search area (shaded on Piloting; arriving, the map zooms in on it) and Search it from Piloting's panel, which fast-forwards the hours it takes:
        each sweep is an Average (8+) Electronics (sensors) check of 1D hours, covering a patch, or two on Effect 4+.
        Another ship may come to search too: a rival, shown in purple and labelled "rival", not in the mission's
        orange. Hailed, she says who she is: a claim-jumper, a company ship with a contract on the lost ship, or a
        pirate. At Sensors she can be warned off the search, once: Persuade (INT or SOC), Average (8+) for a
        claim-jumper and Difficult (10+) for the others; if it works she leaves the search. Or threatened, once:
        Persuade (STR or SOC, Core p71), Very Difficult (12+), so it seldom works and is more a provocation. If it
        doesn't work she rolls 2D and opens fire on 7+ for a pirate or 9+ for a claim-jumper, else ignores you; a
        company ship never fights. If our guns at that range are worth twice hers, DM+1 to threaten her and DM−1 on
        her roll to fire; if hers are worth twice ours, the other way round. The note under the buttons says which. She opened fire, so the fight is no crime of ours. After either, she won't hear
        another word. Beaten in a fight, she leaves too. Found, she can be worked on from within 10,000 km of her, stopped, or
        keeping station on her after an intercept (no need to close in); further off, her panel offers Intercept her.
        Her crew can be taken aboard (staterooms, low berths, then the hold), her cargo taken off, which takes 1D hours, her damage repaired
        from Engineering, and a prize crew of two put aboard to bring her in once she can move: her cargo comes in with
        her, so with a small hold that's the way to bring it all. A destroyed drive or power plant, or a destroyed jump
        drive with home a jump away, means she can never be moved: once all her crew are off she's abandoned, a
        derelict, and can be salvaged like a wreck, at DM−1 on the Salvage table for each destroyed system. A patron who
        wanted the ship herself pays a tenth for her logs and position. Found a
        wreck, she can be salvaged once (see Salvage):
        what the patron said she carried is taken with Take her cargo and isn't lost to a Hazard. Salvaged and her cargo
        taken, she has broken up and goes from the sensors. Her crew live 2D+7
        days from when she was lost.</li>
        <li><b>Dangerous goods</b> pay well, and the patron says what they are and what they may do. Explosives go off
        (2D hull points) if the hold is hit in a fight, or in a crash landing. Radioactives need an engineer to see to
        the casks each week (Engineer (power) 4+), or a leak gives one of the crew a dose. Live cultures make people ill if their cold store
        fails, in a hard landing or with the power out: a medic helps (Medic 8+), and it goes by END. Corrosives
        leak in one jump in twelve, and damage one of the ship's systems. Volatile fuel may burn when you skim a gas giant
        or a laser hits the hull: 1D hull points, and some of the cargo. Live animals get loose one week in twelve, and hurt
        somebody unless they are caught (Animals (handling) 8+). None of it kills anyone who was unhurt. The Navy's and
        the Scouts' munitions are explosives. Cargo lost on the way isn't paid for.</li>
        <li><b>A target ship</b> runs a route of her own, given in the briefing: be in the system when she is, find her
        on Piloting or Sensors, and attack, board or destroy her as the job asks. She stays a day and a half and 1D days
        at each stop; with too short a stay to run in, make port and run out again, she waits at the jump limit. Missed,
        she sails on past the end of her route to further stops, each within 2 parsecs of the last; while you hunt her,
        the rumour you hear on landing or asking round is word of where she is now and where she goes next. Her escort may be bigger than the
        patron said. A cargo, data or a person taken from her is handed over where the patron said, on docking there.
        If she strikes to us, or is crippled or stormed, but is wanted destroyed, Destroy her on the fight's outcome finishes her where she lies, and so does Destroy her at Sensors, alongside her, if her escort fought on after she struck (a renowned pirate taken as a prize counts too); for
        the law that is the same as destroying her in the fight. Or let her crew off in her boats first: the law counts it as taking her, and they live to tell of it. Left struck and not destroyed, she sails on and can be
        found again.</li>
        <li><b>Anti-piracy:</b> the patron names an area of systems; pirates come and go there, and their base is hidden
        nearby. Beat the pirate ships the job asks for, take captives if wanted (from a pirate crippled or stormed at once, and from
        one that struck to us as you take her or loot her, at Sensors; there's no bounty for those), and find the base: follow a pirate
        home (target her on Piloting and her destination shows) or make a captive talk. Once you have found it, its
        ships come out after you, and so they do if you attack anyone in its system. A base already paid for by one
        job isn't paid for again, or offered again. Until you jump out it won't have
        you at its landing field. Anyone else can dock and trade there.</li>
        <li><b>Escorts:</b> a ship keeps you company to the world she is for: a trader, a yacht or a liner for a patron
        at a starport, a transport for the Navy at three times the rate. You are paid about Cr140,000 for each jump when
        she comes in with you, damaged or not, if it's on time. She jumps with you, so your jumps can be no longer than
        hers. Attackers are often waiting for her at a system on the way, or at the last one. She flies herself in the
        fight and shoots back; they go for her, or for you if you are the bigger threat, and a pack splits between you.
        She stays well clear of any fight you start, and of the law's.
        If she is destroyed or taken, or you leave her behind, the job has failed. Afterwards mend her at Engineering
        with your own crew and spares, or have a shipyard do it at her owners' cost. She can't go on with her drive or
        power plant out, nor jump with her jump drive out, and a destroyed jump drive needs a shipyard. With her drive
        out and no spares aboard, set off within her system to fetch them: she waits where you left her, and
        Piloting's "Back to her" brings you to her again. Give her up from
        the mission's page (Comms, Contacts), as any job can be given up: it has failed, and whoever gave it won't call on us again. You can have one ship in your charge at a time.</li>
        <li><b>Officials</b> (a police officer, a naval officer, an Imperial agent, Naval Intelligence) can offer a
        pardon for any success on a job that means an attack: it wipes what that power has on record for the mission's own attacks, and only those.
        An attack for the job in that same power's own space counts for no law at all, its escort beaten included, nor
        is a surrender to that escort tried; that power's own ports also ignore another world's extradition request
        for the job. The
        target's route on the mission's page says whose law each stop is under, and where the pardon doesn't reach.
        Anything else you did stays, with the Warning or Advisory for it (Admin, Law). While their contract runs you have safe conduct where you
        met them (and, with the ship a job hijacked in company, at the world named for handing her in), even where you are exiled, and their naval bases stay open to you. Fail a naval patron outright, or leave a naval mission with
        nothing done by its due date, and that officer never offers you work again, and the Navy's other officers think
        less of you (see Naval and scout bases).</li>
        <li><b>Regulars:</b> a patron whose job was done on time becomes a regular: a mission that succeeded, or a
        dispatch, quiet cargo, reconnaissance, freight, passengers or data delivered in time. At their world, call on
        them from Contacts (no check, 1D hours, once a month, or again at once after a job done for them; a job declined waits for the month) for more of their kind of work or some news. Each
        mission done for them after the first adds DM+1 to their having work, up to +4. From 3 done they pay more: 1.25 times from 3 done, 1.5 from 5, twice from 10. A regular
        with nothing for you this month is greyed out, with the date to try again. You make one call yourself. Each more at the same time takes one of the crew
        with a skill for it at 1 or better, out until it is over: Diplomat, Admin or Leadership for the Navy and the Scouts, Broker, Admin, Diplomat or Persuade for business
        and officials, Streetwise, Deception or Carouse for the shady ones and the corsairs.</li>
      </ul>`,
  },
  {
    id: "honours", title: "Honours from the Navy and the Scouts", html: `
      <p>A regular at a naval or scout base who has had 10, 20 and 30 jobs done for them raises you a level with
        their service in the polity of their world: Friend of, Honoured by, then Hero to the Navy or the Scouts. So do 20,
        40 and 60 jobs for all that service's contacts in the polity between them, whichever you reach first. Reaching
        a level both ways brings its reward once. The Navy and the Scouts are counted apart. Contacts shows each regular's
        jobs toward the next level, and the Law tab's Honours section shows where you stand in each polity. The books
        have no table for this: it is a house rule.</p>
      <p>Some powers have no one government: each Aslan clan answers for itself, and so do the member states of the
        Julian Protectorate and the Solomani Confederation. There your level is with the clan or state you did the jobs
        for, and counts one less in the rest of its power. A clan the map doesn't name is known by its world. The law
        is theirs alone too: a crime against one clan is nothing to the next. The Imperium and the Zhodani Consulate
        are one throughout.</p>
      <ul>
        <li><b>Renown:</b> +1 a level in your favour on that polity's police checks, searches, boardings, customs,
          Navy inspections and court totals. The better of your Navy and Scout levels counts; they don't add.</li>
        <li><b>Admiral's favours:</b> one at each level, and another for every further contact you do that many jobs for; they stack. A favour is spent only in
          its own polity, to quash a court case (no sentence, the attack struck off the record), to wipe the polity's
          notices (Warning, Advisory, extradition request, hunters; your PRI and pirate name stay), to lift the Navy's
          bar for a job let down, or to free the ship from a port's hold with the fine waived. Under the standing order
          on the Law tab (on by default) a favour also calls off a search, a police boarding or an inspection before it
          starts, but only one that would have found something. Pirate hunters' inspections are called off if there is
          anything they could find.</li>
        <li><b>10 jobs, or 20 among them:</b> military sensors fitted free; the service's bases in the polity open to you (for the Scouts, the naval bases
          they work out of where a polity has no scout bases); free fuel at them; priority docking (traffic control never holds you off a port).</li>
        <li><b>20 jobs, or 40 among them:</b> a countermeasures suite fitted free (DM+4 on all jamming and electronic warfare, High Guard
          p54); free berthing and fuel at the polity's starports, and free maintenance, overhaul, yard repairs and
          replacement parts at their yards (life support and spare parts are still paid); a medal.</li>
        <li><b>30 jobs, or 60 among them:</b> a second medal, and hero in the news: DM+1 on passenger traffic, asking round, Naval
          Intelligence's table and a regular's roll for work in the polity. From the Navy: military countermeasures
          (DM+6, 15 t, if there is room), the friendly transponder (pirate hunters and naval traffic control never
          inspect you there, and the nearest Navy patrol ship within Very Long range joins your fights with pirates
          and raiders), and the Navy's escort once a year: ask at Comms at one of its bases, and a Patrol Corvette
          jumps with you and stays until you dock or land at a port in the next system. From the Scouts: advanced
          sensors (DM+2), their intelligence (every corsair base in the polity, or in the whole of a power like the Hierate, marked, and a target ship's next stop
          there told on the mission), and Scout training: one of the crew gains a level of Astrogation, Pilot or
          Electronics (sensors), to 4 at most.</li>
        <li><b>Kit</b> is fitted free at a refit at any shipyard in the polity that owes it, or the rest of its power, whatever the yard's tech level, in the yard's usual time,
          if the hold and the power plant allow it (Engineering, Refits). Kit already aboard isn't fitted twice; sensors
          owed cover any grade up to the one owed.</li>
        <li><b>Arms:</b> with good standing the polity's starports sell you what they would keep from others. The three levels take 2, 5 and
          10 off the Law Level and add as much to the Tech Level from the Navy, or 2, 4 and 8 from the Scouts, whichever is the better. The Tech Level goes no higher than the polity's average (TL12 in the Imperium).
          What the world can't make itself is imported, at double the price, or triple if it is three Tech Levels or more over the world's.
          A base whose service knows you sells arms too: a naval base at the polity's highest Tech Level (TL15 in the Imperium), a scout base at one less, or either at its system's if that is higher (Admin, Kit).</li>
        <li><b>Medals:</b> the polity's Navy Star or Scout Service Star at 20, its Starburst or Scout Starburst at 30. A
          ceremony card on Comms asks who wears it: +1 SOC, to 15 at most (anyone at 15 may still wear it, for no
          gain). Nobody wears the same medal twice. Medals worn are on the crew member's record.</li>
        <li><b>Job time:</b> jobs from the service's bases in the polity have longer to run: a tenth more
          as standard. The Navy's: +50%, +100%, +150% at the three levels. The Scouts': +50%, +100%, and at 30 no time limit at all.
          A level reached while jobs are out stretches them too; a level lost never shortens one.</li>
        <li><b>Losing a contact:</b> a job let down, or a murder or mass murder conviction in the polity (your top
          naval or scout contact there), loses that contact for good. You fall to the level of your next best contact.
          What you were given stays: favours, kit and medals. The privileges and renown above your new level go.</li>
      </ul>`,
  },
  {
    id: "crew", title: "The crew: Admin", html: `
      <ul>
        <li><b>Crew:</b> each post and who holds it; one person can hold several. A design that merges jobs (a
        Pilot/Astrogator, say) starts with one person holding both posts, paid the better of the two salaries. Pick someone to see their record, with how long they've been aboard (rehired, it starts again; crew from games saved before this was kept date from the oldest record in the save). At
        a starport you can hire for a vacant post, replace someone, or let someone go. Anyone let go stays at that
        port for four weeks, listed under "Recently let go here" when hiring, and can be taken back into any post. A
        character saved from Traveller Char-Gen can join too: Open CharGen, by the Crew heading. One saved under the
        name of someone already aboard is the same person: their record is updated from the file (characteristics, age,
        skills, careers, and what they bought, sold and spent in Char-Gen since they went there) and they keep their
        roles, seat, wounds, stake and looks. A file from before a term aboard, a medal or training brings only the kit
        and the money. The other way, Save as a Char-Gen
        character, at the foot of anyone's record, saves them as a .traveller file Char-Gen opens. Ticking "Save the
        crew as Char-Gen characters too" under Save game (Settings, The game) saves the whole crew that way with each
        saved game, in a folder beside it with its name and ".chargen" on the end. In the desktop game, Edit in
        Char-Gen, beside it, opens them in Char-Gen in a window of its own: change what you like and press Save there,
        and their record aboard is updated at once (characteristics, age, skills, careers, and gear or augments bought
        there, paid from their own cash), with no file to find. Save
        as often as you like; close the window when done. Closing it, or opening somebody else there, asks first if there are changes not saved.</li>
        <li><b>Ageing:</b> every four years aboard, counted from the day each came aboard, is a term, and the Ageing
        button by the Crew heading lists everyone with a term ended (it says how many are due). Each term is served as
        in character creation: a skill roll on a table, then an advancement roll, a pass giving a rank, any skill it
        brings and another skill roll. Each aims for a skill, their post's to start with (the first not yet at 4): the
        service (never the Navy; the Army and the Marines count as mercenary work) and table with the most rows giving it are chosen; on a tie, the service
        whose tables give most of their post's skills, then a likelier pass on advancement. While a skill is aimed for, the
        service and table lists hold only those that give it. Aim for another skill, or for nothing and choose any service
        and table yourself. Anyone with a pension has four years of it paid into their own cash
        each term. Gunner is always taken as turret, and any other skill raises the best speciality they have before
        starting another. From the fourth term of their life, counting their careers before
        they came aboard, each term ends with a roll on the Ageing table (Core p49): 2D minus their terms in all, the
        physical characteristics lost in the order you pick for each, and the mental one you pick at −6. A
        characteristic at 0 is an ageing crisis: the ship pays the 1D × Cr10,000 of care if it can, or they die.
        Anagathics (Core p115) spare them the roll: Cr20,000 a dose, 52 doses a term, Cr1,040,000 a term, paid by the
        ship (the total is shown) or by each from their own cash (anyone who can't afford it takes the roll). See to
        all does everyone due at once, and each card's own button does just them; the results stay in the panel and go in the ship's log. Skills stop at 4, and at
        3 × (INT + EDU) levels in all (Core p55).</li>
        <li><b>Applicants:</b> a new list each week for each post. Bigger worlds have more: 2 at population 3 or less,
        then 3, 4, 5 and 6, up to 8 at population 10 or more; one more at a class A starport, one fewer at D or E. Where
        the system has an asteroid belt, belters off the rocks (asteroid miners, with Profession (belter) or Electronics
        (remote ops)) are listed too: one, or two at an asteroid-belt world. Each applicant, belter or person found
        asking round is rolled for a skill level, at least: 2D, plus 2 at a class A starport, 1 at B, −1 at D, −2 at E
        or X, plus 1 at population 9 or more and −1 at 3 or less; 2–8 is level 1, 9–11 level 2, 12 or more level 3.
        Pay is the post's salary, half as much again for each level above 1 (Core p181). Anyone you take on stays three months of four weeks at least: let them go or replace them sooner, and they are paid to the end of it. A new ship's crew have
        level 2 or better.</li>
        <li><b>Ask round for someone:</b> on the hiring screen, tick who goes and pick the skill each of them asks
        for. Each asks round the port on their own, all at once, with Admin (EDU) or Streetwise (INT or SOC): 8+, 1D
        days, DM−2 at population 3 or less, DM−1 at 4 or 5, DM+1 at 9 or more. Each success finds one person with that
        skill, Effect 4+ two. The search ends when the last of them is back; then everyone found is listed on the
        hiring screen, and can take any post there for four weeks. A later search adds to them.</li>
        <li><b>At a corsair base:</b> one to three people a week are looking for a berth, any berth: rogues and
        drifters for the most part, rolled for skill as at a class X port. There is no asking round for more.</li>
        <li>A check is rolled by the best of those holding the post for it, or anyone aboard if nobody does. The book
        leaves the characteristic to the referee, so a check takes whichever gives the best DM of the ones its task
        calls for and the ones the Core Rulebook's own example checks use with the skill (Mechanic: INT or EDU;
        Broker: SOC). A role's Choose list shows each person's skill and characteristic DM. <b>Assess skills</b>, by
        the Crew heading, lists every skill aboard and who has it, best first, with the characteristic DM added. A
        <b>Skill Augmentation</b> implant from mustering out (Core p106) adds DM+1 with the skill named on it (with none
        named, the skill of the post they hold), if they have it at 0 or better. Without the skill a check is
        at DM−3, less one for each level of Jack-of-all-Trades. Expert software (Engineering) helps with checks made
        with INT or EDU: without the skill someone checks at the package's level less one, with it at DM+1. Somebody with a
        <b>wafer jack</b> (Core p106) can run Expert programs of their own, and with a <b>neural jack</b>, or a wafer jack and a neural link, programs for physical skills too, which come only as Expert/1.
        Jacks and programs are bought for one person, with their own money, in Char-Gen, and stay theirs. A jack runs Bandwidth 2 at once (3 at TL15): choose which on the Kit page, not in a fight. The ship's package and their own don't add up. Who sits at which console is set under "Who sits
        where". Hover a skill in a record to see its characteristic and DM.</li>
        <li><b>Pay</b> falls due every four weeks, and someone new aboard is paid for the days since they joined. Unpaid crew are unhappy, which makes all their checks harder, and
        they may walk off at the next starport.</li>
        <li><b>Ship shares:</b> once the ship is paid off, anyone leaving is paid Cr1,000,000 for each share they hold.
        If the account can't pay it, they can't be let go or replaced; if they want to walk off, they stay aboard
        refusing duty, on full pay, until a starport where it can. A dead crew member's shares go back to the ship
        (once she's paid off, they lapse), and their pooled credits stay in the account.</li>
        <li><b>Wounds:</b> after a fight or a rough landing, first aid must begin within a minute: the best medic
        takes the worst hurt, and anyone else able helps the rest, so not everyone gets it. The wounded heal day by
        day, faster in a starport's care or the ship's medical bay (three patients a bay, worst hurt first, DM+1 to
        surgery). The badly hurt need surgery. The crew list says how each is mending, and why if they aren't.</li>
        <li><b>Law:</b> the ship's record with each power, letters of marque, and the corsair bases known (see The
        law).</li>
        <li><b>Ship's log:</b> every entry, newest first, every check with its dice, and the salaries and upkeep paid; the newest 500 are kept with the game and older ones archived, to page back through or search.</li>
        <li><b>Kit:</b> what each of the crew goes out with on foot, and the ship's locker. Every ship starts with
        what her licence calls for (a softsuit each, rescue bubbles, tools, survival kits, medikits) and other kit worth a thousandth of her price: blades, pistols, shotguns, in a new game stunners for those with no gun skill (from TL8), cloth armour and vacc suits.
        Kit is bought by the ship, for the locker, or by one of the crew with their own cash: theirs is theirs to keep, goes with them if they leave, and goes into the locker if they die.
        <b>Buying for</b> sets which, and <b>Buy for the ship again</b> goes back to the locker. The shop shows the skill each thing is used with, and the buyer's level in it, or that of whoever you have picked when the ship is buying, with their stat DM (what battle dress adds counted in). The crew's own Skill figures are the same, for the weapon in their hand; point at one for the two together.
        <b>Assigned</b> is how many of those aboard the crew are to go out with: point at the number for who has them.
        Whatever they are using of the ship's is in a gold colour. Each ton of armoury serves 25 of the crew or five marines: basic arms and cloth armour for all of
        them, a gauss or accelerator rifle for each marine, and a stock of grenades and combat drugs. None of it can be sold.
        Rounds, grenades and drugs used in a fight are all back when it ends, so there is no need to buy more. The crew are in three sections, each folded with a click on its name: marines, gunners with gun skills, and others. Kit nobody was given by hand goes round in that order, the best fighters of each first, and guns by where the fight is: rifles in the open, smaller guns in the corridors of a ship or a station (<b>Shown for a fight</b> shows either). Heavy weapons are only yours to give, melee weapons go only to those with the skill, anybody with no gun skill has a stunner or no gun at all, and what you choose for somebody goes with them everywhere. You can give anybody something that has only been shared out: the list says who it would come from, and they have the next best. Pick somebody to choose what they
        wear and carry; the first weapon on their list is in hand as a fight begins. <b>Share out the best aboard</b> does it for everybody.
        Guns are listed as small, medium, long and heavy, by how awkward they are aboard a ship (none, DM−1, −2 and −4). A Bulky weapon wants STR 9 and a Very Bulky one STR 12: with less, every attack is at the difference between
        their STR DM and +1, or +2, shown by a red weight beside it on the Kit page (battle dress counts). The same weight beside a name is somebody whose STR gives a negative DM. Small pictures mark who has a heavy weapon, a medikit or a grav belt, there, where you choose who goes, and in the list of a fight. Medikits are shared out to everybody with Medic 1 or better. An energy weapon's power packs fit only that weapon. The advanced blades (static, monofilament, arc-field) cut through armour, and some can't be parried. An implant that is a weapon (razor claws, a cyber-claw, an implanted dagger or stunstick) is bought for one person in Char-Gen and stays theirs: it is never ship's kit. It is always ready in close combat, whatever gun they hold. An Aslan's dewclaw and a Vargr's bite are too, but not in a sealed suit. Advanced razor claws have ten rounds of arc-field in a fight, then are basic ones.
        Buy arms, armour, grenades, medikits, laser sights and suppressors for the locker at a starport's shops, up to the world's Tech Level. Its Law Level bans some of them:
        good standing with the Navy or the Scouts eases both, and opens their bases' own stores to you (see Honours from the Navy and the Scouts), and
        a black market contact sells what is banned at double. A suppressor (TL8, Cr250) fits any slug thrower that isn't automatic. A corsair base has no such law. What the ship sells fetches half its price. A suit
        needs the Vacc Suit skill, and carrying more than STR and END in kilograms, and any Athletics (strength or endurance), is DM−2 to everything bodily (Settings can double that or ignore it, for both sides); worn armour counts a quarter. Battle dress weighs its wearer nothing, adds 4 to their STR and DEX (6 to STR at TL14) for everything but taking wounds, and gives whatever they fire a scope. It is only shared out to those with the Vacc Suit skill it needs. You can give it to anybody, at a DM to everything they do, shown by the red weight.
        A grav belt (TL12) flies out of doors, with the Flyer (grav) skill: 55 metres to a Minor Action, over anything. Rocks and crates are no cover from somebody up there,
        and there is none up there either. The faster either flies, the harder both are to hit. The kit on this page is
        what they fight with in a boarding fought out on foot, and in practice (Sensors, Combat training, On foot).</li>
      </ul>`,
  },
  {
    id: "money", title: "The money: Admin", html: `
      <ul>
        <li><b>Accounts</b> shows the ship's account and how it has moved, and the side panel what is due now and
        next, with the ship herself below where her design has a model (Engineering shows her too): drag to turn
        her, the wheel to zoom, a double-click to go back. Deposit or withdraw money for anything that happens outside the game.</li>
        <li>Salaries, maintenance and the mortgage are paid automatically as they fall due, if the account can cover
        them. Settings turns that off, to pay each by hand. Each pay day the crew put a fifth of their pay by, added
        to their mustering-out cash on their record; it comes out of the salary, not on top of it.</li>
        <li><b>The mortgage:</b> pay what is due, or pay it off. Miss payments and the bank flags the ship,
        then makes a final demand. Ignore that and the bank takes her at any class A or B starport, where she lies, and
        its tracers hunt her everywhere else. A ship behind with her payments can be refinanced at a class A or B starport, once a year: what is
        owed and a 2% charge go on the loan, and the payments drop by a quarter.</li>
        <li><b>The crew's benefits:</b> their mustering-out ship shares can count against the mortgage, and their cash
        can be pooled into the account (Settings). They take their part with them when they leave. Shares are never
        paid out by a yard or a bank: when a ship is traded in or sold, they go on to the next ship, and if the old
        one fetches less than is owed on her and they paid of her, the account makes up the difference.</li>
      </ul>`,
  },
  {
    id: "weapons", title: "Ships and fights: Sensors", html: `
      <ul>
        <li>The chair goes to a sensor operator, else someone trained in Electronics (sensors) with no console of
        their own, else a gunner. The sensor checks are made by the best at Electronics (sensors), wherever they
        sit.</li>
        <li>The right-hand panel and the strip along the bottom follow the tab.</li>
        <li><b>Local:</b> the plot of the ships round you, out to 300,000 km. Click one for what the sensors know of
        her, along the bottom. What can be done with her is at the top of the right-hand panel, on this tab and
        Traffic: target her, intercept, close in, break off, hail, order her to heave to or open fire, always in the
        same places and greyed when they can't be used, with the reason beneath. What only some ships offer comes
        after, in orange: a prize, salvage, a lost ship's crew and cargo, a rival to warn off, a hail to answer.
        <b>Repair her</b> opens Engineering. Attacking a lawful ship is piracy (see The law).
        Names in the lists of ships have the colours of the map's dots: the key is on Traffic.
        Ships on the same spot stack up: a click picks a mission's ship first, and each click after picks the next in
        the stack. Check the name in the panel before giving an order.</li>
        <li><b>What the sensors show</b> depends on range and the ship's sensors: close in, a ship's class, tonnage and
        weapons; further out, her rough size and whether she is armed; at the edge, little more than that she is there.
        A densitometer shows how full her hold is, a neural activity scanner how many are aboard. Running dark, the
        radar only listens and sees less. Within 50,000 km the sensor operator tries to make each ship out, once, on
        Electronics (sensors), Average (8+): a success shows her one level clearer, and an Effect of 6+ two levels, with
        her cargo and how many are aboard. A better sensor suite helps, and so does a lit drive. Her stealth counts
        against it. Full detail, her transponder or a hail tells who she is.</li>
        <li><b>Detailed scan</b> tries again, Routine (6+), in 1D × 10 minutes. A success shows her class, weapons and
        name at any range, for as long as she is about, and an Effect of 6+ her cargo and crew too. If it fails, scan
        her again.</li>
        <li><b>Transponder:</b> switch it off to run dark. The transponder no longer names the ship, but witnesses may still
        work out who she is (see The law), and no starport will clear her to dock or land.</li>
        <li><b>Lie in wait</b> holds the ship where she is until a ship comes in range, or for up to six hours, a day or a week. In a body's jump shadow she keeps her place by the nearest such body as it moves on its orbit; clear of every shadow, she holds a fixed point. <b>Stop waiting</b> (here, or Stop on the bridge HUD) ends it where the clock has got to.</li>
        <li><b>Planet:</b> the world the ship is at (or the moon, or the gas giant): its map as PlanetHex draws it,
        what it is like, its profile digit by digit, and for a main world its starport, law and trade.</li>
        <li><b>Belt:</b> there only while the ship is at an asteroid belt: its sites, the scan and the mining (see
        Prospecting and mining).</li>
        <li><b>Detailed scan:</b> on the Planet tab, within 50,000 km of a world but not landed. The sensor operator
        takes 10 to 60 minutes, which can be fast-forwarded. If it works, the world's settlements appear on its map
        and in the list on the right; click one to zoom to it, and <b>Land near it</b> marks a landing site there. It
        also shows notes written on the world in PlanetHex. A scan holds for 28 days; if it fails, try again. While
        one holds, <b>Scan again</b> repeats it, and one that fails leaves the scan before standing. Each scan counts
        the system's bodies scanned and those left: a world or moon only once scanned closely enough to show a corsair
        base (Effect 4+), a gas giant, belt or station by any scan that works. Piloting's map marks each body scanned
        with a dashed violet ring, and the Planet tab's list gives the date: green if scanned closely enough to show a
        corsair base, amber if not.</li>
        <li><b>Raiding a corsair base:</b> land on the field of a base you have found and press <b>Raid the corsair base</b> at Piloting. If
        they are already our enemies, Piloting offers a landing to raid it, and they are ready for us. If they take us for a customer, we can slip off the ship:
        click where to go, with no turns until somebody sees us (their Recon against our Stealth) or we strike. Most of them will
        be unarmed or asleep. Pick one person to go ahead, or everyone. Take the power plant on the lower level and hold it for three rounds, or beat them all, and the base is ours: stolen goods,
        cash, arms for the locker, the bounty on whoever gives up, and sometimes captives to free. Whoever doesn't get back aboard is lost unless we win. Their ships come 1D hours
        after the alarm, to kill us if any of theirs died and they know who did it, and the corsairs think 4 less of us, won or lost, unless we were never seen and only robbed them. Those in the base are about a match for those of us who fight on foot when we first raid them, and the page before you go says how strong. It says which ships the base has too, and how strong they are beside ours: up to one and a half times. They come 1D hours after the alarm; Piloting shows how long is left. On our way to somewhere else by then, we aren't caught, and loading can be stopped to go sooner. A base we take stands empty for 2D+6 weeks: no market, yard or work there until others move in.
        Where there is no air, everyone who goes needs a sealed suit. On a Size 0 world there is no gravity: a blow, a throw, or a gun without the Zero-G trait may miss and set them spinning.</li>
        <li><b>The ship's sensors, for those on foot:</b> as people go in on a raid, a job or a boarding, the best sensor operator left aboard scans the place, once: Electronics (sensors) 6+. What it shows lasts the whole fight. A <b>diamond</b>
        is somebody the sensors show whom nobody of ours can see, where they are now. Any ship's sensors show people out of doors. Improved or Advanced ones also lay out the plan indoors; without that, the map shows only what your people have seen, and fills in as they go. Advanced ones show people through walls: each of them
        from within a kilometre (a corsair base's field, a boarding, a station), and from farther off only which rooms have somebody in them, marked with a red trace. Nothing under the ground shows. A good roll shows more and a failure less. Nobody can be shot at until one of ours sees them. When we are boarded,
        our own cameras show anyone in the corridors, the hold and the common areas.</li>
        <li><b>What they leave:</b> once a place is ours their arms go to the locker. Each suit of armour has to have come through the
          fight: 2D, half the damage its owner took or more. A weapon needs only a quarter of it. Somebody stunned, taken down quietly or who gave up
          unhurt leaves theirs as good as new.</li>
        <li><b>Bodies:</b> any of theirs who finds one raises the alarm. While we sneak, the Bodies buttons send somebody to
          take hold of one. Then click where to drag it, at half speed. In turns, while some of theirs still haven't noticed,
          somebody beside a body has <b>Drag</b>, a Minor Action. Attacking lets go of it.</li>
        <li><b>Taking out a guard quietly:</b> on a raid or a job on foot, get somebody beside a guard who hasn't noticed us. <b>Take down</b> then offers a blow or a grab, with the chance of its working
        at once, and a shot from any distance with a stunner or a gun with a suppressor. If the guard drops, nobody else knows. If not, only that guard does: ours nearby usually act first, and then the guard spends
        a turn calling for help. Guards, soldiers, marines, elite troops and corsairs have radios and tell everyone at once; the rest can only shout, to 30 metres. A guard held in a grapple can't call. An ordinary gunshot
        tells the whole place; a blow, a struggle or a quiet shot only those within 9 metres with no shut door between, or who can see it.
        Where it is strongly guarded, those on duty also answer a radio check every 15 minutes, or 10 at a fortress, and one who can't gives the alarm. You aren't told when the next is until you see one of them answer.
        <b>Wait</b>, while we sneak, lets a minute go by, or less if somebody comes in sight or a check is heard.
        <b>Strike first</b> is for attacking everybody at once.</li>
        <li><b>A leader wanted alive:</b> on a raid that pays more for one, ours left to themselves leave the leader till last, then
          use a stunner or run up and grapple them. Your own orders are carried out as given.</li>
        <li><b>Corsair bases:</b> a scan with Effect 4+ finds a corsair base hidden on that body, if there is one (the
        book has them at class D, E and X ports). One that works with less says it was too rough to show a base,
        whether there is one or not. A base rumour reads "searched: none found" once every world and moon in its
        system has had a scan of Effect 4+. Pirates in our hands after a fight within 2 parsecs of a base we haven't
        found may give its system away (1D 4+). A found base stays on the map, and Piloting offers to land at it, a
        Routine (6+) landing. It has unrefined fuel, a repair yard and a black market, and no law (see The law).</li>
        <li><b>Traffic</b> lists the ships coming and going in the system. <b>Observation port</b> shows your
        ship from above and behind, with what is round her: drag to go round her, the wheel zooms, double-click goes
        back behind and above.</li>
        <li><b>In a fight</b> the clock holds, and each round you choose the crew's actions: manoeuvre, fire, react to
        incoming fire, repair, board, run or jump out. <b>Jump out</b> sits with Surrender, there all through the fight
        once a jump is plotted, and is the engineer's action in the Actions step; under way, the ship stops where she is
        and jumps from there. The marines board, or the marines and the gunners who can fight,
        who add to the numbers; with no marines, everyone who can fight goes and the posts they leave pass to whoever
        stays until they're back. Anyone across who was at a gun, a marine too, leaves it firing at DM−2. The guns go to
        the gunners first, then to the marines and the crew with no post of their own in a fight (those with Gunner
        first), then to the rest of those; the pilots, engineers, captain and sensor operator stay at their posts. A
        marine at a gun isn't on duty as a marine: with none on duty, we are boarded at DM−2. The crew list shows a
        shield by each marine on duty, greyed for one at a gun. A boarding party can be wounded or killed, and any left aboard
        the other ship when we jump, she gets away or she blows apart are lost. The fighting aboard costs her hull,
        and can wreck her: then it goes on in the dark until it's settled, and the boarders come back. The fight aboard is
        rolled on the book's table as it begins, and each round says how it is going and where; a strip of her
        compartments (or ours, when we're boarded) shows how far it has got, and wounds come as the rounds go.
        <b>Fight it out on foot</b>, offered as a boarding begins, theirs or ours, puts the fight on her deck (or ours) in place of the table: pick
        who goes, then play it as in Combat training. The fight between the ships waits. Whoever holds the bridge at the end of a round with none of
        the other side there able to stop them has the ship. Wounds and deaths are real. <b>Call them back</b> sends ours to the way they came in, and
        anyone who doesn't get back is lost, killed or captured. <b>Give in</b>, when we are boarded, gives up the ship. <b>Leave them to it</b> says how things stand, then has
        ours fight for themselves until you press <b>Give the orders</b>, and <b>Skip to the end</b> works out the rest at once. Go on without it and the table settles things as usual. Pull the
        boarders back brings them home and casts off, giving the fight up. If their ship is destroyed or leaves the
        fight while her boarders are aboard us, they give themselves up. An ion cannon does no harm to her hull: each
        hit drains her Power until she has taken her next actions (D3 rounds on Effect 6+). Her crew halve the power to
        life support and the like, and put what is left into the guns while she fights, the drive while she runs; a
        shot aimed at her drive or her weapons drains that first. Hits that land together add up, so more ion cannons stop bigger ships. Dead in space from the drain alone,
        a merchant decides whether to yield (8+, DM+2) and anyone else whether to surrender (10+), once for each ion hit;
        alongside her, boarding takes only Pilot 6+. When it ends, stand down to see what
        came of it. Boarding a job's ship that struck to us, you choose there: loot her (her cargo and safe, as stolen
        goods), or take only what the job wants. A hijack takes her whole; cargo left aboard her is paid for at a quarter of its worth when she's handed in. A ship destroyed leaves a wreck to salvage; one that strikes, or is crippled and her crew surrender, is a prize: the bounty
        on each of her crew (half of it if she is destroyed) and the cash in her safe at once, and two of our crew (never our last pilot) sail her to any starport, naval base or scout base (not a
        corsair base), where she is condemned for 5% of her value new and of her cargo's, so taking her pays better. She stays on
        the sensors where the fight ended: pick her at Sensors and, alongside her, salvage her, take her or let her go. She
        waits while you are within 50,000 km; go further and she leaves within hours, or is helped away in a few days. A ship
        that gives in to pirates loses what cargo their holds will carry, but not goods in hidden compartments they
        fail to find, and the cash aboard: Cr10,000 of petty cash and Cr1,000 for each of those aboard. The ship's
        account is out of their reach. Pirates would sooner be aboard than shoot: one with more Thrust than you comes alongside and
        clamps on, whatever state your hull is in, and fires only to keep your guns quiet on the way. One no faster has to stop your drive first, and some
        carry an ion cannon for it, which drains your power for a round and leaves no mark. A quick ship may meet a quicker one with every bunk full of boarders.
        Marines aboard, not at a gun, are worth DM+2 when they come. If you want them aboard, choose <b>Cut the drive and wait for them</b>, as they hail you or in the Manoeuvre step: our best at Deception
        rolls 8+ (DM−2 if we have fired on them), and if they believe we are giving in they hold their fire and come alongside, once a fight. Fight that boarding out on foot, and you put everybody where you want them before they come aboard. Firing gives it away. Pirates are at their worst within 2 parsecs of a corsair base
        and in Amber and Red zones: more Corsairs, bigger packs and more veteran crews. They size you up first,
        and mostly leave a ship twice their strength alone, though now and then they come for her in strength: a heavy ship and
        her consorts, or a pack of three or four Corsairs or corvettes. A rich cargo draws them too. Leave a class A or B starport
        with goods worth stealing aboard and word may get out: pirates wait for you on the way out, or where you next come out
        of Jump Space. What counts is the dearest 100 t aboard, against how strong your ship is: about Cr1M on a Free Trader, Cr2.5M on a
        Corsair, Cr3.5M on a Type CT Cargo Carrier, Cr5.2M on a Patrol Corvette. Goods in hidden compartments count, though pirates
        may never find them. The more it is worth the likelier, and likelier near a corsair base. A small ship is
        outgunned by those who come, and a warship meets less than her match. Half the time somebody in port tells you that you have
        been asked about (Comms shows it): buy no more and they may not come, or go with more guns or an escort. What you bought there can't be sold back there for a month. A renowned pirate we were hired to stop counts once she is destroyed, or once our
        prize crew are aboard her. Looting a prize takes 1D hours.
        <b>Last fight</b> keeps the most recent fight's log.</li>
        <li><b>Combat training</b> sets up a practice fight of your choosing, and shows how ready the ship is to
        fight. Nothing that happens in it counts. <b>On foot</b> fights it out on a ship's deck, or in one of twenty-two other places
        (laboratories, a mall, homes, offices, a secret base, an estate, a compound, a prison, ruins, research stations, a space station, and highports and downports of each class), seen from above: pick the
        place, what you are after, who the enemy are and who of ours goes. Click a square to walk there or an enemy to
        make them the target, and use the buttons for the rest. You see only what your people can see, and the plan fills in as they see it: click a door, or the first square past it, to look beyond. Somebody in a doorway, or beside it along the wall, can open or shut the door: from beside it, most of the room beyond can't see them. Your own ship is all known from the start. <b>Key</b> says what the symbols are. The wheel or the <b>Zoom</b> slider zooms, here and in 3D.
        <b>3D view</b> shows the same fight in 3D, with everybody as themselves: drag to move over the deck, right-drag (or Shift and drag) to turn. <b>Wall height</b> lowers the walls to see over them, or raises them. <b>From above</b> goes back, and it opens next time as you left it.
        Point at a square to see the way there, how many actions it takes and what cover it gives; each enemy in sight has the chance of hitting them by their mark. With a grenade picked to throw, the squares it would reach are shown, and Esc puts it away. <b>Close-ups</b> brings the camera in on shots that tell.
        Everybody acts in Initiative order, ours and theirs alike: <b>Turn order</b> lists ours and any enemy in sight that way, those who have been this round dimmed, and marks who of ours has a heavy weapon (a gun), a medikit (a cross) or a grav belt (an arrow). <b>Wait</b>, at any point in somebody's turn, puts them last in the round with whatever actions they have left. <b>Cover</b> keeps their Significant Action and ends their turn: until their next one, they fire once at the first enemy to come into sight. That enemy is shown for a moment before the shot is rolled. A stunned enemy can be taken
        prisoner by whoever is beside them. They have a leader and a breaking point: as their losses mount
        they fall back, run or give up. The game waits until the practice is ended.</li>
      </ul>`,
  },
  {
    id: "law", title: "The law", html: `
      <p><b>Banned goods.</b> Each world's Law Level sets what can't be carried or sold openly there, and how closely
      its port and patrols look. Each starport keeps its own, often lower, and some have no police at all; Piloting
      shows it. Searches seize what is banned, and the crew go before the world's court. An independent world with
      nobody living on it has no law of its own.</p>
      <p><b>Piracy.</b> Attacking a lawful ship is piracy, once it is known: she survives to report it, her distress
      call gets out, or other ships see. Each power keeps its own record on the ship. The Imperium keeps one for all
      its worlds, and so do the Sword Worlds, the Darrian Confederation and the Zhodani Consulate; any other state
      keeps one, and each independent or client world its own. A crime goes on the record of the power whose space it
      was done in, and the record stays with the ship, not the crew. An extradition request, with any bounty and
      agents, names the crew: it follows them to another ship, and they can be arrested on it there.</p>
      <ul>
        <li><b>A Warning</b> comes of an attack by a ship they can name: her transponder was on, or somebody
        worked out who she was. Its
        starports and naval bases arrest her, unless the crew talk their way past, and its patrols come to arrest her
        in its space. Hunters sent after us are the law wherever we are wanted, by a Warning or an extradition request
        that reaches there.</li>
        <li><b>An Advisory</b> comes of one made running dark, when nobody worked out who she was: they have only a
        description. It makes the police
        checks on approach and the searches harder. Hunters with only an Advisory may inspect us: they roll Electronics
        (sensors), 8+ with DM+2 to −2 for how good the description is, and more than our sensor operator's jamming roll,
        and look for goods stolen in that attack. If either fits, they arrest us (at PRI 14 they take no prisoners: they
        cast off and open fire at Close); if not, they let us go. Only goods they find prove the case; anything hidden
        that they miss doesn't. Whoever fires first is in the wrong. A ship built for piracy (a corsair, or one with a breaching tube,
        a grappling arm, barbettes or bays) is on one everywhere.</li>
        <li><b>Running dark</b>, witnesses have to work out who we are. The ship attacked rolls as the fight begins, and
        the best placed of the ships within 50,000 km as it ends (not pirates, and not ships berthed at a port; a
        highport's traffic control watches as one more): Electronics (sensors), 8+ and more than our sensor
        operator's jamming roll. Being close helps them. Our stealth, sensor suite and operator count against them.
        Switching the transponder back on within 50,000 km of a ship we robbed running dark tells her who we are: the
        attack goes on the Warning, unless her crew were paid or frightened into silence.</li>
        <li><b>Her call for help</b> goes out once, when we order her to heave to or open fire: Electronics (comms), 8+
        and more than our jamming, made by the best aboard at Electronics (comms). The fight's log shows both rolls. Once the call is out, destroying her or paying off
        her crew won't keep the attack quiet.</li>
        <li><b>Our call for help</b> goes out as pirates or other raiders come for us: our best at Electronics (comms), 8+
        and more than their jamming. Nobody comes in time, but once it's out they lose a little of their nerve: they
        break off with a tenth more of their hull left, and have DM+1 to surrender when stopped by ion guns.</li>
        <li><b>The response</b> to each known attack can bring bounties, agents, and warships sent to hunt the ship.
        The power's Piracy Response Indicator (PRI) makes each response worse, and fades with time.
        Rob ships in one area for long and it answers sooner: the PRI counts as at least 1 for each ship attacked within 3
        parsecs in the last 26 weeks, up to 3, whether anybody was hurt or reported it or not. Taking only the cargo of a
        ship that gives in is the mildest there is (DM−4); stealing the ship herself is DM+2, however politely it was
        done, unless a letter of marque covers it. The PRI stops at 14, and
        while it is there that power's hunters have given up on taking us alive: once sure who we are they open fire,
        with no hail and no surrender. Ports still arrest us. One attack can add up to 6 to it, so the log warns from
        PRI 8 that the next could take it to 14, and the Law tab says how close it is. Beat its ships, and
        it sends heavier ones: one beaten, escorts and a mercenary cruiser; three, frigates and battle cruisers; five, a
        light cruiser. The count falls by 1 every 2D months without another of its ships beaten; Admin's Law tab
        says when. After a fight with hunters, no others can find us for a day.</li>
        <li><b>Extradition:</b> the world where it happened can ask its neighbours to hand the crew over. A world of
        another power with a treaty then arrests us on arrival; so do the power's own worlds in reach, if we have moved
        to a ship with no Warning on her.</li>
        <li><b>Our name as pirates</b> comes of how we treat our victims. A gentlemanly name softens the response and
        makes merchants likelier to heave to; a violent one does the opposite. An attack worse than our name moves it
        most of the way there; a better one moves it back only a little. Each step holds 90 days once reached, then it
        fades a point every 90 days; the log says when it changes.</li>
      </ul>
      <p><b>Clearing the record.</b></p>
      <ul>
        <li><b>The court:</b> surrender, or be arrested, and the case is heard. Whatever the sentence, it
        settles the attack it tried; once no attack they can name is left, the Warning, the extradition request and the
        hunters go. With other attacks still on record only the hunters who brought us in go home. The PRI and any
        Advisory stay. The court goes by the Law Level where the crime was done. With nobody
        left to testify, and nobody who knew us having told of it, the case isn't proven (DM−4).</li>
        <li><b>A bought official</b> at a starport, found through a black-market contact (Comms, Contacts), can take
        the local power's Warning or Advisory off its lists, for a price and a Persuade check. Or the port police can
        be paid to wave the ship through there for three months.</li>
        <li><b>A corsair base's forger</b>, landed at a found base, reworks the record with any power within 2 parsecs
        of the base, a power at a time: the Warning, the Advisory, the extradition request and the hunters. It is certain and takes 1D days,
        but costs five times as much. The PRI stays. Find it on Admin's Law tab or Comms' Contacts. You pay at once and
        needn't wait: the record changes when the work is done, unless an attack in that power's space goes on the
        record meanwhile, when it comes to nothing and the money is gone.</li>
        <li><b>The corsairs' view of us</b> is one standing with all their bases, shown on Admin's Law tab and at a base
        on Comms' Contacts. A job done for them is +2, a stolen ship sold to them +2, stolen goods sold to them +1
        (once in four weeks), and a Warning out on us +2 while it lasts. A fight won against pirates is −1, and a job
        done against them −2. It runs from −10 to +10 and fades a point every 90 days. From +5 we are well liked: 1.5%
        for a stolen ship, not 1%, and DM+2 asking round at their bases. From −3 we are disliked: Cr5,000 for each 100 tons
        of the ship to land, and no work. From −8 we are hated: no landing, and a base we have found sends its ships
        out for us.</li>
        <li>The crew of a ship that yields can be paid off or threatened into keeping quiet, from the fight's
        outcome.</li>
      </ul>
      <p><b>Letters of marque.</b> The great powers grant them against their rivals, asked for at a naval base
      of the power (Comms, Contacts): Cr500,000, paid whether or not it is granted, and the answer in 1D days. A
      letter covers attacks on the enemy's ships in the enemy's space, with the transponder on. The enemy still calls
      it piracy, but a merchant that strikes, or an enemy patrol ship crippled or boarded, can be taken as a prize with
      two of our crew aboard her, or looted, from her Sensors panel alongside her. Goods looted under the letter are ours to sell anywhere, not stolen. The power's prize court, at its class A or B starports, pays 2% of her value new
      and of her cargo's once it has sat: 1D days, rolled again at a naval or scout base and again for each level of
      your standing with the power, the lowest roll taken. The cash in her safe is ours when she is taken. A merchant robbed with no letter can be taken whole
      too, as long as she can still fly: only a corsair base buys her, for 1% of her value (1.5% if the corsairs like us), and if
      a court has the crew first she goes back to her owners.</p>
      <p><b>The courts.</b> With a case waiting there's no trading or fuelling until it is heard. An Advocate aboard helps. Sentences are kept to fines and exile; turn off Lenient courts in
      Settings for the book's own, prison and death among them.</p>
      <p><b>Admin's Law tab</b> shows all of this: our name, each power's record, cases and arrangements at ports,
      letters of marque and prizes, and the corsair bases known, nearest first. Piloting's starport details show the
      watch lists here.</p>`,
  },
  {
    id: "settings", title: "Settings", html: `
      <p><b>Preferences:</b> graphics, the bridge layout, how the crew are shown, the Jump Space style, fast-forwarding
      trips and jumps, sound and how loud it is, the terminal window, automatic payments, pooling the crew's benefits, encumbrance, lenient courts, and
      whether the notices show the dice, and checking for a new version. A new game starts at medium graphics, with bills paid automatically and
      lenient courts.</p>
      <p><b>The game:</b> save, load or start a game, and change the ship and its quirks, the date and place, and the
      money. <b>About</b> says what the game is, with links to the project and its sister apps.</p>
      <p><b>Sectors.</b> The first time it runs, the game asks which published sector to play in and fetches it from
      travellermap.com, or takes a PlanetHex file of your own. <b>Whole galaxy</b>, ticked to begin with, adds the
      eight sectors round it, and more as the ship travels: a jump into a new sector fetches its neighbours on the way.
      The game tab's Where section has the rest:</p>
      <ul>
        <li><b>Import from Traveller Map</b> picks another sector; <b>Sector from a PlanetHex file</b> uses one of your
        own.</li>
        <li><b>A sector of your own</b> puts a PlanetHex file in place of one of travellermap.com's sectors and leaves
        the rest of the galaxy. Foreven, for one, is left for players to make: import it into PlanetHex, keep its
        stars, and roll or write the worlds.</li>
        <li><b>Refresh fetched sectors</b> fetches them again in place; <b>Forget fetched sectors</b> throws them away
        to fetch afresh. Either puts travellermap.com's back in place of your own.</li>
        <li><b>Open PlanetHex</b> opens it in your browser, to work on the sector's worlds. Notes saved there show
        after a detailed scan.</li>
      </ul>
      <p>If a new map has no world where the ship is, she is put by the nearest one, and Where can move her.</p>
      <p><b>New versions.</b> At start-up the game asks GitHub for its latest release. If there is a newer one, the
      HUD says so, with <b>Release notes</b> and the download for your copy: the installer (close the game, then run
      it) or the portable <code>.exe</code> (use it in place of this one). Your save is kept either way. &#x2715; puts
      the notice away until the next start, and <b>Check for a new version at start-up</b> stops the asking.</p>`,
  },
  {
    id: "keys", title: "Keys", html: `
      <ul>
        <li><b>1</b> to <b>6</b>: Astrogation, Piloting, Comms, Sensors, Engineering, Admin. <b>0</b> (in the terminal):
        Settings.</li>
        <li><b>P</b>: pause or carry on. <b>F</b>: fast-forward what comes next, or stop the fast-forward.
        <b>Esc</b>: close the terminal over the bridge.</li>
        <li>On the bridge: <b>Q</b> graphics quality, <b>C</b> crew, <b>J</b> Jump Space styles, <b>H</b> frame rate,
        <b>F11</b> full screen.</li>
        <li>On Piloting's map: <b>S</b> the ship, <b>A</b> the whole system.</li>
        <li>In a fight on foot: <b>N</b> next target, <b>S</b> shoot or strike, <b>B</b> burst, <b>A</b> aim, <b>T</b> strike, <b>R</b> reload,
        <b>C</b> stand up, <b>X</b> lie down, <b>E</b> end the turn, <b>V</b> change the view.</li>
      </ul>`,
  },
];

/** The guide for the Help tab, a section after another. */
export function helpHtml(): string {
  return HELP.map((s, i) => `<section class="help" id="help-${s.id}"><h3${i ? "" : ` class="top"`}>${s.title}</h3>${s.html}</section>`).join("");
}

/** The contents, for the side panel: each section's title, to jump to it. */
export function helpContents(): string {
  return `<h3>How to play</h3><ol class="help-contents">${HELP.map((s) => `<li><a href="#" data-help="${s.id}">${s.title}</a></li>`).join("")}</ol>`;
}
