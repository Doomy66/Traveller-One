# Trade rules research for TravellerOne

Research for the trading layer of TravellerOne (Mongoose Traveller 2nd edition, 2022 update, Spinward Marches). Rules are described in my own words with page references. The book's tables are not reproduced; where a number is load-bearing for code, it is given as an anchor value with its page so it can be checked.

## 1. Sources found

### Local rulebooks (`C:\Users\steveb\OneDrive\Games\Traveller`)

| File | Relevant content |
| --- | --- |
| `travellercorerulebookupdate2022.pdf` | Core Rulebook 2022 update. All trade, freight, passenger and running-cost rules used below. **Printed page = PDF page − 1** throughout this file. |
| `Traveller_2022_Core_Rulebook_(eBook).pdf` | Same text and the same pagination as the file above. Either can be used. |
| `High_Guard_Update_2022.PDF` | Crew roles: purser, administrator. A few trade-related task checks (pp. 85–87 printed; PDF 86–88). |
| `drinaxiancompanion.pdf` | Pirates of Drinax. Prize ships with cargo and mail listings (e.g. printed p. 168), but no trade rules beyond the core book. |
| `centralsupplycatalogueupdate2023.pdf`, `gloriousempire.pdf`, `shadowsofsindal.pdf`, `traveller_explorersedition.pdf`, `fieldcatalogue.pdf` | Searched. No trade rules beyond passing mentions. |

There is no Traveller Companion, Merchant Prince or other trade supplement on disk.

### Core Rulebook 2022: page index

| Topic | Printed page | PDF page |
| --- | --- | --- |
| Broker skill | 66 | 67 |
| Buying a ship, mortgage, ship shares | 149 | 150 |
| Skipping on debts | 153 | 154 |
| Running costs, Maintenance Period, life support, fuel, maintenance, salaries, berthing | 153–154 | 154–155 |
| Fuel, refuelling | 156 | 157 |
| Trade chapter intro, passage classes | 238 | 239 |
| Passage and Freight table, Passenger Traffic | 239 | 240 |
| Freight lots, Freight Traffic DMs, Random Passenger | 240 | 241 |
| Freight Traffic table, late delivery, Mail, speculative trade checklist, finding a supplier | 241 | 242 |
| Starport DMs for suppliers, goods availability, local brokers | 242 | 243 |
| Purchase price, illegal goods, Modified Price table, selling | 243 | 244 |
| Trade Goods table (D66) | 244–245 | 245–246 |
| Gas giant refuelling | 246 | 247 |
| Trade routes (which trade codes pair up) | 248 | 249 |
| Law Level, banned goods | 255–256 | 256–257 |
| Starport class, berthing cost, fuel by class | 257 | 258 |
| Trade codes (definitions) | 260–261 | 261–262 |

### Local code (`D:\GitHub`)

| Location | What it has |
| --- | --- |
| `D:\GitHub\Traveller-One\docs\design.md` | Trade is listed as "not yet discussed" (line 144). Comms terminal is where broker work happens (line 129). The Ship's office bar is full at Cr200,000. |
| `D:\GitHub\PlanetHex\src\gen\trade.ts` (also copied to `D:\GitHub\Mainline\src\planethex\gen\trade.ts`) | All 18 Core Rulebook trade codes, derived from the UWP as predicates. This is the input the trade layer needs. |
| `D:\GitHub\PlanetHex\src\gen\base.ts` | Travel zones: Amber derived from the UWP, Red left to the referee. Trade DMs use zones. |
| `D:\GitHub\Mainline\src\game\rules.ts` (lines 24–47) | Refined and unrefined fuel prices, and the full freight-per-ton column of the Passage and Freight table (`FREIGHT_MCR_PER_TON`). It is used for jump tenders. There is no speculative trade, passengers or mail. Weekly world income is Mainline's own invention, not a Traveller rule. |
| `D:\GitHub\Traveller-Ship-Design\src\engine\sheet.ts` | Ship sheet exposes `cargoTons`, `purchaseCost`, `maintenanceCost` (purchase / 12,000 per month), fuel, staterooms, low berths and declared passengers. These are all the ship-side inputs trade needs. |
| `D:\GitHub\Traveller-Char-Gen\src\rules\skills.ts`, `crew.ts`, `tables.ts` | Broker skill (CRB p66), crew salaries, and the Spacecraft Quirks table: trader quirks give DM−1 to Broker, half or double maintenance, and so on. |

