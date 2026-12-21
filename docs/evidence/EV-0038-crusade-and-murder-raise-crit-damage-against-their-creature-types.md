# EV-0038: Crusade and Murder raise crit damage against their creature types

- Claim: Crusade (31866–31868) and Murder (14158, 14159) scale the base crit multiplier by their damage percent
  against the creature types they name, on top of the damage bonus and before additive crit talents such as
  Lethality, as Beast Slaying does (EV-0010).
- Sources: within-fight pairs for paladins: XkCNyp2zrMKTdnfG:2,4,29,32,37,52, HBvA7kKVNqp62FGc:2,50,
  J9tw41MHvbqA8a3x:3, JQv9tHcYCTN741nR:3,61, Lv4NW2kaTzmdBbQr:14,55, TNGJg7pHYntvwxqr:32,43,44,
  b3nd6twqZMcgP4Dr:9, tGq7pCLfYmjnVgN4:16,17. Pooled counts: every fight of those reports and of 3cWq9bkxHaZwnPVC,
  9zkKRXDWPA7r4J6a, CTfz9Ap4MQcNnJYm, Lt2agJVTpNjnG4wB, MVczL1QrxFp3dYJN, PFbpZ8N3L4dKkDYf, VywcXGt8gZzkW3dJ,
  W7gDF6jcA28VhYmz, dLnr7vKaFZJ4b3fx, fbJzk8tXnP2g1LCp, gy92Qw8XtfDzhcJp, mhH8FajV1w7D9AbX, yJQ3CYrdvMHbFZKz
  (21 reports, Karazhan to Black Temple and Zul'Aman). The rogue within-fight pairs come from 14 of these reports.
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: none yet (issue #591)

A damage event's `unmitigatedAmount` is its amount before the crit and the target's modifiers (EV-0010). Divide a
crit's `amount` by its `unmitigatedAmount`. Divide that by the same ratio of the nearest clean hit of the same source,
ability and target in the same fight, no more than 15 s away. The result is the crit multiplier, exact to the integer
rounding of the two amounts (about ±0.002 a crit). A 3 % step is therefore read crit by crit, and no sample size for
weapon-damage variance applies. Count only hits and crits with no absorb, resist, block or overkill, and no ticks.
Take the creature types from Wowhead's TBC tooltips before the count. Wowhead's TBC data lists Gruul, the
Gronn-Priests and the ogres of Gruul's Lair as Humanoid.

Make two reads:

- Within one fight: the median crit multiplier of a player against the talent's creature types over the median against
  other targets. The fight counts when both sides have three crits or more. One fight is one set of gear and talents,
  so the meta gem and talent rank cancel.
- Pooled: the step, the crit multiplier over 2 (1.5 for Judgement of Righteousness) times 1.03 when the player wears a
  crit-damage meta (Relentless Earthstorm 32409, Chaotic Skyfire 34220). Take the meta and the talent tree totals
  from the player's CombatantInfo of that fight. Leave out fights without one. Round the step to a level when it lies
  within 0.004 of it. Read holy seal and judgement crits from the crit's own ratio against {1.00, 1.05} × the level,
  since Misery switches the hit ratio between 1.00 and 1.05 within a fight.

Within-fight pairs:

| Players                                                                   | Fights | Ratio, median | Fights within 1 % of the median | Other targets                                          |
| ------------------------------------------------------------------------- | ------ | ------------- | ------------------------------- | ------------------------------------------------------ |
| Paladins with 18+ points in Retribution or Protection builds with Crusade | 23     | 1.0298        | 20                              | beasts, mechanicals, giants, Kael'thas's weapons       |
| Rogues with 19+ points in Assassination, white swings                     | 127    | 1.0198        | 113                             | demons, undead, elementals, mechanicals, not specified |

Pooled steps, paladins (white swings, Crusader Strike, seals, judgements):

| Retribution points | Targets       | Crits | 1.00 | 1.03  | other levels | unclassified |
| ------------------ | ------------- | ----- | ---- | ----- | ------------ | ------------ |
| 18 or more         | Crusade types | 4,667 | 225  | 3,435 | 161          | 846          |
| 18 or more         | other         | 722   | 593  | 10    | 14           | 105          |
| 15 or fewer        | Crusade types | 308   | 199  | 4     | 23           | 82           |
| 15 or fewer        | other         | 70    | 38   | 0     | 8            | 24           |

Where the factor enters (crits within 1 % of the group median):

| Case                                                       | Crits  | Median | Base × meta × talent                     | Factor added to the base, or on the whole crit |
| ---------------------------------------------------------- | ------ | ------ | ---------------------------------------- | ---------------------------------------------- |
| Paladin white swing or Crusader Strike, meta, Crusade type | 2,034  | 2.1218 | 2 × 1.03 × 1.03 = 2.1218                 | 2 × 1.06 = 2.1200                              |
| Rogue white swing, meta, Murder type                       | 14,598 | 2.1014 | 2 × 1.03 × 1.02 = 2.1012                 | 2 × 1.05 = 2.1000                              |
| Rogue Sinister Strike (Lethality 5/5), meta, Murder type   | 1,779  | 2.4315 | (2 × 1.03 × 1.02 − 1) × 1.3 + 1 = 2.4316 | 2.378 × 1.02 = 2.4256                          |
| Rogue Sinister Strike, meta, other                         | 1,503  | 2.3780 | (2 × 1.03 − 1) × 1.3 + 1 = 2.3780        | —                                              |

- Crusade: a paladin's crits against Humanoid, Undead, Demon and Elemental targets deal 1.03 times the crit multiplier
  the same paladin deals to other targets in the same fight (1.0298, 23 fights). The factor shows on white swings,
  Crusader Strike, Seal of Blood, Seal of the Martyr, Seal of Command, their judgements, and the 1.5 spell crits of
  Judgement of Righteousness: 83 of 95 classified crits read 1.03 on Crusade types, 13 of 13 read 1.00 on others.
- Crusade, the three fights that miss: XkCNyp2zrMKTdnfG:32 (0.9974), tGq7pCLfYmjnVgN4:17 (0.9932) and
  XkCNyp2zrMKTdnfG:52 (1.0896). Their misses are white swings and Crusader Strikes paired with a hit from before an
  armor change. The seal crits of the same fights read the expected levels: Shadowmoon Riding Hound 2.063 and 2.062
  against Shadowmoon Houndmaster 2.124, Underbog Colossus 2.001, Promenade Sentinel 2.060.
- Crusade, no talent: paladins with 15 points or fewer in Retribution cannot take Crusade, and they read 1.00 on both
  target groups.
- Crusade, rank: no player's crits cluster at 1.01 or 1.02. Every rank seen is 3/3, the Protection builds with 18–21
  Retribution points included.
- Crusade, a worn meta that reads one step low: Elfadinn's CombatantInfo (HBvA7kKVNqp62FGc fights 47, 83, 84, 93)
  shows Relentless Earthstorm and Retribution talents, yet the crits read 2.06 on Crusade types, and fight 50 reads
  2.06 against 2.00 on a beast, as without a meta. The cause is not checked; the within-fight pairs do not depend on
  it.
- Murder: a rogue's crits against Humanoid, Giant, Beast and Dragonkin targets deal 1.02 times the crit multiplier the
  same rogue deals to other targets (1.0198, 127 fights, white swings).
- Murder, no talent: the control is thin. One rogue with no Assassination points (0/31/30, gy92Qw8XtfDzhcJp) reads
  2.06 against Kael'thas, the meta alone. The same rogue reads 1.05 over that on Kael'thas's weapons and on
  Phoenix-Hawks, and an 11/41/9 rogue (PFbpZ8N3L4dKkDYf) reads 1.05 over its meta in Gruul's Lair. No talent or gem
  explains this 1.05.
- Order: the talent factor multiplies the base crit multiplier together with the 3 % meta, and Lethality scales the
  bonus above 100 % after both. Sinister Strike reads 2.4315; that order predicts 2.4316, and the factor on the whole
  crit predicts 2.4256.
- Damage bonus: seal hits read 1.00 or 1.05 (Misery) on both creature groups. The talents' damage bonus is applied on
  the attacker's side, inside `unmitigatedAmount`, so these logs cannot show it.
- Gruul the Dragonkiller and Gronn-Priest: they read as Crusade types (Sweepies 2.1222 over 36 crits, the same
  player's beasts 2.06). This fits Wowhead's TBC type, Humanoid. Morogrim Tidewalker and Underbog Colossus, Giant, read
  as other types.
- Reliquary of Souls essences and Kael'thas's weapons: no creature type (Not specified). They read as other types for
  both talents.
