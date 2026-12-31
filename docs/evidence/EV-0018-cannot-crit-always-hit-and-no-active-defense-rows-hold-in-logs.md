# EV-0018: Cannot-crit rows never crit, and always-hit rows never miss, dodge or get parried

- Claim: Blizzard, Hurricane, Volley, Rain of Fire, Hellfire Effect, Sweeping Strikes, Lightning Shield and
  Shadowguard hits never crit; Stormstrike, Judgement of Blood, Sweeping Strikes (26654) and Ignite never miss and are
  never dodged, parried or blocked; Judgement of Blood still takes partial resists.
- Sources: the reports, fights and actors EV-0015 lists
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-07 to 2026-12-17
- Pull request: #579

Take every damage event of the rows the spell store marks Cannot Crit (attr2 0x20000000), Always Hit (attr3 0x40000)
or No Active Defense (attr0 0x200000), and count the hit types: 0 miss, 1 hit, 2 crit, 4 block, 7 dodge, 8 parry,
10 immune, 14 full resist, 16 and 17 partial resist.

| Spell (id)                            | Store bits                    | Events | Crits | Miss or full resist | Dodge, parry, block |
| ------------------------------------- | ----------------------------- | -----: | ----: | ------------------: | ------------------: |
| Blizzard (42198, 42208, 42212, 42213) | cannot crit                   |  78698 |     0 |                 871 |                   0 |
| Hurricane (42230, 42233)              | cannot crit                   |  19657 |     0 |                 231 |                   0 |
| Sweeping Strikes (12723)              | cannot crit                   |  10854 |     0 |                   0 |                   0 |
| Hellfire Effect (27214, 11682)        | cannot crit                   |   2625 |     0 |                  32 |                   0 |
| Volley (42234)                        | cannot crit                   |   2071 |     0 |                 106 |                   0 |
| Rain of Fire (42218)                  | cannot crit                   |   1109 |     0 |                  12 |                   0 |
| Lightning Shield (26372)              | cannot crit                   |    160 |     0 |                  13 |                   0 |
| Shadowguard (28385)                   | cannot crit                   |     63 |     0 |                   1 |                   0 |
| Sweeping Strikes (26654)              | cannot crit, always hit       |   1150 |     0 |                   0 |                   0 |
| Stormstrike (32175, 32176)            | always hit, no active defense |   9867 |  3662 |                   0 |                   0 |
| Judgement of Blood (31898)            | always hit, no active defense |    631 |   323 |                   0 |                   0 |
| Ignite (12654, tick)                  | always hit                    |   1403 |     0 |                   0 |                   0 |

- Cannot crit: 0 crits in about 116000 hits over 8 spells.
- Always hit: 0 misses, full resists, dodges, parries or blocks in 13051 hits of Stormstrike, Judgement of Blood,
  Sweeping Strikes and Ignite.
- Judgement of Blood: it takes partial resists (EV-0015), so the always-hit bit removes the miss roll and leaves the
  partial resist.
- Blizzard, Hurricane, Volley, Rain of Fire, Hellfire Effect: they miss or fully resist on 1 % to 5 % of hits, so
  cannot-crit rows keep their miss roll.
