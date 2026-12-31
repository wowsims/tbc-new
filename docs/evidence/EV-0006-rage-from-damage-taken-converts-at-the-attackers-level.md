# EV-0006: Rage from damage taken converts at the attacker's level

- Claim: A level 70 player gains 2.5 × the landed damage / c in rage from a hit or a unit's periodic tick taken, except
  that ticks of Toxic Spores and Conflagration give none, where c follows the attacker's level, not the player's: about
  274.7 for a level 70 attacker, 279 for level 71 and 288.7 for level 73. No kind of damage doubles it.
- Sources: 35 players' event streams in 33 of the fights EV-0005 lists, three of them warriors in
  tThzcDrNyYnqGpkj:37: 24 protection warriors (Prince, Maulgar, Gruul, Morogrim, Void Reaver, Vashj), 6 fury warriors
  and 5 Guardian druids (Void Reaver). The fights: 1ZM9W3yKQJYdqpwj:3, 2Hzhkr3GXgYw7ZdL:46, 3LwRvxZahtgbpCPB:4,
  4WPdYbTKA81cNMZ6:2, 6FQ3dDV7ACKNzqka:60, 6zXPbZh4txqgCLcp:67, 7BAfrKpzVgTNWXCn:53, 9mjWfb7NDZFCgAaQ:31,
  C6cm42h3rxTvzfKL:33, Chr9pP7GzwKDVQFN:46, DwqH2BzLvCcZ6jVM:101, HJwtc7PjaFy6mZMQ:54, HnMqQmJryNLp1aDK:13,
  HzjbwLXtmJgKZT7P:14, P3ZDFy8whHjXpzqQ:11, PA3Fwp7zryBRaL2G:8, QBy83RTjWmabFgfr:26, QXZFmxrfKLyAqw2P:35,
  QzZWkKc1r9j2BxqT:30, R4N8hwzc6fV1PtbK:24, Wgq1GnNCfpFbKzm7:59, Wrj8TDmMbQ3wPLzG:45, YZJD17Tb3r6qmNdW:103,
  bfahg3HYcv8mJADz:61, bgwnMJLkTdBz1FDp:39, h4MZnRNQGTV7xDLm:70, kKj7rcxZv2CnQRp4:3, mdX32Wqr6c17YHKh:11,
  tThzcDrNyYnqGpkj:37, v1d46mD2r83jHQYJ:121, wkm1BNJx6VgTy7PR:16, xavnym2tfN7ZrCHw:26, zdCtVp82TBfK4RJh:71
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-03-30 to 2026-08-24
- Pull request: #580
- Later count: periodic ticks, §Count of the 2026-04-14 to 2026-08-21 reports

For each damage event on the tank, pair the tank's rage just before it with the rage just after it, from the tank's own
resource snapshots. A damage-taken snapshot is taken after the damage and its rage. Keep a pair only when all of these
hold:

- the tank does nothing that changes rage between the two snapshots
- the earlier snapshot is not a cast's snapshot taken before its cost
- the rage before is over 0.5 and the rage after under 99.5
- the expected gain is at least 2 rage
- Berserker Rage is not active

Read the attacker's level from the attacker's own cast snapshots. Fit c by how many pairs it matches exactly on the
logged tenths of rage, and by least squares.

| Attacker level | Pairs | c(L) of the formula below | Least squares c        | Best exact-match c       | Exact at c = 274.7 |
| -------------- | ----: | ------------------------: | ---------------------- | ------------------------ | -----------------: |
| 70             |    22 |                    274.70 | 273.9                  | 274.4–274.6 (15 of 22)   |           11 of 22 |
| 71             |    14 |                    279.21 | 279.2                  | 281.2–281.5              |                    |
| 73             |   258 |                    288.29 | 297.5 (outlier-driven) | 288.7–288.8 (177 of 258) |           0 of 258 |

The formula is c(L) = 0.0091107836·L² + 3.225598133·L + 4.2652911, as cmangos-tbc implements it at the receiver's own
level. Here every receiver is level 70, so the level the logs follow is the attacker's.

- Level 73 attackers: the formula's c(73) matches 159 of 258 pairs exactly; 274.7 matches none.
- Kinds of damage: the ratio of the gain to 2.5 × damage / 274.7 reads 0.952 for level 73 white melee on warriors (146
  pairs), 0.951 on druids (30), 0.95 for direct spells (158) and 0.94–0.95 for physical boss specials (9); 1.00 for level 70 sources (about 25) and 0.97–0.99 for level 71 sources (about 12). The
  formula predicts 0.953 at level 73 and 0.984 at level 71.
- An offset: about 30 level 73 pairs sit 0.5 to 0.75 rage above the c(73) value. It is a constant added amount, not
  another factor; its source is not known.
- Periodic ticks:
    - Count: §Count of the 2026-04-14 to 2026-08-21 reports
- Berserker Rage: 13 Pounding pairs on fury warriors with it active read 0.95, so it does not multiply rage taken.
- Blocked and absorbed damage: the gain follows the landed amount alone. Adding the blocked amount (63 hits) reads
  0.885, adding the absorbed amount (30 hits) 0.50. Crushing blows (15) behave like other hits.
- Rage from damage dealt: not measured. On shield tanks only 9 clean pairs exist, all from one warrior, and they do not
  tell c = 274.7 from 288.3.

The per-kind ratios, the offset, Berserker Rage and the blocked and absorbed readings come from a first
count over these fights that was not repeated; the table and the level 73 match count were recounted.

## Count of the 2026-04-14 to 2026-08-21 reports

- Sources: 9mjWfb7NDZFCgAaQ:31, CYQVt1HAD473Gkgr:18, D4BYbM1vZQ2Ct6gK:7, Fw9TyfdZ2cN6L4Bb:35, Kxf3daQFnX2DH7MG:5,
  MbdyCAcjpxnVQLhk:42, P3ZDFy8whHjXpzqQ:11, bfahg3HYcv8mJADz:61, bgwnMJLkTdBz1FDp:39, h4MZnRNQGTV7xDLm:70,
  mdX32Wqr6c17YHKh:11
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports)
- Date: 2026-04-14 to 2026-08-21
- Pull request: #579

Run the method above over every rage user's event stream in 45 reports (47 players, 106 ticks taken), and keep the pairs
whose damage is a periodic tick. Take two snapshots at most 1.5 s apart. 31 pairs are left, from 11 reports. The ratio is
the gain over 2.5 × damage / 274.7, so the formula predicts 0.953 at level 73 and 0.984 at level 71, and a doubled rate
1.906 and 1.968.

| Tick from       | Pairs | Reports | Median ratio | Within 0.1 rage of the formula |
| --------------- | ----: | ------: | -----------: | -----------------------------: |
| a level 73 unit |    13 |       7 |        0.953 |                              9 |
| a level 71 unit |     4 |       1 |        0.975 |                              4 |
| Toxic Spores    |     7 |       3 |         0.00 |                              0 |
| Conflagration   |     7 |       1 |         0.00 |                              0 |

- Ticks from a unit: they give the rage a hit of the same damage gives. The highest of the 17 ratios is 1.019, so none is
  near a doubled rate.
- Kinds: Cave In is physical. Charred Earth, Searing Cinders, Smoldering Breath, Entangle and Shadow Word: Pain are
  magic. Carnivorous Bite is the level 71 tick. All follow the one rate.
- Toxic Spores (360327): no source unit in the log, and no rage. One pair reads 0.7 rage, under a tenth of the formula's.
- Conflagration (30757): the log names a source unit, which never casts, and the ticks give no rage. One player only.
