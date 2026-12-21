# EV-0004: Shield Slam and Shield Bash roll no weapon procs

- Claim: Shield Slam's and Shield Bash's hits never proc Mongoose or Crusader, while Devastate, Heroic Strike,
  Revenge, Execute, Bloodthirst and white swings do. Shield Bash's hits still proc equip procs.
- Sources: the fights listed under Fights, each with one tank's or warrior's whole event stream (protection and fury
  warriors and Guardian druids, from the Warcraft Logs rankings of Prince, Maulgar, Gruul, Morogrim, Void Reaver and
  Vashj)
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-02-25 to 2026-08-24
- Pull request: #580
- Later count: Shield Bash, §Count of the 2026-08-29 to 2026-12-21 reports

Count a proc when Mongoose (28093) or Crusader (20007) is applied or refreshed on the warrior from 10 ms before to 30 ms
after the ability's landed damage event or its own cast event. Call a hit isolated when the warrior lands no other hit
within 60 ms. Count only warriors who show the proc.

| Mongoose (35 wearers)                       | All landed hits | Isolated hits |
| ------------------------------------------- | --------------- | ------------- |
| Devastate                                   | 132 / 1551      | 98 / 1262     |
| Heroic Strike                               | 94 / 1598       | 58 / 1107     |
| White melee                                 | 107 / 2353      | 59 / 1685     |
| Revenge                                     | 9 / 170         | 7 / 149       |
| Execute                                     | 13 / 206        |               |
| Bloodthirst                                 | 4 / 70          |               |
| Shield Slam                                 | 0 / 149         | 0 / 133       |
| Thunder Clap (control, not a weapon attack) | 0 / 81          |               |

- Shield Slam, Mongoose: at each warrior's own Devastate, Heroic Strike and Revenge rate, 9.2 procs are expected, so
  P(0) = e^−9.2 ≈ 1e-4. At the lowest rate (white melee, 3.5 % isolated) P(0) ≈ 0.009.
- Shield Slam, Crusader (2 wearers): 0 of 20, with 1.75 expected, P(0) = 0.17. Weak, but it agrees.
- Shield Bash: see the count section below.
    - Count: §Count of the 2026-08-29 to 2026-12-21 reports
- Other procs: only weapon enchant procs are counted here. The count section below counts the equip procs.

## Fights

1ZM9W3yKQJYdqpwj:3, 2Hzhkr3GXgYw7ZdL:46, 3LwRvxZahtgbpCPB:4, 4WPdYbTKA81cNMZ6:2, 6FQ3dDV7ACKNzqka:60,
6zXPbZh4txqgCLcp:67, 7BAfrKpzVgTNWXCn:53, 9mjWfb7NDZFCgAaQ:31, C6cm42h3rxTvzfKL:33, Chr9pP7GzwKDVQFN:46,
D4BYbM1vZQ2Ct6gK:7, DwqH2BzLvCcZ6jVM:101, HJwtc7PjaFy6mZMQ:54, HnMqQmJryNLp1aDK:13, HzjbwLXtmJgKZT7P:14,
L8MVGJXbH6kBzp2A:11, P3ZDFy8whHjXpzqQ:11, PA3Fwp7zryBRaL2G:8, PhDWwnzBNY6Z2Lgy:35, QBy83RTjWmabFgfr:26,
QXZFmxrfKLyAqw2P:35, QzZWkKc1r9j2BxqT:30, R4N8hwzc6fV1PtbK:24, Wgq1GnNCfpFbKzm7:59, Wrj8TDmMbQ3wPLzG:45,
YZJD17Tb3r6qmNdW:103, bNXq2MryLf1zgkGC:17, bfahg3HYcv8mJADz:61, bgwnMJLkTdBz1FDp:39, dj2czpb3DJ6RHTPB:31,
h4MZnRNQGTV7xDLm:70, j8LqxA7HRtwW1Qkn:3, kKj7rcxZv2CnQRp4:3, mdX32Wqr6c17YHKh:11, tThzcDrNyYnqGpkj:37 (three
warriors), v1d46mD2r83jHQYJ:121, wkm1BNJx6VgTy7PR:16, xRAP7DZXHrb2Kgvt:7, xavnym2tfN7ZrCHw:26, zdCtVp82TBfK4RJh:71

## Count of the 2026-08-29 to 2026-12-21 reports