Conclusion: no repository has speculative trade, passengers or mail. The inputs are all there: UWP, trade codes, zones, starport, TL, population, cargo tons, staterooms, purchase cost, maintenance and crew skills.

## 2. Mongoose 2e (2022) rules in detail

### 2.1 Time frame

- A **Maintenance Period** is 4 weeks. All recurring costs fall due once per period (p153).
- A commercial ship usually makes **two jumps per period**: a week in jump, then a week in system to reach port, refuel, market cargo and find passengers (p153). High Guard p87 says tramps take 1–2 weeks per port and can sometimes manage three jumps a month.
- Supply and market searches are counted per month. The supplier DM−1 per previous attempt resets monthly, and a rejected deal locks out that supplier or buyer for a month.

### 2.2 The Broker skill and hired brokers

- **Broker skill** (p66): negotiating a deal is an Average (8+) Broker check (1D hours, INT). Finding a buyer is Average (8+) Broker (1D hours, SOC).
- In speculative trade the skill level is added directly to the 3D price roll. The counterparty's Broker skill is subtracted, and the book assumes Broker 2 for every supplier and buyer (p243). Each level is worth roughly 5 percentage points of base price on each side of the deal (see 2.6).
- **Local broker** (p242): skill is 2D/3 (so 0–4, usually 2–3). They get **DM+2 on negotiations** for local knowledge and charge **10% of the gross proceeds** of the transaction. They also help find goods.
- **Illegal goods fixer** (p242): uses Streetwise 2D/3, also DM+2, and charges **20%** or more for very illegal cargo. If the 2D roll for the fixer's skill is a natural 2, the fixer is an informer, an agent or a double-crosser, and the referee decides what happens.
- Broker, Carouse or Streetwise checks also add their **Effect** as a DM to passenger traffic, and Broker or Streetwise do the same for freight traffic (pp239–240).
- High Guard (printed p85): the administrator can negotiate a cheaper docking fee with an Average (8+) Admin or Broker check, which adjusts the fee by Effect × 10%. Printed p87: checking that the speculative goods the purser bought are of the expected quality is an opposed Difficult (10+) Admin or Broker check against the seller's Deception. Printed p86: the purser role uses Broker, Carouse or Streetwise to find cargo, freight, passengers and mail, with Admin, Advocate and Diplomat in support.
- Spacecraft Quirks (CRB p188, already in Char-Gen `tables.ts`): "Black-listed in several systems; DM−1 to Broker" and "Famous, respected trader".

### 2.3 Finding a supplier or buyer (p241–242)

- Finding a supplier or broker: Average (8+) Broker check, 1D days, using EDU or SOC.
- Black market supplier or fixer: Average (8+) Streetwise check, 1D days, EDU or SOC.
- Online supplier (TL8+ worlds only): Average (8+) Admin check, 1D **hours**, EDU.
- Starport bonus to the search: A +6, B +4, C +2.
- The search can be repeated, at DM−1 per previous attempt on that world in the same month.
- Finding a buyer uses the same procedure (p243).

### 2.4 What goods are available (p242, table pp244–245)

- The **Trade Goods table** is a D66 table of 36 entries. Each entry has a type name, availability (which trade codes produce it, or "All"), a **tons** dice expression, a **base price** per ton, **Purchase DMs** and **Sale DMs** (each a list of trade codes with a bonus, e.g. "Industrial +2, High Tech +3"), and example goods.
- Structure of the D66 table:
  - **11–16 Common goods** (electronics, industrial goods, manufactured goods, raw materials, consumables, ore). Availability "All". Quantity 2D×10 or 2D×20 tons. Base price Cr500 to Cr20,000.
  - **21–56 Trade goods**: advanced electronics, machine parts, manufactured goods, weapons and vehicles; biochemicals; crystals and gems; cybernetics; live animals; luxury consumables; luxury goods; medical supplies; petrochemicals; pharmaceuticals; polymers; precious metals; radioactives; robots; spices; textiles; uncommon ore; uncommon raw materials; wood; vehicles. Each is tied to one or more trade codes. Quantity ranges from 1D tons (cybernetics, luxury goods, pharmaceuticals, precious metals, radioactives) to 1D×20 tons (textiles, uncommon ore, wood). Base price ranges from Cr1,000 (wood) to MCr1 (radioactives).
  - **61–65 Illegal goods** (biochemicals, cybernetics, drugs, luxuries, weapons): black market only. Their Sale DMs are very large (up to +10), and Amber and Red zones raise the sale DM for weapons.
  - **66 Exotics**: outside the rules. Left to roleplay and adventure.
