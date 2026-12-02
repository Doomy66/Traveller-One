/**
 * Admin's Help tab: how to play. What the game has and how to use it, station by station, in plain words; no tables
 * of figures (the screens and their "How this works" folds give those). A station named in the text ("at Piloting")
 * becomes a link to it (main.ts linkStations).
 */

/** The guide's sections: an id for the contents list, a title, and what it says. */
export const HELP: readonly { id: string; title: string; html: string }[] = [
  {
    id: "start", title: "Getting started", html: `
      <p>You run a small merchant ship and its crew in the Spinward Marches, by the Mongoose Traveller rules. The ship
      comes with a mortgage, and every four weeks there are salaries, maintenance and a mortgage payment to meet. Make
      the ship pay its way: carry cargo, freight, mail and passengers between the stars, and decide how honest to be
      about it.</p>
      <p>There are two windows. The <b>bridge</b> is the 3D view: the crew at their consoles, the view outside and a
      notice panel at the top right. The <b>terminal</b> holds a screen for each station. Click a console on the
      bridge, or press its number, to open its screen.</p>
      <p>The clock runs in real time. Press <b>P</b>, or the Pause button at the top of the terminal, to stop it.</p>
      <p><b>Fast-forward</b> saves waiting. Anything that takes time shows in the notice panel on the bridge with a
      fast-forward button (&#x23E9;): a trip under way, a jump, and work such as refuelling, repairs, plotting a jump,
      loading cargo or the fuel processor refining. Press the button, or <b>F</b> in either window, and it plays out in
      a few seconds: a trip or a piece of work in about four, docking, landing or lifting off in about twenty, a jump
      in about fifteen. Settings has <b>Fast-forward manoeuvres</b> to do it for every trip as it starts, and <b>Skip through jump
      space</b> for every jump. The clock moves on by the whole time, so
      bills fall due and things happen on the way just as they would have. Press <b>F</b> again, or the stop button
      that takes the fast-forward's place, to go back to real time. In a fight the clock is held and there is
      nothing to fast-forward.</p>
      <p>A new game is set up before it starts: the sector, then the ship's name and design, the date, where she
      starts and the money in the account; the crew are rolled up to fly her. To save or load a game, or start a new
      one (the same setup again), open Settings and its tab The game.</p>`,
  },
  {
    id: "bridge", title: "The bridge", html: `
      <ul>
        <li>Drag to look round. Click a console, or press <b>1</b> to <b>6</b>, to open that station. <b>Esc</b>
        closes the terminal when it opens over the bridge, and <b>F11</b> goes full screen.</li>
        <li>The notice panel shows where the ship is, the date and time, and what is going on: a trip under way, a
        fight, an encounter, and salaries, maintenance or a mortgage payment due that the account can't cover (each
        with its own Pay button; they are paid as they fall due otherwise), with a warning two weeks before the annual
        overhaul. "See Sensors" and the like open that station, and the fast-forward buttons (&#x23E9;) play out what is
        under way (see Getting started).</li>
        <li>What the crew's checks came to shows under it, with the dice and DMs (Settings can show just the outcome);
        &#x2715; puts it away. Everything is kept in the ship's log (Admin).</li>
        <li>If a crew member is killed, a notice comes up on the bridge: who, at what post, how, when and where, and
        what followed.</li>
        <li>A red alert means a fight. A yellow alert means the transponder is off and the ship is running dark.</li>
        <li><b>Q</b> changes the graphics quality, <b>C</b> how the crew are shown, <b>J</b> shows the Jump Space
        styles in turn, and <b>H</b> shows the frame rate. The layout of the bridge and the graphics are in Settings.</li>
      </ul>`,
  },
  {
    id: "piloting", title: "Getting about: Piloting", html: `
      <p>Piloting shows the star system. Click a world, moon, gas giant or the highport to go there: into orbit, to
      land at its starport, or to dock at the highport. Only a streamlined ship can land where there is air.
      Landing and docking are Pilot checks: a bad landing at a port costs a hull point, and one in the wild can do far worse. The wheel or the Zoom slider at
      the top right zooms the map (Astrogation's star map has one too).</p>
      <p>A world with a naval or scout base has it as a station of its own, further out than the highport: red on the
      map for the navy, amber for the scouts. They are restricted. The ship can dock at a naval base if someone aboard
      served in the Navy or the Marines, at a scout base if someone served in the Scouts, and at either with a letter of
      marque from that world's power; otherwise the button says why not. A base is not the starport: no market, freight,
      passengers, bank, hiring or shipyard there, and no berthing fee. From orbit round the world the bridge shows
      the highport and the bases off in the distance; docked at one, that one is close by.</p>
      <p>At a base: refined fuel at the starport's price (Engineering). A naval base fits navy-surplus weapons, turrets
      and barbettes at three quarters of the yard's price (Engineering, Refits), and its hospital treats the wounded as
      a class A starport does while someone aboard served in the Navy or the Marines. Ask round there (Broker,
      Contacts): DM+2 at a scout base, and at a naval base with ex-Navy aboard. A scout base's patrons have survey
      contracts; a naval base's are Naval Intelligence: a sealed dispatch to another naval base, a quiet cargo
      (contraband if it is found, and they will deny it), reconnaissance of a world (a Detailed Scan), or finding a
      corsair base they suspect. They pay half as much again, and a job let down (late, or the cargo lost) closes that
      power's naval bases to the ship for 84 days. A naval base in a system makes its starport's security tighter, and
      docking at the base itself can bring an inspection by the Navy, who search the ship as customs would.</p>
      <ul>
        <li><b>Before a jump</b>, travel clear of the jump shadows: the button says how far out that is.</li>
        <li><b>Land anywhere:</b> on Sensors' Planet tab, click the map to mark a landing site, or after a detailed scan
        press <b>Land near it</b> by one of the world's settlements. The right panel says what
        the ground is there and how hard the landing is: Average (8+) on flat ground or water, Difficult (10+) on rough
        ground (20-50% slopes), Very Difficult (12+) on steeper ground. Piloting then has "Land at the marked site". The
        check's Effect plus 2D goes on the Companion's Wilderness Landing table: a low result tilts the ship (harder to
        lift off), hurts the crew, or crashes her, holed and stuck until dug free. From orbit or lower (not landed),
        <b>Search for a safe site</b> has the sensor operator look for firm ground near the mark: a Difficult (10+)
        Electronics (sensors) check taking 2D &times; 10 minutes, DM-2 for each search already made round the same mark
        (a new mark starts afresh). If one is found, the landing is an ordinary Routine (6+) one. There is no port in the
        wilds: no trade, fuel or crew there. Landed by a settlement, its town stands beyond the ship, and the Planet map
        shows where she is.</li>
        <li><b>Fuel from the wild:</b> with fuel scoops, go into orbit round a gas giant to skim it, in the Deep (quickest,
        Pilot DM-2), the Shallows (twice as long, DM-1) or the Extreme Shallows (ten times as long, no DM). Each layer
        crossed, down and back up, is a Pilot check; a ship bounced back can take hull damage, more the deeper she was
        going. On a world or moon with water or ice and no good port, "Wild refuelling: land on" sets down in the
        wilds to pump water aboard. It is with the other actions on the right for the world or moon the ship is at (or the
        main world); click a body on the map to see why it can't be done there. Once landed, the pumping can be started
        at Piloting or Engineering. Both give unrefined fuel.</li>
        <li><b>Other ships</b> show on the map. Click one to chase it. A ship that hails you is answered here, at
        Piloting; a fight is played at Sensors.</li>
        <li><b>Coming in to a starport</b>, traffic control may hold you off or call a customs inspection. Until customs (or a police
        search) is done the ship can't leave and nothing comes off her: no goods sold, no freight, mail or passengers
        delivered, nothing stowed in or brought out of hidden compartments. Refuelling, hiring and asking round carry on.
        What a search turns up, and anything seized, is known when it is over.</li>
        <li><b>Encounters</b> (a distress call, a wreck to salvage) and a court hearing wait at the top of Piloting
        for your answer.</li>
        <li>The find box at the bottom shows another system's map, to look at but not to fly to. On the map, <b>S</b>
        centres on the ship and <b>A</b> shows the whole system; right-drag or Shift-drag turns and tilts it.</li>
      </ul>`,
  },
  {
    id: "jump", title: "Jumping: Astrogation", html: `
      <p>Astrogation shows the sector. Click a system, or find one by name, and the course appears: the fewest jumps
      the drive and the fuel allow, refuelling on the way where it can. Each stop opens to show its world, and what
      fuel there is: refined, unrefined, wild refuelling or a gas giant. The buttons at the top right colour the map by
      star, population, trade or Law Level; Political colours each system by who holds it and sizes it by population.</p>
      <ol>
        <li>Pick where in the next system to arrive under "Arrive at": the main world, a moon or a gas giant. "Fuel
        there" says what you can get at that body, and where else in the system there is fuel (a gas giant needs fuel
        scoops to skim).</li>
        <li><b>Plot the jump.</b> The astrogator makes an Astrogation check, which takes up to an hour. A good plot
        helps the jump that follows.</li>
        <li><b>Jump</b>, once clear of the jump shadows and with fuel enough. The engineer makes a check. Fail, and the
        ship may arrive a few days late, far from the target, or misjump. Unrefined fuel makes the jump harder.</li>
      </ol>
      <p>A jump takes a week. It is skipped through in about fifteen seconds; turn off Skip through Jump Space in
      Settings to sit out the week. Freight, mail and passengers are booked one jump at a time.</p>`,
  },
  {
    id: "engineering", title: "The ship: Engineering", html: `
      <ul>
        <li><b>Fuel:</b> buy it here, docked or landed at a starport. Class A and B ports sell refined fuel; C and D
        only unrefined. A fuel processor, if the ship has one, refines what is in the tanks.</li>
        <li><b>Maintenance</b> falls due every four weeks. Skip it and things start to break. A yearly overhaul is due
        at a class A or B shipyard; it keeps the ship in the yard for two weeks.</li>
        <li><b>Faults</b> show here, each with who would repair it and their chances. The engineers repair them with
        spare parts from the hold, or a starport's yard does the work for a price (class A to C everything, D the hull
        only). Buy spare parts here at a starport, or sell spares you don't need back at half the price.</li>
        <li><b>Refits and software:</b> plan a minor refit (weapons, sensors, computer, repair drones, fuel kit,
        accommodation, hidden compartments) and have a class A or B yard fit it. Buy software for the ship's computer
        at a class A or B port. The software list shows each package's bandwidth, so you can see what switching one
        off makes room for.</li>
      </ul>`,
  },
  {
    id: "trade", title: "Making money: Broker", html: `
      <ul>
        <li>The console's chair goes to a steward, administrator, officer or captain, else the best at Broker among
        those with no console of their own (not a gunner or a marine, nor anyone the Admin console takes).</li>
        <li><b>Market:</b> what the supplier here sells and at what price, and what each good should fetch at the
        best markets nearby, or on the way along your plotted route. Pick the tons with the slider; the Buy button
        shows the cost. Your cargo is listed below, with what it would sell for here.</li>
        <li>Goods sell in another market, not where you bought them: they can't be sold at the same world (its
        highport or downport) for a month. Another world or moon in the same system will do.</li>
        <li>Each starport has its own brokers and prices. You can hire a local broker for a better deal, at a cut of
        every deal.</li>
        <li><b>Freight and mail:</b> contracts to the worlds a jump away, paid on delivery. Freight is due within
        three weeks; mail must be taken all or none. Loading takes 10D minutes. Deliver late or dump it, and the
        shippers remember.</li>
        <li><b>Passengers:</b> high and middle passage need a stateroom each and enough stewards; basic passengers
        double up or bed down in the hold; low passengers go in low berths. Boarding them takes 1D hours. Good service
        builds the ship's name with passengers, and late arrivals or poor service cost it.</li>
        <li><b>The starport:</b> some ports have a feature of their own for good (a trade nexus, a freeport, a passenger
        or industrial port, one short of a service...), listed with the port's details. Some have something going on
        for the four-week period (a boom, a traffic surge, a clampdown, piracy in the region...), shown on Broker while
        you are in the system, and sometimes heard of as a rumour. Each changes the goods, freight, passengers, prices
        or security there, as it says.</li>
        <li><b>Shipyard</b> (class A and B ports): buy another ship, trading this one in, or at a class A yard keep this
        one laid up there (as many as you can pay for, one mortgage among them) and take her back or sell her later.</li>
        <li><b>Contacts:</b> on top, ask round the startown for work and rumours (Carouse or Streetwise, 1D hours): a
        rumour, and on a good result a patron with a well-paid job. Rumours are sometimes overheard on arriving, and
        show in gold on the bridge HUD. Market tips are worth DM+4 on that good's price roll at that world for 28 days.
        Below that, send crew to find a black market supplier, or hire a fixer; a contact also knows which officials
        can be bought, and stays 28 days. Below, the black market deals in what is banned here, beside the contraband
        aboard. The right panel lists the contacts, patrons and their jobs (taken where they were met), and rumours: one
        about a system on your route (the course plotted, or the system picked in Astrogation) has its name in green,
        there and on the bridge HUD. With a route, half of a patron's jobs go to a stop on it, named in green too; one
        several jumps off pays a jump at a time and allows ten days a jump.
        Beware: some patrons mean to betray you. Hide contraband in concealed compartments, if the ship has them.</li>
      </ul>`,
  },
  {
    id: "crew", title: "The crew: Admin", html: `
      <ul>
        <li><b>Crew:</b> each post and who holds it. One person can hold several roles. Pick a role-holder to see
        their record. At a starport you can hire for a vacant post, replace someone (a list of applicants appears) or
        let someone go. A character saved from Traveller Char-Gen can join too: Open CharGen, by the Crew heading,
        opens it in your browser.</li>
        <li>Who rolls a check is the best of those holding the post for it, or anyone aboard if nobody does. Who sits
        at which console is set under "Who sits where". Hover a skill in a record to see the characteristic that goes
        with it and its DM.</li>
        <li><b>Law:</b> our name as pirates, and what each power has on the ship: Warnings, Advisories, extradition
        requests, hunters and its PRI. Below, the letters of marque (asked for at a starport of the power; they let you
        take enemy ships as prizes, and a prize court pays for them), and the corsair bases known, nearest first. A
        corsair base ignores the law, and its forger will doctor our record with its own power, for a large fee.</li>
        <li><b>Ship's log:</b> the last 500 entries, every check with its dice.</li>
        <li><b>Ship shares:</b> once the ship is paid off, anyone leaving is paid Cr1,000,000 for each share they hold
        in her. If the account can't pay it, they can't be let go or replaced; if they want to walk off, they stay
        aboard refusing duty, on full pay, until a starport where it can. If someone is killed, their shares go to the
        ship's additional shares (once she's paid off, they simply lapse), and their pooled credits stay in the
        account.</li>
        <li><b>Pay</b> falls due every four weeks. Unpaid crew are unhappy, which makes all their checks harder, and
        they may walk off at the next starport.</li>
        <li><b>Wounds:</b> after a fight or a rough landing, first aid must begin within a minute: the best medic takes the worst hurt, and everyone else able steps in for the rest, so not everyone gets it. The wounded heal day by day, faster with
        medical care at a starport or in the ship's medical bay, if she has one (three patients a bay, the worst hurt first, and DM+1 to surgery there); the badly hurt need surgery.</li>
      </ul>`,
  },
  {
    id: "money", title: "The money: Admin", html: `
      <ul>
        <li><b>Accounts</b> shows the ship's account and how it has moved, with the side panel summing up what is due
        now and next. Deposit or withdraw money for anything that happens outside the game.</li>
        <li><b>The mortgage:</b> pay what is due, pay it all off, or refinance. Miss payments and the bank flags the
        ship, then makes a final demand. Ignore that and its tracers hunt the ship down; found at a starport, she is
        repossessed.</li>
        <li><b>The crew's benefits:</b> their mustering-out ship shares can count against the mortgage, and their
        cash can be pooled into the account (Settings). They take their part with them when they leave.</li>
        <li>Salaries, maintenance and the mortgage are paid automatically as they fall due, when the account can
        cover them. Settings turns that off, to pay each by hand.</li>
      </ul>`,
  },
  {
    id: "weapons", title: "Ships and fights: Sensors", html: `
      <ul>
        <li>The console's chair goes to a sensor operator, else someone trained in Electronics (sensors) with no
        console of their own, else a gunner. The sensor checks are made by the sensor operator, or whoever is best at
        Electronics (sensors), wherever they sit.</li>
        <li>The right-hand panel and the strip along the bottom follow the tab. On Local they show the picked ship's
        reading and the orders you can give her; on Planet, the world's starport and law, and the system's worlds to
        pick from; on Traffic, the system's trade routes, and the ship picked in the list; on Combat training, how ready
        the ship is to fight, and her weapons. <b>Observation port</b> is the view all round the ship: drag to look,
        the wheel zooms, double-click looks ahead.</li>
        <li><b>Planet:</b> the world the ship is at: its map, segmented as PlanetHex draws it (the twenty faces of
        an icosahedron laid flat), with its clouds and its starport marked, what it is like, its profile
        digit by digit, and, for a system's main world, its starport and trade. At a moon, the moon; at a gas giant,
        the giant.</li>
        <li><b>Detailed scan:</b> on the Planet tab, from orbit (or docked at the highport) or further out within 50,000 km of a world, press Detailed scan. Landed, the ship is too close to see the world whole. The sensor
        operator (or whoever is best at Electronics (sensors)) takes 10 to 60 minutes over it, as a ship's task you can
        fast-forward. If it works, the world's settlements appear on its map, named, in PlanetHex's colours (the starport red, settlements teal), and are listed with their
        people on the right. Click one in the list, or a note, and the map goes to it, zoomed in, with a ring round it;
        <b>Land near it</b> marks the ground there as a landing site. A scan with Effect 4+ also finds a hidden
        corsair base, if one is on that body: the book rolls for them at class D, E and X ports. It has unrefined fuel, a
        repair yard and a black market. A found base stays on the
        map for good, and Piloting offers to land at it (or click its diamond on the map to mark it); its landing field
        is a Routine (6+) landing, as at a starport. A scan holds for 28 days; after that it can be made again. If it fails, try again.
        It also shows any notes written on the world in PlanetHex (its points of interest marked as notes), as pale
        dots on the map and listed with what they say; a note is added in PlanetHex and saved into the sector file.</li>
        <li><b>What the sensors show</b> of a ship depends on how far off she is and what sensors the ship has: close in,
        her class, tonnage and weapons; further out, her rough size and whether she is armed; at the edge, little more
        than that she is there and whether her drive is lit. Better sensor suites see more: a densitometer how full her
        hold is, a neural activity scanner how many are aboard. Running dark, the radar only listens and sees less.
        Who she is takes her transponder, a hail, or the sensor operator's check.</li>
        <li><b>Local:</b> the plot of the ships round you out to 300,000 km. Click one for what the sensors know of her, and to
        hail her, demand she heave to, or open fire. Attacking a lawful ship is piracy: the law will want you.</li>
        <li><b>Transponder:</b> switch it off to run dark. Nobody can name the ship, but no starport will clear her to
        dock or land.</li>
        <li><b>Lie in wait</b> holds the ship where she is until a ship comes in range.</li>
        <li><b>Traffic</b> lists the ships coming and going in the system.</li>
        <li><b>In a fight</b> the clock holds, and each round you choose the crew's actions: manoeuvre, fire, react to
        incoming fire, repair, board, run or jump out. When it ends, stand down to see what came of it.</li>
        <li><b>Combat training</b> sets up a practice fight of your choosing. Nothing that happens in it counts.</li>
      </ul>`,
  },
  {
    id: "law", title: "The law", html: `
      <p><b>What is banned</b> depends on the world: each has its own Law Level, which sets what can't be carried or
      sold openly there and how closely the port and its patrols look. Banned goods found in a search are seized, and
      the crew go before that world's court.</p>
      <p><b>Who remembers what you did</b> goes by power, not by world. The Imperium keeps one record for all its
      worlds; so do the Sword Worlds, the Darrian Confederation and the Zhodani Consulate. Any other state keeps its
      own, and each independent or client world keeps its own. A crime belongs to the power whose space it was done
      in. Piracy, once known, puts the ship on that power's watch lists, with bounties and patrols sent to find her,
      mostly in its own space. The world where it happened can also ask its neighbours to hand you over: a world of
      another power within reach, with a treaty, arrests you on arrival for that world's court, and a bad enough
      crime puts a bounty on the crew. Each starport keeps its own Law Level, often below the world's, and some have
      no police at all; Piloting shows it. (A ship built for the trade, a corsair or one with a breaching tube, barbettes or bays, is under suspicion everywhere.) Arrested, the crew go
      before a court, and an Advocate can help. Sentences are kept to fines and exile; turn off Lenient courts in
      Settings for the book's own, prison and death among them.</p>`,
  },
  {
    id: "settings", title: "Settings", html: `
      <p>Graphics, the bridge layout, how the crew are shown, the Jump Space style and skipping it, the terminal
      window, automatic payments, pooling the crew's benefits, the courts and whether the HUD shows the dice are on
      Settings' Preferences tab. A new game starts at medium graphics, with the bills paid automatically and lenient
      courts. About says what the game is, with links to the project and its sister apps. On The game you can change the ship
      and its quirks, the date and place, and the money, or save, load and start a game. Under Where, Open PlanetHex
      opens it in your browser, to work on the sector's worlds (notes you save there show after a detailed scan).
      The first time the game is run without a sector file, it asks which published sector to play in and fetches it
      from travellermap.com, or takes a PlanetHex file of your own (with a button to open PlanetHex to make one). Under Where, Import from Traveller Map picks another, and Sector from a PlanetHex file uses one
      of your own. <b>Whole galaxy</b> is ticked to begin with: the sectors round about join the map too, the eight round the one
      you pick at once, and more as the ship travels: during a jump into a new sector the game fetches the sectors round
      it, quietly, so they're there when she comes out. Refresh fetched sectors, under Where, fetches each kept sector
      again in place, keeping the galaxy, the game and the ship where they are. Forget fetched sectors, under Where,
      throws away every sector kept from travellermap.com, to fetch them afresh. If the new map has no world where the ship is, she is left in empty space by the nearest world it
      has, and you can move her under Where.</p>
      <p><b>A sector of your own.</b> In the whole galaxy, <b>A sector of your own</b> under Where puts a PlanetHex sector
      file in place of one of travellermap.com's, and leaves the rest of the galaxy as it is. Foreven, for one, is left
      for players to make: import it into PlanetHex, keep its stars where they are and roll or write the worlds, or draw
      a different map altogether. If the ship turns out to be somewhere the new sector doesn't have, she is put in orbit
      round the nearest world. Refresh fetched sectors or Forget fetched sectors puts travellermap.com's back.</p>`,
  },
  {
    id: "keys", title: "Keys", html: `
      <ul>
        <li><b>1</b> to <b>6</b>: Astrogation, Piloting, Broker, Sensors, Engineering, Admin. <b>0</b> (in the terminal):
        Settings.</li>
        <li><b>P</b>: pause or carry on. <b>F</b>: fast-forward what comes next, or stop the fast-forward.
        <b>Esc</b>: close the terminal over the bridge.</li>
        <li>On the bridge: <b>Q</b> graphics quality, <b>C</b> crew, <b>J</b> Jump Space styles, <b>H</b> frame rate,
        <b>F11</b> full screen.</li>
        <li>On Piloting's map: <b>S</b> the ship, <b>A</b> the whole system.</li>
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
