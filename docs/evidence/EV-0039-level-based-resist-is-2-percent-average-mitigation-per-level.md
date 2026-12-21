# EV-0039: Level-based resist is 2% average mitigation per level, added on top of the target's resistance

- Claim: A level 73 boss with no resistance takes 6% average mitigation from a level 70 caster's non-binary spell
  damage, on direct hits, periodic ticks, pets and melee-table magic alike (resistCoeff 0.08), and a level 71 target
  takes 2%. No Curse of the Elements, Curse of Shadow or Spell Penetration lowers it. Against a target with
  resistance the same 0.08 adds to the resistance left after curses and Spell Penetration, over 350.
- Sources: whole-report damage of every player in JQv9tHcYCTN741nR, tGq7pCLfYmjnVgN4, 3cWq9bkxHaZwnPVC,
  9zkKRXDWPA7r4J6a, CTfz9Ap4MQcNnJYm, VywcXGt8gZzkW3dJ, gy92Qw8XtfDzhcJp (Serpentshrine and Tempest Keep),
  HBvA7kKVNqp62FGc, J9tw41MHvbqA8a3x, Lt2agJVTpNjnG4wB, PFbpZ8N3L4dKkDYf, W7gDF6jcA28VhYmz, XkCNyp2zrMKTdnfG,
  yJQ3CYrdvMHbFZKz, mhH8FajV1w7D9AbX (Black Temple and Hyjal), b3nd6twqZMcgP4Dr, fbJzk8tXnP2g1LCp, TNGJg7pHYntvwxqr,
  MVczL1QrxFp3dYJN, Lv4NW2kaTzmdBbQr (Zul'Aman), every boss fight; with each report's enemy Curse of the Elements and
  Curse of Shadow debuffs and its CombatantInfo. Gathios the Shatterer's Chromatic Resistance Aura (41453) from the
  enemy buffs of Illidari Council fights HBvA7kKVNqp62FGc 77, 80, 81; J9tw41MHvbqA8a3x 58; Lt2agJVTpNjnG4wB 60;
  PFbpZ8N3L4dKkDYf 65; W7gDF6jcA28VhYmz 11, 12, 13; XkCNyp2zrMKTdnfG 53, 54; yJQ3CYrdvMHbFZKz 8. Supremus fights
  HBvA7kKVNqp62FGc 24, J9tw41MHvbqA8a3x 13, Lt2agJVTpNjnG4wB 10, PFbpZ8N3L4dKkDYf 16, W7gDF6jcA28VhYmz 2,
  XkCNyp2zrMKTdnfG 17, yJQ3CYrdvMHbFZKz 2. Fathom-Guard levels from JQv9tHcYCTN741nR fight 27; Fathom-Guard fights
  JQv9tHcYCTN741nR 27 and tGq7pCLfYmjnVgN4 43 to 47
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: not recorded

Take every landed damage event (hit types 1, 2, 16 and 17) that a player, or a player's pet or totem, deals to an NPC
that Warcraft Logs marks as a boss. Keep a periodic tick apart from a direct hit of the same spell by the event's `tick`
field. Leave out every spell EV-0015 lists as taking no partial resist, and Shadowfury, Hurricane and Starshards.

Read the resist step from `resisted / unmitigatedAmount` and round it to the nearest quarter. The combat log's
`resisted` is a quarter, a half or three quarters of the hit's base damage, before crits and before the target's
damage-taken modifiers (Curse of the Elements, Misery, Shadow Weaving). The step itself comes off the final damage:
paired with the same caster's last full hit of the same spell on the same target within 5 s, a non-crit partial
keeps 0.7502, 0.5002 and 0.2502 of that hit's `amount / unmitigatedAmount` (2760, 1285 and 255 pairs). So
`resisted / (amount + resisted)` understates the step whenever a crit or a damage-taken debuff applies. The mean
resisted share is the mean of the steps over all landed hits. Paladin holy damage often reads off-quarter (926
Consecration ticks), so round it and cap it at three quarters.

A target counts as level 73 when the share of the players' white swings on it that glance is that of the other
bosses (0.21 to 0.30). The three Fathom-Guards glance on 0.09 to 0.13 of swings. The `includeResources` events of
JQv9tHcYCTN741nR fight 27 give them level 71 and Fathom-Lord Karathress level 73. Leave out:

- bosses with fewer than 300 player white swings, whose level the glance share cannot tell
- the whole Illidari Council, because Chromatic Resistance Aura is an area aura
- Supremus in fire

A curse is up on a hit when the hit falls between that curse's apply and remove on the hit's target. A caster's
Spell Penetration is the sum over their CombatantInfo gear of the item, enchant, gem and set spells that lower a magic
school's resistance (aura 123). The CombatantInfo talents give only points per tree, so Arcane Subtlety is not
counted. Confidence intervals are the 2.5% and 97.5% points of 1000 bootstrap draws over (report, caster). The sim's
steps are `partialResistRollThresholds` at resistCoeff 0.06 (4.50% mean, 0/25/50/75 = 86.3/9.9/3.2/0.5%) and 0.08
(6.00%, 81.8/13.2/4.3/0.7%).

## Level 73 bosses with no resistance

| Hits                                |  Landed | Casters | Mean resisted share | 0/25/50/75 %      |
| ----------------------------------- | ------: | ------: | ------------------- | ----------------- |
| Direct, every school                |  64,208 |     287 | 6.02% [5.91, 6.12]  | 83.0/10.9/5.1/1.0 |
| Direct fire                         |   4,220 |     125 | 5.68% [5.33, 6.04]  | 84.0/10.2/4.9/0.9 |
| Direct frost                        |     612 |      30 | 6.82% [5.99, 7.81]  | 81.5/11.4/5.2/1.8 |
| Direct shadow                       |  22,201 |      93 | 6.04% [5.86, 6.22]  | 83.0/10.9/5.2/1.0 |
| Direct arcane                       |  21,138 |      69 | 5.99% [5.84, 6.12]  | 83.1/10.9/5.0/1.0 |
| Direct nature                       |  15,420 |      65 | 6.06% [5.83, 6.27]  | 82.9/11.0/5.1/1.0 |
| Direct holy                         |     617 |      46 | 6.89% [5.76, 8.01]  | 81.7/10.5/6.3/1.5 |
| Direct, a curse up (cursed schools) |  40,062 |     203 | 6.06% [5.93, 6.19]  | 82.9/10.9/5.2/1.0 |
| Direct, no curse (cursed schools)   |   8,109 |     148 | 5.67% [5.43, 5.93]  | 83.9/10.6/4.6/1.0 |
| Direct, no curse and no penetration |  11,800 |     158 | 5.97% [5.69, 6.21]  | 83.1/11.0/4.8/1.1 |
| Ticks, every school                 |  56,080 |     281 | 5.95% [5.82, 6.05]  | 83.2/10.8/5.0/1.0 |
| Pets and totems                     |  10,400 |      93 | 5.75% [5.48, 6.03]  | 83.5/10.8/4.9/0.8 |
| Seals, judgements, poisons          |  14,696 |      60 | 6.12% [5.84, 6.39]  | 82.7/11.0/5.2/1.0 |
| Every kind                          | 145,384 |     392 | 5.98% [5.91, 6.06]  | 83.1/10.9/5.1/1.0 |
| Direct, level 71 Fathom-Guards      |   1,648 |      18 | 1.96% [1.61, 2.30]  | 94.4/3.3/2.2/0.0  |
| Ticks, level 71 Fathom-Guards       |   2,220 |      20 | 2.12% [1.73, 2.31]  | 93.9/3.8/2.3/0.0  |

- Direct hits: 6.02% [5.91, 6.12] in 64,208 hits, against 6.00% at resistCoeff 0.08 and 4.50% at 0.06. Each school
  reads 5.7% to 6.9%, and crits read as non-crits (6.03% and 6.01%).
- Direct hits, read as `resisted / (amount + resisted)`: 4.77% per hit and 3.73% weighted by damage. That understates
  the 6.02% the steps give.
- Curses: no consistent effect. Within each boss and school, a curse moves direct hits by +0.50 points (57 cells) and
  ticks by −0.28 points (45 cells). Nature, which no curse lowers, reads 6.06%.
- Spell Penetration: on these bosses casters with some read as casters with none in each school. Direct shadow reads
  6.06% and 6.03%, arcane 5.93% and 6.07%, nature 6.10% and 5.99%, fire 5.64% and 5.70%. The 137 casters with 100 or
  more direct hits give a step chi-square of 383 on 411 degrees of freedom against the pooled shares. The same
  penetration lowers Gathios's resistance as it should (next section).
- Arcane Subtlety: not countable. Arcane Blast reads 6.03% (16,799 hits, 47 casters); 12,723 of these hits are from
  mages with 30 or more arcane points.
- Periodic ticks: 5.95% [5.82, 6.05] in 56,080 ticks, as direct hits. Each tick rolls on its own: 16.6% partials
  after a partial tick and 16.8% after a full one (48,636 pairs of the same spell on the same target within 4 s).
  Shadow Word: Pain reads 17.8% and 16.3%, Vampiric Touch 18.5% and 16.9%. Casters' tick means spread more than
  chance would make them (chi-square 666 on 417 degrees of freedom), so the tick interval is narrower than it should
  be.
- Level 71 targets: 1.96% [1.61, 2.30] for direct hits and 2.12% [1.73, 2.31] for ticks, against 2.00% for 2% per
  level and 1.50% for resistCoeff 0.02.
- Step shape: the steps read 83.0/10.9/5.1/1.0% against 81.8/13.2/4.3/0.7% at resistCoeff 0.08. The mean fits, but
  the logs give fewer quarter resists and more half and three-quarter resists (chi-square 429 on 3 degrees of
  freedom). The level 71 rows show the same lean (3.3/2.2% against 4.4/1.4% at resistCoeff 0.027).
- Kael'thas Sunstrider, fire: 3.32% [2.39, 3.99] in 490 hits (32 casters), where his other schools read 5.1% to
  5.8%. Leaving him out moves the direct mean to 6.04%.

## Targets with resistance

Gathios the Shatterer alternates Devotion Aura with Chromatic Resistance Aura, which game files give as 250 resistance
to every school (41453, base points 249). Leave out his hits within 2 s of an aura change. Each hit's prediction
uses its caster's Spell Penetration and the curse on the target. Model A is resistCoeff `max(0, R − curse −
penetration) / 350 + 0.08`. Model B drops the 0.08 whenever resistance is left.

| Hits, Gathios with the aura up | Landed | Casters | Mean resisted share   |      A |      B |
| ------------------------------ | -----: | ------: | --------------------- | -----: | -----: |
| Direct nature                  |    574 |      12 | 52.40% [49.54, 55.52] | 53.83% | 48.85% |
| Direct shadow                  |  1,227 |      26 | 40.57% [37.57, 43.22] | 40.42% | 34.51% |
| Direct arcane                  |    515 |      11 | 38.06% [35.01, 40.73] | 39.41% | 33.51% |
| Direct fire                    |    193 |      21 | 41.06% [38.90, 45.07] | 40.36% | 34.51% |
| Pets nature                    |    156 |       4 | 58.49% [55.65, 62.70] | 57.27% | 52.71% |
| Pets fire                      |    250 |      11 | 41.50% [34.87, 46.32] | 39.90% | 34.05% |
| Direct shadow, no penetration  |    851 |      18 | 42.71% [40.38, 45.01] | 42.79% |        |
| Direct shadow, penetration 20+ |    202 |       5 | 33.54% [12.61, 42.68] | 32.15% |        |
| Direct nature, no penetration  |    119 |       2 | 57.77% [54.69, 61.36] | 57.27% |        |
| Direct nature, penetration 20+ |    361 |       6 | 49.58% [45.61, 51.62] | 52.42% |        |

- Gathios, direct hits and pets with the aura up: model A lies inside each row's interval and model B below it. The
  logs read 3.5 to 7.5 points above model B.
- Gathios, Spell Penetration: casters with 20 or more resist 8 to 9 points less than casters with none, near model
  A's 10.6 and 4.9 points.
- Gathios with the aura down: direct nature 6.46%, shadow 6.45%, arcane 5.13%, fire 6.72%, as on other bosses.
- Gathios, holy: Consecration ticks read 4.71% (191 ticks) and seals 6.39% (321 hits) with the aura up, so the aura
  adds no holy resistance.
- Gathios, ticks: Shadow Word: Pain 38.62% (A 37.93%), Vampiric Touch 36.74% (38.16%), Corruption 36.43% (35.86%),
  Curse of Agony 41.83% (43.94%) and Serpent Sting 58.59% (57.27%) meet the full resistance. Flame Shock reads 9.28%
  [7.67, 11.02] (221 ticks, 11 casters), Immolate 8.39% [7.03, 9.41] (155, 7) and Moonfire 11.07% [7.45, 15.00]
  (131, 3) where model A gives 41% to 44%; a tenth of the resistance with the full 0.08 gives 9.5% to 9.8%. Deadly
  Poison VII reads 14.67% (92 ticks, 2 rogues), which fits neither. Fireball's ticks read 36.70% (109 ticks, 2 mages).
  Too few casters and one resistance value: which ticks meet a reduced resistance, and by what factor, stays open.
- Supremus, fire: direct hits read 32.49% [29.44, 35.56] (187 hits, 27 casters) and pets 33.15% [31.23, 34.62]
  (405). Model A gives that for about 210 and 225 fire resistance with Curse of the Elements up. His Flame Shock and
  Immolate ticks read 8.95% [7.91, 9.87] (592), like Gathios's. His other schools read 6.2% to 6.4%.
- Step shape at high resistance: Gathios's direct hits read 11.1/29.2/37.1/22.6% against 8.2/30.3/41.6/19.9% from
  the sim's table at each hit's model A resistCoeff (2,509 hits).
