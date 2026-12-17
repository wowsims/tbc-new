# EV-0006: Rage from damage taken converts at the attacker's level

- Claim: A level 70 player gains 2.5 × the landed damage / c in rage from damage taken, where c follows the attacker's
  level, not the player's: about 274.7 for a level 70 attacker, 279 for level 71 and 288.7 for level 73. No kind of
  damage doubles it.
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
  pairs), 0.951 on druids (30), 0.95 for direct spells (158), 0.94–0.95 for physical boss specials (9) and 0.944–0.955
  for periodic ticks (5); 1.00 for level 70 sources (about 25) and 0.97–0.99 for level 71 sources (about 12). The
  formula predicts 0.953 at level 73 and 0.984 at level 71.
- An offset: about 30 level 73 pairs sit 0.5 to 0.75 rage above the c(73) value. It is a constant added amount, not
  another factor; its source is not known.
- Damage with no source unit (Toxic Spores, 7 pairs): no rage.
- Berserker Rage: 13 Pounding pairs on fury warriors with it active read 0.95, so it does not multiply rage taken.
- Blocked and absorbed damage: the gain follows the landed amount alone. Adding the blocked amount (63 hits) reads
  0.885, adding the absorbed amount (30 hits) 0.50. Crushing blows (15) behave like other hits.
- Rage from damage dealt: not measured. On shield tanks only 9 clean pairs exist, all from one warrior, and they do not
  tell c = 274.7 from 288.3.

The per-kind ratios, the offset, Toxic Spores, Berserker Rage and the blocked and absorbed readings come from a first
count over these fights that was not repeated; the table and the level 73 match count were recounted.
