# EV-0009: Explosives damage bosses without stunning them and leave the swing timer alone

- Claim: Fel Iron Bomb and Adamantite Grenade damage level 73 bosses and never stun them, and miss them about as often as
  any spell; they hit in full or not at all, while a sapper can be partly resisted. Sappers and grenades do not reset the
  melee swing timer, and a swing due inside a grenade's 1 s cast is delayed or lost.
- Sources: the explosive casts and hits in the Warcraft Logs reports listed under Reports, with 6YwvH2L1rWZAk7Vn left
  out as a second log of the CYQVt1HAD473Gkgr raid, and a hit two reports hold counted once. DwqH2BzLvCcZ6jVM is such a
  second log from 87784 s on, where it shares 19 sapper hits with P3ZDFy8whHjXpzqQ
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-02-25 to 2026-12-20
- Pull request: #580

Count every explosive's damage events by hit type and by target, boss or add. A boss is a target Warcraft Logs types as
one, so an encounter's level 72 guards count among them. For the stuns and the swing timer, take the reports of the
second list only: count the stun debuffs on bosses and on adds, take warriors' and paladins' grenade and sapper casts
with clean melee around them, and compare the swing before and after each with the weapon's swing period. The part on
the swing timer was counted once and not repeated.

## Hits and misses

A miss is hit type 14: amount 0 and no resisted amount, a full miss or full resist. Immune hits are left out of the
rate.

| Explosive          | Target | Hits | of them partly resisted | Misses |   Rate | Immune |
| ------------------ | ------ | ---: | ----------------------: | -----: | -----: | -----: |
| Fel Iron Bomb      | boss   |   72 |                       0 |     19 | 20.9 % |      7 |
| Adamantite Grenade | boss   |   15 |                       0 |      3 | 16.7 % |      0 |
| Super Sapper       | boss   | 1176 |                     188 |    179 | 13.2 % |     81 |
| Goblin Sapper      | boss   |  273 |                      47 |     43 | 13.6 % |     12 |
| Fel Iron Bomb      | add    | 2858 |                       0 |    125 |  4.2 % |     17 |
| Adamantite Grenade | add    |  499 |                       0 |     22 |  4.2 % |      2 |
| Super Sapper       | add    | 3952 |                     195 |    197 |  4.7 % |     22 |
| Goblin Sapper      | add    | 1443 |                      75 |     43 |  2.9 % |     12 |

- Both grenades on bosses: 22 of 109 miss, 20.2 % [13.7, 28.7], against the 17 % a level 73 target gives a player without
  spell hit.
- Both sappers on bosses: 222 of 1671 miss, 13.3 % [11.7, 15.0]. Some of the users wear spell hit, which was not taken
  out.
- Grenades: none of 3444 hits is partly resisted. Sappers: 505 of 6844 are.
- Immunes (hit type 10): Leotheras, Al'ar and its Embers, Solarian and a few adds.

## Stuns and the swing timer

| Explosive          | Stuns on bosses | Stuns on adds |
| ------------------ | --------------: | ------------: |
| Fel Iron Bomb      |               0 |           368 |
| Adamantite Grenade |               0 |           160 |

- Sappers, swing timer: the swing after an instant sapper comes on its normal schedule, 1.00 to 1.03 swing periods after
  the one before in 7 of 9 cases.
- Grenades, swing due after the cast ends: the swing lands on time, 0.96 to 1.01 periods after the one before, 9 of 9.
- Grenades, swing due during the cast: that swing is delayed or lost, 1.44 to 3.6 periods after the one before, and
  exactly 2.00 in 3 cases, which reads as a skipped swing.
- A queued Heroic Strike or Cleave: not settled. Warriors who had used Heroic Strike in the 3 s before and had 35 rage
  fired it within 3.2 s as often after grenades (24 of 26), sappers (200 of 212) and other casts (1629 of 1768). The
  first swing within 0.4 s of a grenade was Heroic Strike in 2 of 8 cases against 40 % otherwise, too few to read.

## Reports

Hits and misses:

