# EV-0036: A landed Execute rolls the main hand's weapon procs and the equip procs twice, and an avoided one still rolls

- Claim: A landed Execute (20647) rolls the main hand's weapon enchant procs (Mongoose, Executioner, Crusader) and the
  equip procs (Dragonspine Trophy, Madness of the Betrayer) twice, and the off hand's never; a dodged or parried
  Execute still rolls them, at a rate that fits one roll. Execute logs one damage event a cast and no cast event.
- Sources: whole-report casts, buffs and damage of every player in 3cWq9bkxHaZwnPVC, 9zkKRXDWPA7r4J6a,
  CTfz9Ap4MQcNnJYm, HBvA7kKVNqp62FGc, J9tw41MHvbqA8a3x, JQv9tHcYCTN741nR, Lt2agJVTpNjnG4wB, MVczL1QrxFp3dYJN,
  PFbpZ8N3L4dKkDYf, TNGJg7pHYntvwxqr, VywcXGt8gZzkW3dJ, W7gDF6jcA28VhYmz, XkCNyp2zrMKTdnfG, b3nd6twqZMcgP4Dr,
  fbJzk8tXnP2g1LCp, gy92Qw8XtfDzhcJp, mhH8FajV1w7D9AbX, tGq7pCLfYmjnVgN4 and yJQ3CYrdvMHbFZKz with their CombatantInfo,
  and the full streams of two warriors in C6hAv4gX2pzqjRJF, all fights
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17 (one report 2026-08-29, the rest 2026-12-14 to 2026-12-17; C6hAv4gX2pzqjRJF not
  recorded)
- Pull request: not recorded

Take every warrior's non-tick damage events. A unit is a landed one (hit types 1, 2, 4, 5, 6) with no other event of
the warrior within 70 ms: no white swing or melee ability, landed or avoided, and no Sunder Armor or Rend cast. Count a
weapon enchant proc when its buff is applied or refreshed on the warrior from 35 ms before to 10 ms after the unit
(these log just before their hit), and an equip proc from 5 ms before to 50 ms after it (these log just after). Leave
out a unit inside an equip proc's cooldown (Dragonspine Trophy 20 s, Band of the Eternal Champion 60 s). Read each
hand's enchant and the weapon speeds from the CombatantInfo in force, and count a weapon enchant only where the main
hand carries it. No two of these runs share logged damage (a run logged in two reports would count once).

The baseline is each warrior's own lone landed Bloodthirst, Mortal Strike, Slam, main-hand Whirlwind and Hamstring, all
main-hand specials that roll once; use warriors with at least 100 of them. A warrior with baseline chance r and n lone
Executes expects n·r procs at one roll and n·(1 − (1 − r)²) at two. The roll count k solves the pooled observed count
for n·(1 − (1 − r)^k). Intervals: Poisson on the ratio to the one-roll expectation, and a 2,000-draw bootstrap over
warriors on k. A unit counts once for each proc its warrior wears, and the pooled rows add these.

