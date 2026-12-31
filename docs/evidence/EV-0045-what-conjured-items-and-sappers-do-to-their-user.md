# EV-0045: What conjured items and sappers do to their user

- Claim: A sapper deals its user less than it deals an enemy, a Dark Rune deals its user Shadow damage that always lands,
  meets no resistance and seldom crits, and Flame Cap and Nightmare Seed are not used again within 180 s.
- Sources: the casts and damage of Goblin Sapper Charge 13241, Super Sapper Charge 30486, Dark Rune 27869, Demonic Rune
  16666, Flame Cap 28714 and Nightmare Seed 28726 in the Warcraft Logs reports listed under Reports, with
  6YwvH2L1rWZAk7Vn left out as a second log of the CYQVt1HAD473Gkgr raid, and an event two reports hold counted once.
  DwqH2BzLvCcZ6jVM is such a second log of the P3ZDFy8whHjXpzqQ raid from 87784 s on. §Resistance has reports of its own
- Game build: not recorded (TBC Anniversary, and TBC Classic of 2022 in §Resistance, public Warcraft Logs reports; the
  client build and hotfix are not in the logs)
- Date: 2026-02-19 to 2026-12-20, and 2022-06-16 to 2022-08-04 in §Resistance
- Pull request: #580

Take each item's damage events whose target is the player who caused them, and add absorbed and resisted damage back.
Leave crits and partial resists out of the means. For the two herbs, take the time between one player's casts in a
report.

| Item          | Hits on the user | Users | Full hits | Mean of a full hit | Game files | Mean of a full hit on an enemy |
| ------------- | ---------------: | ----: | --------: | -----------------: | ---------- | -----------------------------: |
| Goblin Sapper |              457 |   121 |       332 |                526 | 375-625    |                            648 |
| Super Sapper  |             1575 |   254 |      1166 |                987 | 675-1125   |                           1285 |
| Dark Rune     |               69 |    18 |        68 |                819 | 600-1000   |                                |

| Item           | Players | Times between two uses | Shortest three        |
| -------------- | ------: | ---------------------: | --------------------- |
| Flame Cap      |      13 |                     39 | 202.0, 202.9, 218.7 s |
| Nightmare Seed |      41 |                     30 | 198.2, 199.6, 303.2 s |

- Sappers: the means sit near the game files' amounts for the user, 500 and 900, and well below the hit on an enemy. The
  users' own damage and damage-taken bonuses were not taken out.
- Sappers: 31 of 457 and 87 of 1575 hits on the user are crits, and none misses.
- Dark Rune: 68 hits are full and one, a druid's, is a crit for 200%, with no miss or resist. The hits by class
  (warlock 26, druid 14, paladin 12, shaman 11, priest 5, hunter 1) would give 1.4 crits at the class base spell crit
  (EV-0046).
- Demonic Rune, the rune the sim offers: one hit of its spell 16666, a full one for 819. Its row states the same 600 to
  1000 Shadow damage to the user as Dark Rune's.
- Flame Cap and Nightmare Seed: no use follows another within 180 s, the category cooldown the items state, though the
  other conjured items share a category of 120 s.

## Resistance

Count the hits on the user that log a resisted part, in every stored report with a rune's hit on its user, against the
sappers' hits on their users in the same reports.

| Hit on its user              | Hits | Resisted in part |
| ---------------------------- | ---: | ---------------: |
| Dark Rune and Demonic Rune   |  159 |                0 |
| Sappers, in the same reports |  183 |               45 |

- Runes: their damage meets no resistance, as their spells have no defense type. 151 of the hits are Dark Rune's.
- Shadow Protection (70 Shadow resistance) was up on 57 of the runes' hits by its last event on the user, 18 users in 9
  reports. At 70 resistance the sim's roll would resist 26 of them in part.
- Sappers: their spells have the magic defense type, and the user's Fire resistance takes part of a hit.
- Reports: 4 of 2026-02-19 to 2026-10-16 (2pvDZmbkQLWhPAcH, C6hAv4gX2pzqjRJF, aMk2cw7bNpLtPRD6, xY8DQrLjcqPNXpT3) and 12
  TBC Classic raids of 2022-06-16 to 2022-08-04 (6hFYH7mMRdxfkT8X, Ct3ncRQJgd9B4Zxk, GLfwb4xFYXcZRM2N, Gkqxr8LjXpvfyBTM,
  K7dnwPmQAGztN4xH, QRp8qDBwhXkjv4L6, dNTmnFxGWp7gXDfA, fpKmvJtTz8yh9PcB, nNfVvQRgw9XcZPzB, pwrRx3gbZHnqzK6t,
  z9cwaTRqd4BAG8pD, zPxvFBq8KwJhNMgt).

## Reports

Sappers: the reports of the hits and misses in EV-0009.

Runes:

1XBDtd2wN4CcWG8m, 2pvDZmbkQLWhPAcH, Bp7AdKcrZaJx63WN, C6hAv4gX2pzqjRJF, HBvA7kKVNqp62FGc, J9tw41MHvbqA8a3x,
JQv9tHcYCTN741nR, KY3qbvGWQgmAXVhB, Lv4NW2kaTzmdBbQr, MD9pRGvAtHyx8wrC, MVczL1QrxFp3dYJN, QdTWc9jFmvgz8VpA,
TNGJg7pHYntvwxqr, W4gyX9JhQcZr8ndq, XkCNyp2zrMKTdnfG, a7kz6nm3XxphBR9c, aMk2cw7bNpLtPRD6, tGq7pCLfYmjnVgN4,
xTdrKCJ4NpR7QF2D, xY8DQrLjcqPNXpT3, zQnrjbYB4WKkGcR7

Flame Cap and Nightmare Seed:

4G6CynWcBD7Frk2q, 4WPdYbTKA81cNMZ6, 6FQ3dDV7ACKNzqka, 6zXPbZh4txqgCLcp, 7BAfrKpzVgTNWXCn, 7Y8CALxDcW9BwnmT,
9mjWfb7NDZFCgAaQ, C6hAv4gX2pzqjRJF, CYQVt1HAD473Gkgr, Chr9pP7GzwKDVQFN, D4BYbM1vZQ2Ct6gK, DwqH2BzLvCcZ6jVM,
HBvA7kKVNqp62FGc, HJwtc7PjaFy6mZMQ, HawGhVnCkPcM6X3j, HnMqQmJryNLp1aDK, HzjbwLXtmJgKZT7P, J9tw41MHvbqA8a3x,
JQv9tHcYCTN741nR, Kxf3daQFnX2DH7MG, P3ZDFy8whHjXpzqQ, PA3Fwp7zryBRaL2G, QBy83RTjWmabFgfr, QXZFmxrfKLyAqw2P,
TNGJg7pHYntvwxqr, VywcXGt8gZzkW3dJ, Wgq1GnNCfpFbKzm7, Wrj8TDmMbQ3wPLzG, XkCNyp2zrMKTdnfG, bNXq2MryLf1zgkGC,
bfahg3HYcv8mJADz, gy92Qw8XtfDzhcJp, h4MZnRNQGTV7xDLm, mdX32Wqr6c17YHKh, nYMDJTgvy9VPprmK, v3htKCJDMFPTxa4Z,
vB7rTbDXq4jCGQ8R, xY8DQrLjcqPNXpT3, xavnym2tfN7ZrCHw, ycMQLfnVFdT1348j, ynPwJYRrgbXKz1kt, zdCtVp82TBfK4RJh
