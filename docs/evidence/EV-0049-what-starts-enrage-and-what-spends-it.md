# EV-0049: Every crit taken but a proc's starts a warrior's Enrage, and each target attacked spends one charge

- Claim: A warrior's Enrage (14204) starts or renews from every crit taken but a proc's, be it a swing, a melee ability, a
  shot or a spell, and a melee attack spends one of its 12 charges for each target.
- Sources: Warcraft Logs of the 2021/22 TBC Classic realms (classic.warcraftlogs.com, zone 1013). Every hit on a warrior
  and every Enrage event of 151 reports drawn at random from those that log Enrage, and the hits of the 60 warriors
  with the most charges spent. The crits of spells, shots and procs come from 13BNKMj8JGDWP67L, 1bYvwHpTaPqRrNAt,
  1hgxRjJnX74f6DFk, 3VmDq6NxLcjAHMz7, 4tDAxMNd1BJbrpvg, 6Kq7kwdbXFGnQH3p, 8F1wX9CWb36JBVdN, 9QAXZNcdyjvnM6Rg,
  D8FjZAkadvWnqyQL, DWF79d6YRMrjhmHQ, G7haxjnHgW8rfJyB, GZpjbhP8TdFmKARH, K8Fhgd9PJ7rMcA6G, Kf9zXH4F2LVwkWcT,
  N1bJWm4aX8tKLkFY, NqV6cQBWPXn2h1br, PxKzZVLYqBC73QhJ, QRD6vYgxzGZq3jpm, T7ytMq8p6NcQkGj3, THCx2BXNzrq9kyA6,
  VTJbC74MvngQcFpa, XW9jCHv7GRmKMhAq, a2CmYV6LwxPZh3tn, bPzGMK6ZkWHpqJtQ, cCvpjtYmdXrPkHq9, cjCQdN1hH9pWJzYT,
  fzTWmgp3bA7jB2cP, kQjZgVFc4apqTdvm, mv1YcVd4qBr97fFD, nHy6z9NL1ZDRFdQk, pHm4PDV3gnzbNM8Z, pwrRx3gbZHnqzK6t,
  qbHMdKQ2C3WL1Nzx, qn83xVw2tMQBpkGj, tVC3NkH1XM9YzJcm and w76HpDCy9XkPtWRK, all fights.
- Game build: not recorded (the 2.5.4 client of summer 2022)
- Date: 2022-06-01 to 2022-08-10
- Pull request: #675

Triggers: count a crit on a warrior who shows Enrage in the report, with no other crit on them within 400 ms. It started
Enrage when the buff is applied or renewed from 50 ms before to 400 ms after it. Nearly all spells and shots come from raid
members under mind control: Felmyst's Fog of Corruption and the trash of Sunwell Plateau.

| Crit taken                                                      | Crits | Enrage |
| --------------------------------------------------------------- | ----: | -----: |
| White swing                                                     |   517 |    507 |
| Melee ability                                                   |    25 |     25 |
| Shot (Multi-Shot 10, Auto Shot 5, Arcane Shot 1)                |    16 |     14 |
| Spell (Arcane Explosion 13, Chain Lightning 2, Blast Wave 2, …) |    22 |     22 |
| Proc (Seed of Corruption 11, Blood Splash 5, Molten Armor 4, …) |    28 |      1 |

- Proc: the one is a Chain Lightning of Lightning Overload (45302), 1 of 2. The rest are 0 of 26.
- Left out: one crit of the warrior's own Mortal Strike on themselves and one white crit absorbed in full, neither with an
  Enrage.

Charges: join the warrior's melee hits within 40 ms and count the moments with no other within 120 ms, while Enrage is up
and has not run out. Count the `removebuffstack` events from 10 ms before to 100 ms after.

| Moment                                     | Moments | Charges spent |
| ------------------------------------------ | ------: | ------------- |
| One white swing                            |     713 | 1 (701), 2    |
| Heroic Strike                              |     153 | 1 (147), 2    |
| Bloodthirst                                |     111 | 1 (111)       |
| Mortal Strike                              |      59 | 1 (58), 2     |
| Cleave on two targets                      |     112 | 2 (108), 3    |
| Whirlwind on one target, both hands        |      19 | 1 (19)        |
| Whirlwind on four targets, both hands      |      21 | 4 (20), 5     |
| The same with a strike of Sweeping Strikes |       5 | 5 (5)         |
| White swing with a copied hit of 12723     |     100 | 1 (98), 2     |
| Execute                                    |      35 | 2 (34), 0     |
| Intercept's stun                           |      16 | 0 (16)        |

- No charge: the copied hit of Sweeping Strikes (12723) and Whirlwind's off hand. The weapon strike of Sweeping Strikes
  (26654) spends one.
- Execute: a landed one spends two, as in EV-0036.
- Avoided attacks: not in this pull, see EV-0036.