- A supplier offers:
  1. every Common good (11–16);
  2. every Trade good whose availability matches one of the world's trade codes;
  3. a number of extra random D66 rolls equal to the world's **Population digit**. Results 61–65 are re-rolled unless the supplier is a black market. Duplicates add extra quantity of that good.
- A black-market supplier offers the illegal goods matching the world's trade codes plus random illegal goods: roll 1D with 6 as the leading digit.
- **Quantity**: roll the tons expression for each good. Population 3 or less gives DM−3 to the quantity roll, which can leave a good, even a common one, unavailable. Population 9+ gives DM+3. The book does not say whether the DM goes before or after the ×10 multiplier; applying it to the dice before multiplying is the natural reading.
- Some goods are also illegal locally by Law Level (p243, 255). A banned good's Sale DM is the world's Law Level minus the Law Level at which it is banned. If a good is both universally and locally illegal, the higher Sale DM applies. Being caught smuggling leads to fines or prison under the Law Level rules (p255–256). Law Level checks are made on first approach and in other situations: roll 2D plus situation DMs and compare with the world's Law Level.

### 2.5 Purchase and sale price (p243)

- **Buying**: roll **3D** and add:
  - the buyer's Broker skill (or the hired local broker's skill; that broker also gets DM+2);
  - the **largest** Purchase DM that applies from the good's Purchase DM list for this world's trade codes;
  - minus the **largest** Sale DM that applies on this world;
  - minus the supplier's Broker skill (assume 2).
- Look up the result in the **Purchase** column of the Modified Price table: a percentage of base price. It runs from 300% at −3 or less, through 100% at 8, down to 15% at 25+.
- **Selling** is the mirror image. Roll 3D, add Broker skill and the largest Sale DM, subtract the largest Purchase DM and the buyer's Broker skill (assume 2), then use the **Sale** column. It runs from 10% at −3 or less, through 100% at 11, up to 400% at 25+.
- **Rejecting a price**: when buying, you cannot deal with that supplier again for a month. When selling, you must find another buyer or wait a month.
- **Only the market world matters.** The sale price takes no account of where the goods came from. Profit comes from buying where the good's Purchase DMs apply and selling where its Sale DMs apply.
- Some trade codes the Trade Goods table uses are not tied to the UWP: Amber and Red Zone appear as Sale DMs for weapons and illegal goods.

### 2.6 What the price table means in practice

These are expected values I calculated from the Modified Price table over all 216 3D outcomes. *Net DM* = your Broker − their Broker ± trade-code DMs.

| Net DM | Expected purchase price (% of base) | Expected sale price (% of base) |
| --- | --- | --- |
| −4 | 109 | 73 |
| −2 | 98 | 84 |
| 0 | 87.5 | 95 |
| +1 | 82.5 | 101 |
| +2 | 77.5 | 107 |
| +3 | 72.5 | 112.5 |
| +4 | 67.5 | 119 |
| +6 | 57.5 | 134 |
| +8 | 47.5 | 159 |

- Between equal brokers with no trade-code DMs, a good costs about 87.5% and sells for about 95%, a gross margin of about 7.5% of base before costs.
- A typical good arbitrage is a good with Purchase DM +3 at the source and Sale DM +3 at the destination. That buys at about 72.5% and sells at about 112.5%, a gross margin of about 40% of base.
- A hired local broker (skill about 2, plus DM+2) is worth roughly +2 to +4 net DM, which is 10–20 points of base price. Against that, they take 10% of the gross.

### 2.7 Freight (pp239–241)

- Freight pays a **fixed rate per ton by parsecs travelled** on the Passage and Freight table: **Cr1,000/ton for 1 parsec**, rising steeply to **Cr32,000/ton for 6 parsecs**. The intermediate values are already in `Mainline/src/game/rules.ts` and on CRB p239.
- Lots come in three sizes and must be carried whole: **Major** 1D×10 tons, **Minor** 1D×5 tons, **Incidental** 1D tons.
- **Number of lots**: roll 2D on the Freight Traffic table three times, once each for Incidental, Minor and Major. The table converts the modified roll into a number of dice of lots: 0 lots at 1 or less, then 1D lots, rising through 2D, 3D and so on to 10D lots at 20+. DMs:
  - the Effect of an Average (8+) Broker or Streetwise check;
  - Major −4, Incidental +2;
  - for **both** source and destination worlds: population (≤1 −4; 6–7 +2; 8+ +4), starport (A +2, B +1, E −1, X −3), TL (≤6 −1; 9+ +2), zone (Amber −2, Red −6);
  - −1 for each parsec of destination distance past the first;
  - referee modifiers, such as an industrial boom or a famine.
