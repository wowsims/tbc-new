# EV-0015: Binary spells, Shadowburn and the paladin damage shields take no partial resist

- Claim: A landed hit or tick of Mind Flay, Frostbolt, Insect Swarm, Earth Shock, Judgement of Righteousness, Cone of
  Cold, Frost Nova, Wound Poison, Thunderfury, Death Coil and Drain Soul takes no partial resist, and neither does one
  of Shadowburn, Holy Shield, Retribution Aura, Blessing of Sanctuary, Thorns, Avenger's Shield or Ignite; Judgement of
  Blood, Judgement of Command, Lightning Shield and Shadowguard take partial resists at their school's rate.
- Sources: whole-report damage of every player in PFbpZ8N3L4dKkDYf, XkCNyp2zrMKTdnfG, HBvA7kKVNqp62FGc,
  W7gDF6jcA28VhYmz, yJQ3CYrdvMHbFZKz, J9tw41MHvbqA8a3x, mhH8FajV1w7D9AbX, Lt2agJVTpNjnG4wB (Black Temple and Hyjal),
  9zkKRXDWPA7r4J6a, 3cWq9bkxHaZwnPVC, tGq7pCLfYmjnVgN4, JQv9tHcYCTN741nR, VywcXGt8gZzkW3dJ, gy92Qw8XtfDzhcJp,
  CTfz9Ap4MQcNnJYm (Serpentshrine and Tempest Keep), TNGJg7pHYntvwxqr, Lv4NW2kaTzmdBbQr, MVczL1QrxFp3dYJN,
  fbJzk8tXnP2g1LCp, b3nd6twqZMcgP4Dr (Zul'Aman), all fights; and the whole event streams of actors 9, 11, 13, 15 and 35
  in C6hAv4gX2pzqjRJF, 23 and 35 in xY8DQrLjcqPNXpT3, and 4, 17, 18, 36 and 39 in Y4d9hWG1LVmTzayr
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-07 to 2026-12-17
- Pull request: #581

Take every landed damage event (hit types 1, 2, 16 and 17) a player or pet deals. Count it as partially resisted when
its hit type is 16 or 17 or its `resisted` field is above 0. Keep a periodic tick apart from a direct hit of the same
spell id by the event's `tick` field.

Pair each spell with a control of the same caster, the same enemy and the same school: that caster's other landed
hits on that enemy in that school, leaving out every spell this file lists as taking no partial resist. Use a pair
only when its control holds at least 20 landed hits. The expected count is each pair's landed hits times its control's
partial share, summed over the pairs. Where a caster has no same-school control on the enemy (Thorns, Thunderfury,
Wound Poison, the area spells on trash), take the control from every caster's hits on that enemy in that school.

| Spell (id; tick or direct)           | Landed | Partials | Expected, same caster (pairs) | Expected, all casters |
| ------------------------------------ | -----: | -------: | ----------------------------: | --------------------: |
| Mind Flay (25387, tick)              |  19551 |        0 |                    2923 (531) |                  2942 |
| Frostbolt (27072)                    |  15972 |        0 |                      233 (78) |                   416 |
| Insect Swarm (27013, tick)           |   5589 |        0 |                       76 (58) |                   784 |
| Earth Shock (25454)                  |   4472 |        0 |                      50 (144) |                   447 |
| Judgement of Righteousness (27157)   |   4632 |        0 |                     400 (706) |                   414 |
| Cone of Cold (27087)                 |   2581 |        0 |                       27 (85) |                    41 |
| Frost Nova (27088)                   |   1286 |        0 |                       17 (68) |                    23 |
| Wound Poison (27189)                 |    776 |        0 |                        59 (3) |                   106 |
| Thunderfury (21992)                  |    580 |        0 |                             — |                    45 |
| Death Coil (27223)                   |    186 |        0 |                      23 (116) |                    25 |
| Drain Soul (27217, tick)             |    167 |        0 |                       10 (77) |                    12 |
| Shadowburn (30546, 17877)            |    657 |        0 |                      58 (305) |                    68 |
| Holy Shield (27179)                  |  13988 |        0 |                     855 (703) |                   877 |
| Retribution Aura (27150)             |  14028 |        0 |                     425 (251) |                   468 |
| Blessing of Sanctuary (27169, 27168) |  15129 |        0 |                     873 (563) |                   936 |
| Thorns (26992)                       |  19838 |        0 |                             — |                  1609 |
| Avenger's Shield (32700)             |    951 |        0 |                      63 (349) |                    64 |
| Ignite (12654, tick)                 |   1402 |        0 |                      175 (54) |                   190 |
| Judgement of Blood (31898)           |    631 |      103 |                      82 (115) |                    88 |
| Judgement of Command (20467, 27171)  |     82 |       12 |                       10 (36) |                    12 |
| Lightning Shield (26372)             |    145 |       22 |                             — |                    14 |
| Shadowguard (28385)                  |     62 |        6 |                        8 (26) |                     9 |

- Mind Flay: 0 partials in 19551 ticks (22 priests, 20 reports), where Shadow Word: Pain and Vampiric Touch ticks of
  the same priests on the same enemies give about 2900.
- Frostbolt, Insect Swarm, Earth Shock, Judgement of Righteousness, Cone of Cold, Frost Nova, Death Coil, Drain Soul: 0
  partials each, with 10 to 400 expected.
- Wound Poison and Thunderfury: 0 of 776 and 0 of 580, where other casters' nature hits on the same enemies give 106
  and 45.
- Shadowburn: 0 of 657 (43 warlocks with rank 8, 17 reports), with 58 expected from the same warlocks' Shadow Bolts
  on the same enemies.
- Holy Shield, Retribution Aura, Blessing of Sanctuary: 0 in about 43000 hits, with about 2150 expected from the same
  paladins' Consecration and other holy hits on the same attackers.
- Thorns: 0 of 19838, with 1609 expected from other casters' nature hits on the same attackers.
- Avenger's Shield: 0 of 951, with 63 expected.
- Ignite: 0 of 1402 ticks, with 175 expected from the same mages' fire hits.
- Judgement of Blood and Judgement of Command: partials at the control's rate (103 against 82, 12 against 10).
- Lightning Shield and Shadowguard: partials at the rate of other nature and shadow hits on the same attackers.
- Blast Wave (33933) and Dragon's Breath (33043): 0 of 22 and 0 of 11, with about 1 expected; too few to read.
