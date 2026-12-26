# EV-0046: Spells with no defense type crit at the class base spell crit

- Claim: an item spell with no defense type that deals direct damage, to an enemy or to its own caster as the runes do,
  rolls no miss and crits for 200% at its caster's class base spell crit. Melee crit, gear and talents do not raise it.
- Sources: Warcraft Logs, the damage events of Vengeance 39445 (Darkmoon Card: Vengeance), Stratholme Holy Water 17291
  and The Decapitator 37208 in the reports listed under Reports. The runes' hits are in EV-0045
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-10-06 to 2026-12-17 for the reports whose date is stored
- Pull request: #579

Count every damage event of the three spells by the class of its caster. Count partial resists as landed hits and leave
out immune targets. Leave out CRnXakTW1ywLH6vN, cr2qkwg1Qv6CNfYM and jbHp2cXQrK138fWD, which log the same raids as
9gaQGhDnLmrXdRT8 and DcY2PFrqt8vwbZW1. For the crit size, divide a hit's damage by its unmitigated amount. The expected
crits are the landed hits times the class's `SpellCritPercent` in `ExtraClassBaseStats`
(`sim/core/base_stats_auto_gen.go`), 3.34% for a paladin and 0 for a warrior.

| Spell           | Class   | Players | Landed | Crits | Expected crits | Misses and full resists |
| --------------- | ------- | ------: | -----: | ----: | -------------: | ----------------------: |
| Vengeance       | Paladin |      12 |    393 |    14 |           13.1 |                       0 |
| Vengeance       | Warrior |       4 |    596 |     0 |              0 |                       0 |
| Holy Water      | Paladin |       1 |      8 |     0 |            0.3 |                       0 |
| The Decapitator | Warrior |       1 |      1 |     0 |              0 |                       0 |

- Vengeance: a tank's melee crit would give both classes many more crits, and a spell hit roll would miss a boss 17% of
  the time.
- Vengeance: the paladins' 11 crits with no partial resist deal 2.00 to 2.18 times their unmitigated amount, and their
  345 full hits 0.76 to 1.11 times.
- Vengeance: 107 of the 989 landed hits are partial resists, so its damage rolls them like any Holy damage.
- Holy Water and The Decapitator: too few hits to tell on their own.
- Intellect: these counts are too small to rule out a small share of it. WoW Forever's logs do: 138 crits in 7,915 hits
  of Holy Water and both runes, against 152 expected at the class base alone and 407 with Intellect.
- Leeches: Siphon Essence 40293, a health leech with no defense type, never crits. Shamans landed 6,355 without one,
  where their base spell crit would give 140.
- Damage from an `A_PROC_TRIGGER_DAMAGE` aura with no defense type neither misses nor crits: 1,126 hits of Worgen's
  Spite 30564 and 491 of Felsteel Shield Spike 29455.

## Reports

Vengeance:

34bGMJVtLk1ZARrP, 3cWq9bkxHaZwnPVC, 7Y8CALxDcW9BwnmT, 9aPxkABQzW2tpZjg, 9gaQGhDnLmrXdRT8, DcY2PFrqt8vwbZW1,
J9tw41MHvbqA8a3x, PFbpZ8N3L4dKkDYf, T8CvPymF934cdMHX, TNGJg7pHYntvwxqr, Thbgp3vPrmFCq6BZ, b3nd6twqZMcgP4Dr,
fbJzk8tXnP2g1LCp, hNp4zWcZkYa1mrA3, vB7rTbDXq4jCGQ8R, vHabdfCkTznX3A42

Holy Water: XkCNyp2zrMKTdnfG. The Decapitator: P3ZDFy8whHjXpzqQ.

Siphon Essence:

2gQFXfparqKtVkz1, 3cWq9bkxHaZwnPVC, 8pABKtPH4fhydgaZ, CTfz9Ap4MQcNnJYm, HBvA7kKVNqp62FGc, J9tw41MHvbqA8a3x,
Lv4NW2kaTzmdBbQr, PFbpZ8N3L4dKkDYf, QnwmkM83CGagFp1q, VywcXGt8gZzkW3dJ, mhH8FajV1w7D9AbX, vHabdfCkTznX3A42,
yJQ3CYrdvMHbFZKz

Worgen's Spite and Felsteel Shield Spike:

2pvDZmbkQLWhPAcH, 73DJvQ2qLKNZc8n9, 7BAfrKpzVgTNWXCn, 8WpGRLrJtBZTAFKH, 8XFW1TkztBgfna67, 92bYcRp8WL6qm4yD,
9y1LmYPG6KjaCq2p, Ar8ZdCLJtDhkT1pB, BgD9M6nzG2pytLhX, C2kWBw1pLZ8nFdh3, KLnxzda81VRbDXmW, MVczL1QrxFp3dYJN,
MY8XhmyZ4Af2z91R, MbCW3BYdFVAcrwk4, PFbpZ8N3L4dKkDYf, PTFz62mytpMDfrv9, QWCpYRKgVmHDM6Gr, VvAZKk2dfQzj6JB1,
Wgq1GnNCfpFbKzm7, aMk2cw7bNpLtPRD6, b12R9rmJt4CTZAvk, bHFrWMYzXpwmTGtA, cJH4LRbfwqAhkNjz, cJpFrdn41qKLBWmN,
fbJzk8tXnP2g1LCp, mnLHJcYhNPpzC2B1, nCJ28zY41Mv6KPfT, pNaycxq7mtvR1Y3A, qDWrVgCF71Htwka6, r9fTY4Jw1jVxz6XG,
xMaJ8QFWq9rvRXmK