- **Payment** is on delivery, if delivered on time. A late delivery cuts the fee by (1D+4)×10%.

### 2.8 Mail (p241)

- Roll 2D. DMs:
  - the **Freight Traffic DM** band: the summed DMs from 2.7 for this route, from −2 at −10 or less to +2 at +10 or more;
  - +2 if the ship is armed;
  - −4 if the source world is TL5 or less;
  - plus the crew's highest Naval or Scout rank;
  - plus the crew's highest SOC DM.
- On **12+** there is mail: **1D containers of 5 tons each**, all or none, paying a flat **Cr25,000 per container** whatever the distance.

### 2.9 Passengers (pp238–240)

- Classes and requirements (p238):
  - **High**: a stateroom and 1 ton of cargo space; one level of Steward per 10 passengers.
  - **Middle**: a stateroom and 100 kg of cargo; Steward per 100 passengers.
  - **Basic**: 2 tons of spare space, or a shared stateroom; 10 kg of baggage. This class is new in the 2022 update.
  - **Low**: a low berth; 10 kg of baggage. Low passage carries a risk of death on revival.
- **Fares** per jump by parsecs (p239): High runs from Cr9,000 for 1 parsec up to Cr210,000 for 6. Middle from Cr6,500 up to Cr130,000. Basic from Cr2,000 up to Cr55,000. Low from Cr700 up to Cr27,000.
- **Number seeking passage**: roll 2D on the Passenger Traffic table four times, once per class. The table has the same shape as the Freight Traffic table but fills a little faster. DMs:
  - the Effect of an Average (8+) Broker, Carouse or Streetwise check;
  - the highest Steward skill aboard;
  - High −4, Low +1;
  - for both worlds: population (≤1 −4; 6–7 +1; 8+ +3), starport (A +2, B +1, E −1, X −3), zone (Amber **+1**, Red −4);
  - −1 per parsec past the first.
- Passengers available should not normally exceed a world's population.
- The Random Passenger table (D66, p240) supplies adventure hooks. It is useful for story events.

### 2.10 Running costs that touch trade (pp149, 153–154, 156, 257)

- **Mortgage**: the purchase price divided by 240, paid every Maintenance Period for 40 years (p149). At 13 periods a year that totals about 2.17 times the price. Classic Traveller paid monthly for 480 months, a total of exactly 2 times the price.
  - Each ship Benefit roll during character creation pays off 25% of the mortgage.
  - Ship shares are worth MCr1 each and come off the price before the mortgage is calculated.
  - Skipping payments brings bounty hunters or naval pursuit under the "skipping on debts" roll (p153). This could be a game event.
- **Life support**: Cr1,000 per stateroom per period, plus Cr1,000 per person aboard who is not in a low berth, plus Cr100 per occupied low berth (p154).
- **Fuel**: Cr500/ton refined, Cr100/ton unrefined (p154, 156, 257).
  - Class A and B starports sell refined fuel. C and D sell unrefined. E and X sell none.
  - Gas giant skimming is free but takes 1D days, and the fuel is unrefined (p246).
  - Unrefined fuel is risky in jump.
  - Jump fuel is 10% of hull per parsec. Power-plant fuel is in `Traveller-Ship-Design`.
- **Maintenance**: 0.1% of purchase price per year, divided by 12, per period (p154). That equals the purchase price divided by 12,000, which `sheet.ts` already computes. Skipping maintenance means rolling 2D each period, with DM = periods skipped; on 8+ roll on the Poor Maintenance table.
- **Salaries** per period (p154, Char-Gen already has them): Pilot Cr6,000, Astrogator 5,000, Engineer 4,000, Medic 3,000, Steward 2,000, Gunner and Marine 1,000 each.
- **Berthing**: charged weekly for landing or docking (p257). Class A costs 1D×Cr1,000, B 1D×Cr500, C 1D×Cr100, D 1D×Cr10, and E and X are free. The book says to roll once per starport and record it, so it is a stable per-world value. High Guard adds the Admin/Broker discount (2.2).

**Worked example (rough).** Free Trader Type A, standard price MCr46.242 (`Traveller-Ship-Design` fixture, ShipSpec 7.3).

