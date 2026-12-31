# EV-0024: A landed Sunder Armor rolls weapon enchant and equip procs like a white swing

- Claim: Sunder Armor (25225), which deals no damage, procs Mongoose, Executioner, Crusader, Dragonspine Trophy,
  Madness of the Betrayer and Band of the Eternal Champion when it lands, at about the warrior's white-swing rate.
- Sources: whole-report casts, buffs and damage of every player in the 20 reports EV-0015 lists, all fights
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: #579

Take each warrior's Sunder Armor cast events. A Sunder Armor landed when the warrior logs no damage event of it within 5
ms: the damage pulls hold its misses, dodges, parries and immunes (102 of them) and nothing for a landed one. Call it
isolated when the warrior logs no damage event within 60 ms. Count a proc when the buff is applied or refreshed on the
warrior from 10 ms before to 30 ms after. Leave out a Sunder Armor during a proc's cooldown. The expected count is each
warrior's isolated landed Sunder Armors times that warrior's own rate on isolated landed white swings (at least 200 of
them), summed.

| Proc                                 | Warriors | Isolated landed Sunder Armor | Procs | Expected at own white rate |
| ------------------------------------ | -------: | ---------------------------: | ----: | -------------------------: |
| Mongoose (28093)                     |       23 |                         1482 |    41 |                       49.7 |
| Dragonspine Trophy (34775)           |       13 |                          732 |    33 |                       26.8 |
| Executioner (42976)                  |        8 |                          598 |    23 |                        6.5 |
| Madness of the Betrayer (40477)      |        4 |                          271 |     9 |                        9.4 |
| Band of the Eternal Champion (35081) |        6 |                          200 |     8 |                        7.0 |
| Crusader (20007)                     |        3 |                          151 |     6 |                        3.2 |

- Weapon enchants: Mongoose 41 against 49.7, Crusader 6 against 3.2.
- Executioner: 23 against 6.5. Its white rate here is 249 in 20784 isolated swings (1.2 %), against 165 in 4411 on
  Heroic Strike. The white swings mix both hands of dual-wielding warriors, and this count does not split them.
- Equip procs: Dragonspine Trophy 33 against 26.8, Madness 9 against 9.4, Band of the Eternal Champion 8 against 7.0.
  None of them waits for damage.
- Hourglass of the Unraveller and Tsunami Talisman: 8 and 46 isolated landed Sunder Armors, too few to read.
