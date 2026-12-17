# EV-0009: Explosives damage bosses without stunning them and leave the swing timer alone

- Claim: Fel Iron Bomb and Adamantite Grenade damage level 73 bosses and never stun them; sappers and grenades do not
  reset the melee swing timer, and a swing due inside a grenade's 1 s cast is delayed or lost.
- Sources: the explosive casts and hits in the Warcraft Logs reports listed under Reports, with 6YwvH2L1rWZAk7Vn left
  out as a second log of the CYQVt1HAD473Gkgr raid
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-03-30 to 2026-08-24
- Pull request: #580

Count every explosive's damage events and stun debuff applications by target, boss or add. For the swing timer, take
warriors' and paladins' grenade and sapper casts with clean melee around them, and compare the swing before and after
each with the weapon's swing period. This count was made once and not repeated.

| Explosive          | Hits on bosses                                                              | Stuns on bosses | Stuns on adds |
| ------------------ | --------------------------------------------------------------------------- | --------------: | ------------: |
| Fel Iron Bomb      | 19 distinct hits on 12 bosses, none missed or immune                        |               0 |           368 |
| Adamantite Grenade | 5 distinct hits on Karathress, Gruul and Magtheridon, none missed or immune |               0 |           160 |
| Super Sapper       | 93 of 639 hits on bosses are hit type 14, against 126 of 2037 on adds       |                 |               |
| Goblin Sapper      | 15 of 135 hits on bosses are hit type 14                                    |                 |               |

- Hit type 14: amount 0 and no resisted amount, a full miss or full resist.
- Immunes (hit type 10): Leotheras, Al'ar and its Embers, Solarian and a few adds.
- Fel Iron Bomb's bosses: Gruul, Maulgar, Magtheridon, Moroes, Nightbane, Illhoof, Aran, Prince, Hydross, Karathress,
  Void Reaver and Kael'thas.
- Sappers, swing timer: the swing after an instant sapper comes on its normal schedule, 1.00 to 1.03 swing periods after
  the one before in 7 of 9 cases.
- Grenades, swing due after the cast ends: the swing lands on time, 0.96 to 1.01 periods after the one before, 9 of 9.
- Grenades, swing due during the cast: that swing is delayed or lost, 1.44 to 3.6 periods after the one before, and
  exactly 2.00 in 3 cases, which reads as a skipped swing.
- A queued Heroic Strike or Cleave: not settled. Warriors who had used Heroic Strike in the 3 s before and had 35 rage
  fired it within 3.2 s as often after grenades (24 of 26), sappers (200 of 212) and other casts (1629 of 1768). The
  first swing within 0.4 s of a grenade was Heroic Strike in 2 of 8 cases against 40 % otherwise, too few to read.

## Reports

3LwRvxZahtgbpCPB, 4WPdYbTKA81cNMZ6, 6FQ3dDV7ACKNzqka, 6zXPbZh4txqgCLcp, 7BAfrKpzVgTNWXCn, 9mjWfb7NDZFCgAaQ,
C6cm42h3rxTvzfKL, CYQVt1HAD473Gkgr, Chr9pP7GzwKDVQFN, DwqH2BzLvCcZ6jVM, Fw9TyfdZ2cN6L4Bb, HJwtc7PjaFy6mZMQ,
HnMqQmJryNLp1aDK, HzjbwLXtmJgKZT7P, Kxf3daQFnX2DH7MG, MbdyCAcjpxnVQLhk, P3ZDFy8whHjXpzqQ, PA3Fwp7zryBRaL2G,
QBy83RTjWmabFgfr, R4N8hwzc6fV1PtbK, Wgq1GnNCfpFbKzm7, Wrj8TDmMbQ3wPLzG, bgwnMJLkTdBz1FDp, h4MZnRNQGTV7xDLm,
kKj7rcxZv2CnQRp4, mdX32Wqr6c17YHKh, tThzcDrNyYnqGpkj, wkm1BNJx6VgTy7PR, xavnym2tfN7ZrCHw, zdCtVp82TBfK4RJh