| Cost per 4-week period | Credits |
| --- | --- |
| Mortgage | about 192,700 |
| Maintenance | 3,854 |
| Life support: 10 staterooms plus a crew of 4 | 14,000 |
| Salaries | 17,000 |
| Refined fuel for two jump-1s (2 × 20 tons) | about 20,000 |
| Berthing | a few thousand |
| **Total** | **about 250,000** |

Full holds of freight on two 1-parsec jumps pay about Cr164,000. Six spare staterooms filled on both jumps add about Cr78,000 (all middle) to Cr108,000 (all high). That is the classic Traveller squeeze. Speculative trade, mail and the odd charter are what make the payments. This is the book's intent (p238 sidebar, "Making a Living").

### 2.11 Gaps and ambiguities in the Mongoose rules a game must settle

1. Whether the population DM to quantity applies before or after the multiplier.
2. Which world's trade codes count for freight and passengers. The rule says "both source and destination", so sum both.
3. "Freight Traffic DM" for mail. Read it as the summed route DM from 2.7.
4. How passenger life support is charged when passengers are aboard for 1–2 weeks of a 4-week period. Pro-rate it per week or per jump.
5. Exotics (D66 66) have no rules.
6. There is no rule for market memory. Selling 200 tons of one good does not depress the next price.
7. No timing is given for selling, apart from "wait a month" after rejecting a price.
8. Referee modifiers (wars, booms, famines) are left to the referee. A game needs an event system or a background trade model to supply them.
9. No per-world supply and demand. Every Industrial world behaves the same for a given good.

## 3. Other systems and what they add

| System | What it adds over MgT2 | Fit for a computer game |
| --- | --- | --- |
| **Classic Traveller Book 2** (1977, revised 1981). From memory; check before relying on it. | The ancestor of the MgT2 system. Freight at a flat Cr1,000/ton per jump. Passenger counts and freight tons from population tables. A D66 speculative goods table with purchase and resale DMs by trade classification. A 2D Actual Value table running from 40% to 400%. Broker hire at +1 DM per level and 5% of the price per level. | Simpler and coarser than MgT2. Distance does not affect freight, so cargo work becomes "always jump-1". Offers nothing MgT2 lacks. |
| **CT Book 7 *Merchant Prince*** (1985), continued in MegaTraveller and **T5**. **Origin-based trade.** | Each world exports one kind of "speculative cargo". The **source price** is a base, plus or minus a thousand credits for each relevant trade code and starport, plus a TL term. The **market price** comes from a **matrix of source × destination trade-code pairs**, each worth −1, 0 or +1 thousand on top of a base, then scaled by the TL difference (10% per TL). An Actual Value roll (2D in CT, Flux in T5) sets the final sale price. Brokers add DMs and take a cut (5% per level in CT7; T5's figure is unclear). A Freelance Traveller article adapts this system to Mongoose. | **Very good.** Fully determined by the UWP. The tables are tiny. It gives each **world pair** a price signal, so natural routes such as Ag→Na or In→Ni appear, and a route's value can be shown on the star map before jumping. The drawback is that cargo is abstract ("Cr3,500/ton cargo from Kaskii"); there are no named goods. **PyRoute** (MIT, Python) has both the CT and T5 versions in `PyRoute/SpeculativeTrade.py` as compact formulas and could be ported easily. |
| **GURPS Traveller: *Far Trader*** (Jon Zeigler, SJ Games, 2000). Famous for economics. | A **macro model of trade volume**. Each world gets a **World Trade Number (WTN)** from population, raised by TL and pulled toward a starport-dependent ceiling. Each pair of worlds gets a **Bilateral Trade Number (BTN)**: the two WTNs added, +1 for complementary Ag or In trade codes, −1 when the worlds are not allied, and a distance penalty in logarithmic bands (−1 at 2 parsecs, −2 at 3–5, −3 at 6–9, and so on). The BTN is capped at twice the smaller WTN plus one. Each BTN step is about √10 times more trade a year. BTN 8/9/10/11/12 are the minor, feeder, intermediate, main and major routes on Traveller Map's trade overlay, at about 10³–10⁷ dtons a week. Passenger BTN adds bonuses for Rich worlds and capitals. The book also covers ship economics, freight rates and the business side of running a merchant line. (I have not read the book. These details come from PyRoute's MIT-licensed implementation and the Traveller wiki "Trade Map Key".) | **Excellent as a background layer.** Deterministic and per world pair. It answers "how much freight, how many passengers and how much NPC traffic flow between A and B", which MgT2 leaves to referee DMs. PyRoute and Traveller Map use it for the Spinward Marches, so the routes would match the published maps. It does not set the price of a single cargo; pair it with MgT2 or an origin-based model for prices. |
| **T5** (Marc Miller, 2013 and later) | Origin-based speculative trade as above, with Flux (1D−1D) on the value table. Daily freight availability. An optional Trader skill that previews the market. | Same fit as Book 7. Its tables are less clear, and forum threads argue over the details. |
| **Mongoose 1e Book 7 *Merchant Prince*** (2009) | Goods split into sub-categories with their own prices. Junk dealing and slaving. A "Commercial Success in Ten Steps" system that treats a company like a character. A broker career. | Ideas for later stages (owning a merchant house). Written for MgT1. |
| **MgT2 Traveller Companion** (2018, 2024 update) | No trade chapter. Has chapters on Starports and Spaceports (p125), Legalities and Lawbreaking (p134, relevant to smuggling), and Transponders, Registry and Mortgages (p158). These are from the wiki's contents list; not read. | Worth a look later for smuggling and mortgage details. Not on disk. |
| **Fan tools** | **autojimmy** (GPLv3, Python, github.com/cthulhustig/autojimmy): MgT 1e/2e/2022 speculative trade and smuggling, dice helpers, best/worst/average route-profit estimates and jump-route costing. **space-trader-foundryvtt** (github.com/drl2): Foundry module for MgT2 2022 trade; speculative trade unfinished. **PyRoute** (MIT, github.com/makhidkarun/traveller_pyroute): WTN/BTN routes and CT/T5 origin-based prices from Traveller Map sector files. | PyRoute's MIT licence makes it the safest source to port. autojimmy is GPLv3, so read it for ideas but do not copy code into a project under another licence. |