2Hzhkr3GXgYw7ZdL, 2gQFXfparqKtVkz1, 3LwRvxZahtgbpCPB, 3cWq9bkxHaZwnPVC, 4WPdYbTKA81cNMZ6, 4rLft9W1bmgjCvJV,
6FQ3dDV7ACKNzqka, 6JM4phDWwRaTBHZd, 6zXPbZh4txqgCLcp, 7BAfrKpzVgTNWXCn, 7KXzfbFL1vnmqcyT, 7Y8CALxDcW9BwnmT,
7pqBkhyDaFrV82PX, 8FJkGyprq2WCdPTn, 9gaQGhDnLmrXdRT8, 9mjWfb7NDZFCgAaQ, 9zkKRXDWPA7r4J6a, BaYVmpjKAx1Q7wdq,
C6cm42h3rxTvzfKL, C6hAv4gX2pzqjRJF, CRnXakTW1ywLH6vN, CTfz9Ap4MQcNnJYm, CYQVt1HAD473Gkgr, Chr9pP7GzwKDVQFN,
DAzNrn72BCZL18wf, DwqH2BzLvCcZ6jVM, Fw9TyfdZ2cN6L4Bb, Gq7RVxTCfFBDWma8, HBvA7kKVNqp62FGc, HJwtc7PjaFy6mZMQ,
HQRjXJa7VyKkq6cd, HnMqQmJryNLp1aDK, HzjbwLXtmJgKZT7P, J9tw41MHvbqA8a3x, JQv9tHcYCTN741nR, KJQFnRj3w6kWm71T,
KvxVkPNbajnXrD86, Kxf3daQFnX2DH7MG, L8MVGJXbH6kBzp2A, LbMBhjYKkqn2Xr9F, Lt2agJVTpNjnG4wB, MbdyCAcjpxnVQLhk,
Mj2a6yc4JH9T1gmP, MqNTFvY7QxBchDj8, NZfq8724ckFKXbzw, P3ZDFy8whHjXpzqQ, PA3Fwp7zryBRaL2G, PFbpZ8N3L4dKkDYf,
PhDWwnzBNY6Z2Lgy, PtxN3MZ8cpwgG4rd, QBy83RTjWmabFgfr, QDBqTRGHY3P4aCMw, QdTWc9jFmvgz8VpA, QzZWkKc1r9j2BxqT,
R4N8hwzc6fV1PtbK, RaT9CxrGADPhBvqH, RbmD8wHP7p9ZTVBt, TDyFXV79fcCJj6NM, TNGJg7pHYntvwxqr, Thbgp3vPrmFCq6BZ,
VrpQ1FyJqbgmZMNd, VywcXGt8gZzkW3dJ, W7gDF6jcA28VhYmz, Wgq1GnNCfpFbKzm7, Wrj8TDmMbQ3wPLzG, X9jPb7Ffr6YkRQCN,
XkCNyp2zrMKTdnfG, Yw7H1t4L9Bayj6hv, b3nd6twqZMcgP4Dr, bgwnMJLkTdBz1FDp, dLnr7vKaFZJ4b3fx, gmMGJ91LkhzwvNKf,
h48Y2NwbBdRLtmxv, h4MZnRNQGTV7xDLm, hNp4zWcZkYa1mrA3, kKj7rcxZv2CnQRp4, mdX32Wqr6c17YHKh, mxgctQY6HpTqVK2G,
nYMDJTgvy9VPprmK, pb8DYht9KnmTdFkM, phcGgKLkaHjZmM9Y, rKL89QXTyHk4ZgRn, tThzcDrNyYnqGpkj, v1d46mD2r83jHQYJ,
vHabdfCkTznX3A42, vkHqWdD8gjJFzCnm, wkm1BNJx6VgTy7PR, xRAP7DZXHrb2Kgvt, xY8DQrLjcqPNXpT3, xavnym2tfN7ZrCHw,
yJQ3CYrdvMHbFZKz, ycMQLfnVFdT1348j, yjrk6pRHTYFNcKDA, ynPwJYRrgbXKz1kt, zFcNHYgCaMGJDRxr, zdCtVp82TBfK4RJh

Stuns and the swing timer:

3LwRvxZahtgbpCPB, 4WPdYbTKA81cNMZ6, 6FQ3dDV7ACKNzqka, 6zXPbZh4txqgCLcp, 7BAfrKpzVgTNWXCn, 9mjWfb7NDZFCgAaQ,
C6cm42h3rxTvzfKL, CYQVt1HAD473Gkgr, Chr9pP7GzwKDVQFN, DwqH2BzLvCcZ6jVM, Fw9TyfdZ2cN6L4Bb, HJwtc7PjaFy6mZMQ,
HnMqQmJryNLp1aDK, HzjbwLXtmJgKZT7P, Kxf3daQFnX2DH7MG, MbdyCAcjpxnVQLhk, P3ZDFy8whHjXpzqQ, PA3Fwp7zryBRaL2G,
QBy83RTjWmabFgfr, R4N8hwzc6fV1PtbK, Wgq1GnNCfpFbKzm7, Wrj8TDmMbQ3wPLzG, bgwnMJLkTdBz1FDp, h4MZnRNQGTV7xDLm,
kKj7rcxZv2CnQRp4, mdX32Wqr6c17YHKh, tThzcDrNyYnqGpkj, wkm1BNJx6VgTy7PR, xavnym2tfN7ZrCHw, zdCtVp82TBfK4RJh