- Sources: whole-report casts, buffs and damage of every player, with CombatantInfo, in 3cWq9bkxHaZwnPVC,
  9zkKRXDWPA7r4J6a, HBvA7kKVNqp62FGc, JQv9tHcYCTN741nR, Lt2agJVTpNjnG4wB, PFbpZ8N3L4dKkDYf, VywcXGt8gZzkW3dJ,
  XkCNyp2zrMKTdnfG, gy92Qw8XtfDzhcJp, mhH8FajV1w7D9AbX, tGq7pCLfYmjnVgN4 and yJQ3CYrdvMHbFZKz; whole-report damage,
  casts, buff applies and CombatantInfo of each player with 3 or more Shield Bashes in 1HhMYW4c6N3vm9qG,
  2gQFXfparqKtVkz1, 34bGMJVtLk1ZARrP, 4AjxkXwQWgdN3RGn, 4hJLtPCZyYArM1kz, 6XqCbdF79fmP12BW, 9aPxkABQzW2tpZjg,
  AJNkM4Dcnd72zqf9, C9XwYnAzbRDWVZHL, CKDgdzpNZQwx2AY7, CTcpqXytw7FbjNaM, DcY2PFrqt8vwbZW1, DgpnzamkvHcQrLw6,
  Fh829AfHLJbDPcda, G4MKqCzPWDwxFL1Z, GtcB4ALPJqpngYXd, HawGhVnCkPcM6X3j, KwarJYvXZzQRAj3B, Ld7XKcWDQjJhn28R,
  MbCW3BYdFVAcrwk4, Pt97ZAD26JvmxnqF, Q8hjPdYrNDtJMmA3, Qjb6y7fZgNhXBr2d, RGKn81PN37xbCL2D, RKAnwmMYfdQXbF9W,
  RtVNgpxf8PabLXKd, T8CvPymF934cdMHX, TwrPLhbc4p9xRj1Y, VdWpw9CABJm18PL6, Vh9pQt6gykAxGXFw, X9jPb7Ffr6YkRQCN,
  XayQVKLnTqJRDhHm, ZvcqP6f3DJpYANmn, cWQGHgTZnfVDwCzk, cr2qkwg1Qv6CNfYM, fqwDQ6PBCXhTLjty, fvdxrAKDawqF9C3G,
  hNbHLK2gTW6rGjyn, hTm3ygjQvknLNHWR, hTwRc8KMJW91Qgpd, j1P23YDknZCx978y, jL42CzxFmXhgNrV1, p2NRgd964MWt3Pmk,
  p9aqwGnr4yZQdczg, rZN41AyG7ChzwQdk and xN6mntbT4r18wvgA, all fights. The second set was found by pulling every
  player's Shield Bash damage of 123 reports (79 of zone 1056, 41 of zone 1060, 3 of zone 1047), started 2026-12-15 to
  2026-12-21.
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-21
- Pull request: not recorded

Take every Shield Bash user's non-tick damage events. A unit is a landed one (hit types 1, 2, 4, 5, 6) with no other
event of the player within 70 ms: no white swing or melee ability, landed or avoided, and no Sunder Armor or Rend cast.
Count a weapon proc when Mongoose (28093), Crusader (20007) or Executioner (42976) is applied or refreshed on the player,
or Thunderfury (21992) deals damage, from 35 ms before to 10 ms after the unit. Count an equip proc (Madness of the
Betrayer 40477, Romulo's Poison 34587, Dragonspine Trophy 34775) from 5 ms before to 50 ms after it, outside Dragonspine
Trophy's 20 s cooldown.

Count a unit for a weapon proc where the CombatantInfo in force shows the enchant or item on a main hand beside a
shield. Its expected count is the player's units times the player's rate on lone landed white swings under the same
rule (at least 200 of them, all main hand), summed. Tanks change weapons between trash and bosses and CombatantInfo
comes only at boss pulls, so read it a second way: count a unit where another event of the proc lies 1 to 60 s from it.
Count a unit for an equip proc the second way, priced at the player's lone white swings, Heroic Strikes and Revenges
together. One run logged in two reports counts once: where two (report, player) pairs share 50 or more runs of six
damage amounts, keep the longer (19 runs left out).

| Weapon procs (Mongoose, Crusader, Executioner, Thunderfury), CombatantInfo | Tanks | Lone landed hits | Procs | Expected at own white rate | Ratio |
| -------------------------------------------------------------------------- | ----: | ---------------: | ----: | -------------------------: | ----: |
| Shield Bash                                                                |    60 |              462 |     0 |                       11.9 |     0 |
| Revenge (control)                                                          |    65 |           10,063 |   282 |                      265.5 |  1.06 |
| Heroic Strike (control)                                                    |    65 |           22,436 |   632 |                      589.2 |  1.07 |
| Devastate (control)                                                        |    64 |           35,725 | 1,921 |                      988.3 |  1.94 |

| Equip procs (Madness, Romulo's Poison, Dragonspine Trophy), 60 s rule | Tanks | Lone landed hits | Procs | Expected at one roll | Ratio [95 %]      |
| --------------------------------------------------------------------- | ----: | ---------------: | ----: | -------------------: | ----------------- |
| Shield Bash                                                           |    25 |              114 |     5 |                  3.1 | 1.60 [0.52, 3.73] |
| Shield Slam (control)                                                 |    26 |            2,934 |    80 |                 73.6 | 1.09              |
| Thunder Clap (control)                                                |    26 |              504 |     0 |                 12.7 | 0                 |
| Devastate (control)                                                   |    28 |           11,712 |   302 |                322.1 | 0.94              |

- Shield Bash, weapon procs: 0 of 462 against 11.9 expected, P(0) = e^−11.9, about 7e-6. The 95 % upper bound on its
  chance is 0.31 times a white swing's. Mongoose alone: 0 of 432 against 10.9.
- Shield Bash, weapon procs by the 60 s rule: 0 of 403 against 12.5 (Mongoose 0 of 362 against 9.5); Revenge 1.06,
  Heroic Strike 1.07 and Devastate 1.99.
- Shield Bash, timing: across 398 lone Shield Bashes of weapon enchant wearers, 5 enchant buff events lie within 300 ms
  and none within 50 ms. Of the 351 within 300 ms of the same tanks' 9,200 lone Revenges, 261 lie from 50 ms before to
  50 ms after. No Shield Bash proc logs outside the window.
- Shield Bash, equip procs: 5 of 114 against 3.1 (Madness 4 of 51 against 1.6, Romulo's Poison 1 of 36 against 1.0,
  Dragonspine Trophy 0 of 22 against 0.6); by CombatantInfo 7 of 149 against 4.4. Equip procs proc on it; the count
  does not tell one roll from two.
- Shield Slam, equip procs: about one roll (80 of 2,934 against 73.6).
- Thunder Clap, equip procs: none (0 of 504 against 12.7).
- Devastate: 1.94 times the white rate on weapon procs, two rolls, and 0.94 on equip procs, one.