## 4. Recommendation for TravellerOne

Use **Mongoose 2e 2022 as the player-facing procedure** and make it deterministic and data-driven. Optionally add a **Far Trader WTN/BTN layer underneath** to supply the "referee modifiers" the core book leaves open.

1. **Data.** Encode the Trade Goods table as a data file: D66 code, name, availability codes, tons dice, base price, purchase DMs, sale DMs, and an illegal flag with ban Law Level. Encode the Modified Price table, the Passage and Freight table, the two traffic tables, the starport, population, TL and zone DM tables, and running costs. Keep page numbers on each entry, the way Char-Gen and Ship-Design do (`crb(244)`). These would be data in code, like the existing repos, not book text.
2. **Seeded markets.** Generate each world's market from a seed of world hex + Maintenance Period number + supplier index. That is how PlanetHex seeds everything. The same supplier in the same month gives the same goods, quantities and the same 3D price roll. This enforces the book's rules (no re-rolling a rejected deal for a month, DM−1 per extra supplier search) and stops save-scumming.
3. **Prices.** Apply the 3D + Broker + DMs procedure exactly. The ship's best Broker crew member, or a hired local broker (skill 2D/3, +2, 10% fee), handles the deal. The table in 2.6 gives the Comms terminal an "expected price" hint, for example graded by the broker's skill, without revealing the roll.
4. **Freight, passengers and mail per destination.** When the player picks a destination on Astrogation, roll lots and passengers per class from the seeded traffic tables, using DMs from both worlds and the distance. Lots are indivisible. Pay on arrival, with the late-delivery penalty. Mail uses the 2.8 roll.
5. **Background trade (optional, recommended).** Compute WTN and BTN per world pair from the sector file, with the formulas from PyRoute (MIT). Use the BTN to supply the referee DM on freight and passenger traffic: for example, +1 per BTN step above about 8 on a route, and −2 off-route. Use it to draw trade lanes on the star map and to place NPC trade ships. Busy Spinward Marches routes will then feel busy, and this matches Traveller Map.
6. **Running costs.** Charge per 4-week period from ship-sheet fields: mortgage = purchase cost / 240, maintenance = sheet value, life support by staterooms and persons, salaries from Char-Gen. Charge berthing weekly, using a per-starport value seeded once. Charge fuel at purchase.
7. **House rules to decide.** Market saturation for repeat selling (none in the rules). How passengers' life support is pro-rated. Exotics as story items only. Smuggling checks using the Law Level procedure. Whether to add an origin-based "speculative cargo" price as a second, simpler market. I would keep it as an advanced-player option only.
