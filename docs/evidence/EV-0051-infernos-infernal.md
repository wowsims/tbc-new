# EV-0051: The Infernal that Inferno (1122) summons at level 70

- Claim: Inferno's Infernal (creature 89) has fixed stats that take nothing from the warlock. It swings every 2.86 s,
  burns the enemies around it for 35 every 2 s, leaves Demonic Sacrifice's effect up, and serves for 5 minutes or until
  the warlock or the Infernal dies.
- Sources: Warcraft Logs (fresh.warcraftlogs.com), 91 raid reports with the Infernals of 110 warlocks, all fights, under
  §Reports
- Game build: not recorded (TBC Anniversary)
- Date: 2026-12-12 to 2026-12-31
- Pull request: #579

## Method

1. List the reports of zone 1060 in four date windows, and keep those whose pets include creature 89. Add two reports of
   zone 1056 found the same way.
2. Keep one log for each raid. Leave out an Infernal whose run of six swings another report holds too.
3. Fetch every event of the Infernal and of its warlock with `includeResources`, and the debuffs of the bosses.
4. Take damage before armor as `unmitigatedAmount`.
5. For the swing, use Infernals summoned inside a logged fight, since every buff they gain is then in the log. Leave out
   swings on a target with Hunter's Mark or Expose Weakness. Both add attack power to the attacker and leave no trace on it.
6. Give a missed swing or tick the level that the same target shows on the hits that landed.
7. Read armor from the bosses' white hits on the Infernal: damage over damage before armor, with the level 73 constant of
   11,960.

The logs write attack power and armor as 0 for the Infernal, so neither is read directly. Four Infernals have no owner in
the log and count under no warlock.

## Stats and damage

| Reading               | Measured                                                                            | Reads as                                    |
| --------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------- |
| Level                 | 70 on the 265 casts of 64 warlocks where the log gives a level                      | 70                                          |
| Health                | 6,480 on 93 of 131 Infernals, higher under Blessing of Kings and the like           | 6,480                                       |
| Armor                 | 9,656 to 9,658 from 6 of 8 hits of level 73 bosses, 10,134 and 10,861 from two      | 9,657                                       |
| Swing before armor    | 324 to 429, mean 376.9 ± 1.7 over 448 swings of 36 warlocks                         | 377 ± 14%                                   |
| Attack power it gains | 165 (Rallying Cry) add 61, 264 (improved Blessing of Might) add 98                  | 2.6 / 14 for each second of the 2.0 s swing |
| Swing timer           | 2.80 to 2.92 s on 4,716 of 4,875 gaps, 1.95 to 2.06 s on 139 of 169 once it is free | 2.0 s, 43% longer under Subjugate Demon     |
| Swing under Bloodlust | 2.15 to 2.26 s on 2,005 of 2,026 gaps                                               | 2.86 s / 1.3                                |
| First swing           | within 0.15 s of the summon in 35 of 46, after 2.8 to 15.7 s in the others          | at once, if it lands in reach               |
| Immolation (20153)    | 35 on 11,736 of 11,916 ticks, 36 on the others                                      | 25 and 0.5 for each level above 50          |
| Immolation's period   | 1.9 to 2.1 s on 9,953 of 10,069 gaps, first tick 2.0 s after the summon in 33 of 43 | 2 s                                         |
| Landing hit (22703)   | 200 on 61 of 69 hits and misses, 7 misses, 0.1 s after the summon                   | 200, no bonus seen                          |
| Inferno's hit (22699) | no event beside 44 logged casts                                                     | the warlock deals no hit of its own         |

- Swing: 9 of the 448 swings lie outside 324 to 429 and count in the mean. They run from 88 to 540.
- Attack power: the steps are read from the lowest and highest swings, with no other buff known and no Expose Weakness.
  They run from 385 to 490 under Rallying Cry (84 swings, 3 warlocks), mean 445, and from 422 to 527 under Blessing of
  Might (114 swings, 3 warlocks), mean 468. One Infernal went from 324 to 427 without the blessing to 422 to 526 with it.
  The blessing without its talent gives 220 and would end at 511.
- Armor: the hunter pets' and paladins' hits on it agree, at 9,615 and 9,619 with their coarser rounding.
- Spell power: the clean swings fall by 0.024 ± 0.019 for each point, over medians of 1,309 to 1,744. A demon that took
  57% of it as attack power would gain 0.21.
- Command: the orc's 5% does not reach it. The lowest clean swing is 324 on 6 of 41 Infernals of orcs, who are the
  warlocks with a Blood Fury in the log, as on 7 of 68 of the others. 5% more would give 340.
- Talents: 25 warlocks with 0/21/40 read 374.4 ± 1.7, and 2 with 40/0/21 read 405.5 ± 13.7 over 13 swings.
- Immolation takes the target's bonuses. With Curse of the Elements and Misery on the boss a full tick lands for 40 to 42.
- Immolation loses 7.5% of its landed damage on bosses to partial resists.
- Immolation never crit in 13,592 events. The landing hit read 301 once and 200 on every other hit.