| Proc                                      | Warriors | Lone landed Executes | Procs | One roll | Two rolls | Ratio to one roll | Rolls k [bootstrap 95 %] |
| ----------------------------------------- | -------: | -------------------: | ----: | -------: | --------: | ----------------- | ------------------------ |
| Mongoose (28093)                          |       19 |                1,745 |   152 |     79.3 |     154.7 | 1.92 [1.63, 2.25] | 1.96 [1.59, 2.48]        |
| Executioner (42976)                       |       11 |                1,066 |    93 |     55.6 |     108.2 | 1.67 [1.35, 2.05] | 1.71 [1.27, 2.22]        |
| Crusader (20007)                          |        2 |                  302 |    17 |     15.3 |      29.6 | 1.11 [0.65, 1.78] | 1.12 [0.38, 2.68]        |
| Weapon enchants pooled                    |       32 |                3,113 |   262 |    150.1 |     292.5 | 1.75 [1.54, 1.97] | 1.78 [1.46, 2.15]        |
| Dragonspine Trophy (34775)                |       16 |                  777 |    76 |     34.9 |      67.9 | 2.18 [1.72, 2.73] | 2.25 [1.50, 3.23]        |
| Madness of the Betrayer (40477)           |        3 |                  405 |    37 |     16.5 |      32.3 | 2.24 [1.58, 3.09] | 2.31 [1.56, 2.87]        |
| Equip procs pooled (with BotEC, Romulo's) |       23 |                1,335 |   125 |     58.2 |     113.4 | 2.15 [1.79, 2.56] | 2.22 [1.69, 2.86]        |
| All of the above                          |       55 |                4,448 |   387 |    208.3 |     405.9 | 1.86 [1.68, 2.05] | 1.90 [1.61, 2.22]        |
| Avoided Executes, all of the above        |       48 |                  222 |     7 |     10.2 |      19.9 | 0.69 [0.28, 1.41] | 0.68 [0.21, 1.30]        |
| Heroic Strike (control), all of the above |       55 |               13,176 |   560 |    614.8 |           | 0.91 [0.84, 0.99] | 0.91 [0.80, 1.03]        |

Against white swings: a two-hander's white swings are all main-hand rolls. Pricing each two-hand warrior's lone
Executes at that warrior's lone white swing rate (at least 200), the weapon enchants give 27 procs on 262 lone Executes
against 14.2 at one roll and 27.7 at two (5 warriors and enchants; white 144 of 2,545). A dual wielder's white swings mix
both hands and are not used.

- Execute, Mongoose: 152 procs on 1,745 lone landed Executes against 79.3 at one roll and 154.7 at two; 1.96 rolls
  [1.59, 2.48]. Priced as two rolls at the main hand's speed it reads 0.95 procs a minute, the baseline 0.98.
- Execute, every weapon enchant and equip proc pooled: 1.90 rolls [1.61, 2.22]. One roll is out (ratio 1.86 [1.68,
  2.05]), and so is three.
- Execute, crits and non-crits: Mongoose 2.09 and 1.80 times one roll, equip procs 2.36 and 2.01; killing blows 2.58
  (Mongoose, 93 units). The second roll does not wait on a crit or a kill.
- Execute, off hand: warriors with Mongoose on the off hand only show 2 procs on 1,081 lone Executes, against 464 on
  17,547 white swings; their Bloodthirst shows 0 of 2,144 and Heroic Strike 4 of 3,858. Both rolls are on the main hand.
- Execute, avoided: 7 procs on 222 lone avoided Executes, 10.2 expected at one roll (0.69 [0.28, 1.41]); Mongoose 2 of
  102 against 4.7, Executioner 4 of 43 against 2.2. Of all 176 lone avoided Executes, 104 are dodged, 62 parried and 10
  missed. Their 8 procs each sit 0 to 1 ms beside a dodged or parried one (Dragonspine Trophy 17 ms after), with no
  other event of the warrior within 80 ms; the 10 misses show none. Every other avoided ability shows none: 0 on
  6,090 avoided white swings of Mongoose wearers, 0 on 3,170 of Dragonspine Trophy wearers. Execute rolls once without
  its damage landing, which fits a cast that always lands and rolls, then a damage that rolls again when it lands.
- Execute, log events: no Execute cast event is logged, and of 3,496 pairs of consecutive Execute damage events of one
  warrior on one target none are under 100 ms apart. Execute logs one damage event a cast, so the counts above are not
  doubled events.
- Execute, two procs on one hit: Mongoose shows two buff events on 2 of the 156 procced lone Executes of warriors with
  Mongoose on both hands, about what two rolls give (about 4 at their baseline chance).
- Execute, hit events: Siphon Essence (40293, one warrior) drains on every landed hit while its buff (40291) is up (86 %
  of the hits after a drain drain too). Each of its 12 lone landed Executes under the buff logs two drains at the same
  millisecond, its 1 lone avoided Execute that drains one, and each of its 193 lone white swings, Bloodthirsts, Heroic
  Strikes and Victory Rushes that drain one. To an effect that answers every hit, a landed Execute is two hits and an
  avoided one is one.
- Execute, period: the December reports alone read Mongoose 1.86 [1.52, 2.25] times one roll (106 procs on 1,230), all
  weapon enchants 1.69 [1.47, 1.93] and the equip procs 2.18 [1.79, 2.64]; the 2026-08-29 report reads Mongoose 1.46
  [0.83, 2.37] (16 procs on 237, 2 warriors).
- Execute, Enrage charges: Enrage (14204) logs one `removebuffstack` a charge spent. Counting removals from 2 ms before
  to 30 ms after a lone hit while Enrage is up, 18 of 21 lone landed Executes spend two charges (1 spends one, 2 none),
  and no other ability ever spends two: Bloodthirst 41 of 41 spend one, Mortal Strike 28 of 29, white swings 292 of
  306, Heroic Strike 25 of 27, Slam 4 of 4. The one lone avoided Execute spends two; avoided white swings (79 of 84)
  and Bloodthirsts (3 of 3) spend one.
- Execute, Rampage stacks: Rampage (30032) logs each stack as `applybuffstack`. Below 4 stacks, both lone landed
  Executes add two stacks, against one for each of 12 Bloodthirsts and 61 of 70 white swings (7 none, 2 two), so only
  weak support; at 4 stacks the one Execute adds one, as 21 of 21 white swings do.
