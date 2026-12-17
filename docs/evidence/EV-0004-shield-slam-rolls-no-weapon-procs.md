# EV-0004: Shield Slam rolls no weapon enchant procs

- Claim: Shield Slam's hits never proc Mongoose or Crusader, while Devastate, Heroic Strike, Cleave, Revenge, Execute,
  Bloodthirst, Mortal Strike and white swings do; Thunder Clap never does either.
- Sources: whole-report casts, buffs and damage of every player in PFbpZ8N3L4dKkDYf, XkCNyp2zrMKTdnfG,
  HBvA7kKVNqp62FGc, W7gDF6jcA28VhYmz, yJQ3CYrdvMHbFZKz, J9tw41MHvbqA8a3x, mhH8FajV1w7D9AbX, Lt2agJVTpNjnG4wB,
  9zkKRXDWPA7r4J6a, 3cWq9bkxHaZwnPVC, tGq7pCLfYmjnVgN4, JQv9tHcYCTN741nR, VywcXGt8gZzkW3dJ, gy92Qw8XtfDzhcJp,
  CTfz9Ap4MQcNnJYm, TNGJg7pHYntvwxqr, Lv4NW2kaTzmdBbQr, MVczL1QrxFp3dYJN, fbJzk8tXnP2g1LCp, b3nd6twqZMcgP4Dr, all fights
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: #579

Count a proc when Mongoose (28093) or Crusader (20007) is applied or refreshed on the warrior from 10 ms before to 30 ms
after the ability's landed damage event (hit types 1, 2, 4, 6), or its cast event where it deals no damage. Call a hit
isolated when the warrior logs no other damage event within 60 ms. Count only warriors who show the proc. The expected
count is each warrior's isolated hits of the ability times that warrior's own rate on isolated white swings (at least
200 of them), summed.

| Mongoose                                    | Warriors | Isolated landed hits | Procs | Expected at own white rate |
| ------------------------------------------- | -------: | -------------------: | ----: | -------------------------: |
| White melee                                 |       53 |                58463 |  1716 |                            |
| Heroic Strike                               |       47 |                14137 |   316 |                      410.6 |
| Devastate                                   |       16 |                 6965 |   321 |                      181.3 |
| Bloodthirst                                 |       28 |                 5467 |   148 |                      177.1 |
| Cleave                                      |       37 |                 4190 |   214 |                      139.2 |
| Execute                                     |       38 |                 2847 |   131 |                       87.9 |
| Revenge                                     |       17 |                 1839 |    31 |                       46.1 |
| Mortal Strike                               |       10 |                 1756 |    54 |                       58.6 |
| Shield Slam                                 |       16 |                 2343 |     0 |                       56.8 |
| Thunder Clap (control, not a weapon attack) |       25 |                 1314 |     0 |                       36.2 |
| Shield Bash                                 |       14 |                   75 |     0 |                        1.8 |

| Crusader      | Warriors | Isolated landed hits | Procs | Expected at own white rate |
| ------------- | -------: | -------------------: | ----: | -------------------------: |
| White melee   |        7 |                10543 |   215 |                            |
| Devastate     |        2 |                 1895 |    51 |                       38.1 |
| Heroic Strike |        6 |                 2460 |    42 |                       53.7 |
| Shield Slam   |        2 |                  494 |     0 |                        6.1 |
| Thunder Clap  |        3 |                  281 |     0 |                        3.7 |

- Shield Slam, Mongoose: 0 of 2343 against 56.8 expected, P(0) = e^−56.8.
- Shield Slam, Crusader: 0 of 494 against 6.1, P(0) ≈ 0.002.
- Thunder Clap and Shield Bash: 0 of 1314 and 0 of 75 for Mongoose.
- Other procs on Shield Slam (not weapon enchants): Madness of the Betrayer 13 of 812 against 13.3 at the warriors'
  white rate, Band of the Eternal Champion 3 of 601 against 4.3; Dragonspine Trophy 1 of 279 against 7.2 and Tsunami
  Talisman 1 of 310 against 4.9 read low. Madness shows Shield Slam is not shut out of every proc; Dragonspine Trophy
  and Tsunami Talisman are not settled here.