## Attack table

Per cent of swings and of Immolation's ticks by the target's level. The level 73 targets are bosses of an encounter.

| Target level | Swings |  Hit | Glancing | Miss | Dodge | Crit | Parry | Block | Immolation's ticks | Missed |
| ------------ | -----: | ---: | -------: | ---: | ----: | ---: | ----: | ----: | -----------------: | -----: |
| 70           |    114 | 46.5 |      5.3 | 36.0 |   1.8 |  8.8 |   1.8 |   0.0 |              1,530 |    1.2 |
| 71           |     70 | 45.7 |     12.9 | 25.7 |   7.1 |  4.3 |   2.9 |   1.4 |                798 |    5.0 |
| 72           |     83 | 66.3 |     14.5 |  6.0 |   4.8 |  3.6 |   3.6 |   1.2 |                256 |    3.5 |
| 73           |  7,071 | 58.1 |     22.9 |  6.4 |   7.1 |  3.0 |   1.9 |   0.5 |              9,409 |   15.7 |

- Miss at level 73: 7.2% (2,945 swings) without a Balance druid's Faerie Fire on the boss and 5.9% (4,126) with it. The
  sim's table gives 8% for an attacker with no hit.
- Crit at level 73: 2.2% (3,081 swings) without Judgement of the Crusader on the boss and 3.6% (3,990) with it.
  It reads 4.3% on players (328 swings), which fits 5% crit with 3 points lost to a boss. The sim's table takes 4.8 points
  off, so 2.2% there needs 7%.
- Glancing: a glancing blow deals 0.751 of a hit (1,306 blows), where the sim's table gives 0.75. A crit deals 2.0.
- Spells: Immolation misses 15.1%, 15.7% and 16.1% for warlocks with 100 to 149, 150 to 199 and 200 to 249 spell hit
  rating. The warlock's hit does not reach it. In raids with no Totem of Wrath it misses 16.7% (840 ticks).
- Levels 70 to 72: too few swings to read a table from.

## The summon

- Order: the warlock's cast ends, the Infernal appears 1.0 s later (42 of 42), and Subjugate Demon (20882) goes on it at
  that moment. It lands 0.1 s after that. The cast itself takes 1.76 to 2.0 s in 30 of 32 and
  1.27 and 1.38 s in the others, so haste shortens it.
- Demonic Sacrifice: Touch of Shadow stays up. Shadow Bolts cast while the Infernal is out read 1.15 times the spell's
  damage at the spell power of the cast, or 1.22 with 4 pieces of Malefic Raiment (1.15 x 1.06), in 108 of 108 records of
  93 warlocks with 0/21/40 (3,738 bolts). 39 of them summoned it inside a fight. Four cast before and after the summon in
  one fight and read the same.
- Demonic Sacrifice's end: no summon removes the effect. In 22 of 22 lives where its end is logged, it ends at the
  warlock's own death.
- Demon out: while an Infernal serves, no other demon of its warlock deals damage. In one summon the warlock's Imp
  loses its Blood Pact on five players as the cast ends, 1.0 s before the Infernal appears. In another the Imp had last hit
  35 s earlier.
- Cooldown: the shortest time between two casts of one warlock is 62 minutes (3 pairs with both casts logged).
- Use: 99 of the 139 Infernals start on Supremus, 29 in Hyjal and 1 on Akil'zon. 38 are summoned inside a boss fight, 29
  of them in the first 10 s, and 91 before the pull. 10 start on trash.

How the 139 Infernals ended:

| End                                                      | Count |
| -------------------------------------------------------- | ----: |
| the Infernal died                                        |    64 |
| the warlock died                                         |    26 |
| Subjugate Demon ran its 5 minutes                        |     5 |
| it ended 250 to 295 s after the first act, summon unseen |    12 |
| it ended 116 to 239 s after the first act, summon unseen |     6 |
| it ended early, at 261 s                                 |     1 |
| no end logged                                            |    25 |

- Early end: 1 in 145 minutes over the 46 Infernals whose summon is logged. In the sim it can serve all 5 minutes.
- Afterwards: a freed Infernal turns on the raid. All 210 swings after the end hit players and their pets, none a boss.
  After another Subjugate Demon it goes back to the boss.

## Raid buffs

| Buff                                | Reaches it | Effect on its swing                              |
| ----------------------------------- | ---------- | ------------------------------------------------ |
| Bloodlust and Heroism               | 111 of 111 | 30% faster                                       |
| Greater Drums of Battle             | 26 of 32   | none, 2.87 s on 57 of 59 gaps                    |
| Rallying Cry (Hyjal)                | yes        | 61 damage                                        |
| Blessing of Might                   | 39 of 131  | 98 damage, cast on it before the pull            |
| Blessing of Kings, Mark of the Wild | 33 and 20  | more health, attack power from strength not read |
| Moonkin Aura, Blood Pact            | yes        | none seen, Immolation does not crit              |

- Bloodlust and drums: the count is of the times the buff came up on the warlock and on its Infernal together.
- Target debuffs: Expose Weakness adds about 125 damage to its swing and improved Hunter's Mark about 41.
- Battle Shout, Trueshot Aura, Ferocious Inspiration, Unleashed Rage and Leader of the Pack: never seen on an Infernal,
  and never gained by one of these warlocks while its Infernal was out. Whether they reach it is not measured.
- Totems: the logs do not write the auras of Strength of Earth, Windfury and Grace of Air for anyone.

## What the reports do not settle

- The attack power the Infernal starts with. The swing holds it.
- Soul Link, Master Demonologist and Demonic Knowledge: every warlock read has 0/21/40, 40/0/21 or 38/0/23, too few
  points in Demonology for them. The logs do not show which of the 0/21/40 took Unholy Power. WoWSims Forever's logs
  (its #1875) show no harder hits on five Infernals whose warlocks have all of them, and the sim gives it none.
- A demon that is out goes away at the summon: one case shows it.
- Whether the next demon summoned ends Subjugate Demon.
- The exact miss and crit with no debuff on the boss. Some are not in the log, so the shares above are close, not clean.

## Reports

1c4PaTmtGnBrh6d9 1wyAkzCGmVaR8PMT 2ZjyqV4PDxcGLXKg 2jBQpbrMtYGCykc7 3FN6pC2AxXnR4Hv1 3HG7cvTF1BLznANY
3qKrRaj7CBJnVQGy 4WNjmRcC9fh23XQF 4hJLtPCZyYArM1kz 4rBvdKk6mJL1DYa2 6YRrQmqX8kFLCJ7z 6nRzAxabFZCwJrHV
7T2LC6Nhbvn8Jqyr 9N8ygcmqYTVGZrDK 9kPa23r6gLM7T84z ABncQbjgFXxLYDPr AqcVBx1DyvP8Jnh9 AvCywgGtDLbjXmBH
B96p8wFLZJNjPG2k BQbaw2FNr9jT1M8K CLqTp6NVfcz2X9ZM CdkhG3TRycnwKrZg D843aXhBt21vRYjL DFqHN4LhkR89mvjP
FN31hvxacbj8mwPW FdkGqfmXQ2NDpPWv GN1pnjz7862TvhD3 GQR3pWghZPNrJa9K HJDVg6Gk3qmCY8Kc HpCPTkafAygcrKt7
JX7dtMg3jG2Zz1q8 JrC3BYfTKaFZWMNc KmxPZQ7VB8nDLwTj LD2J8FY6WqVQRjdA LzT7JjRWAnqZtvx1 MPaWrznfXAtVvpHw
MrqGKby2tLHVzW79 NDWGdPbtTZ6j4zyV NRbMcadCgyQPWJrm NX3cjZQzJkahwFvR Nwm26XA8PvBR7yjV PtZ32hjRbyFcD4nw
QqAL8BT64FaWzZCk RZwrFqxTzvLhyH94 RdK1QfmpCPFnYgh8 RjMXnZKytHrbvpCW Ry8tT9xNFdDCAB7G VFWcrymwAzBGY8DX
VMdNZvy7x3nQ4Wg9 Vb3MYRNQyrHn8amL VrZwF3WnaRA2qtN8 WtDYwhdHmaAgbGTQ XLpZ9Pt8wAGBa4Jv Y8fCjGBxKz2Q9W7h
YDQ7vky3xZ6N8cGr YK8CfRN4jXHdvcA3 YcDzkdyVb9HNmJ8B YfaXM7PNKm4RzDyt ZchNYftGvFHdDr4W Zrc3Vvy8Dfn2JmNt
apFMQ6wDJNg4h8zq br1LtvPQxnjMyHfW cH7JgbyB3jvPQFAp dP1CR7Gp24TXBFKb dZBMPxazhpyLYCXF dgyCkp2vaYGBhXzn
dt8XKvcCRpWFqZY1 fha9djWBJArbcp4X gNp2AvTZczJCjKnG gv9Q73APfHYCKhLw had9BmGycNYQ4Fzq hm9BYrqzp1NHZjCf
htCKNyG736H9mqVd jxDa2HyKdXVfbWpw kt6Fp3xhbTBRDGQK mGV6y4D3QRa2djc7 mVBtwa3CAckKq8P9 pcDvh9Rt46LQjXNF
pgy9tHGFBbTLCvzd rQTmCc4n3DzbqVKp rhzmcbv3d6DnVW4p tLWdzQRgHhcb7XN3 tQVFPxr2z4BTaCgA tZpk1mz2PRTjX79y
tjb1hca8DKVpx7Jy vDLfhTFKJMgrQyxV vhNaC2Lcw68mDJHd vnwF3y6GYcWBKAm4 xNnP9T1WwcqmVzyR zJZfKTYAWG7b9rxv
zN8gHX6LRAb2tfFc
