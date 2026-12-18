# EV-0017: Periodic ticks never crit, miss or fully resist, and take partial resists unless the spell is binary

- Claim: No periodic damage tick crits, misses or is fully resisted; a magic tick takes partial resists, except on the
  spells EV-0015 lists as taking none.
- Sources: the reports, fights and actors EV-0015 lists
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-07 to 2026-12-17
- Pull request: #579

Take every damage event with `tick` set that a player or pet deals, and count its hit types: 0 miss, 1 hit, 2 crit,
10 immune, 14 full resist, 16 partial resist, 17 partially resisted crit.

| Ticks                             | Events |  Hit 1 | Partial 16 | Immune 10 | Crit 2, 17 | Miss 0, full resist 14 |
| --------------------------------- | -----: | -----: | ---------: | --------: | ---------: | ---------------------: |
| All periodic ticks (69 spell ids) | 370227 | 346060 |      23583 |       584 |          0 |                      0 |

| Magic tick                |  Ticks | Partial share | Sources | Reports |
| ------------------------- | -----: | ------------: | ------: | ------: |
| Consecration (27173)      | 139959 |         5.1 % |      50 |      20 |
| Shadow Word: Pain (25368) |  26583 |        11.8 % |      37 |      20 |
| Deadly Poison VII (27187) |  17155 |        12.9 % |      33 |      20 |
| Vampiric Touch (34917)    |  16945 |        14.2 % |      22 |      20 |
| Curse of Agony (27218)    |  10024 |        11.2 % |      39 |      18 |
| Flame Shock (25457)       |   9885 |        13.9 % |      46 |      17 |
| Moonfire (26988)          |   9432 |        11.5 % |      24 |      17 |
| Serpent Sting (27016)     |   7051 |        14.8 % |      46 |      19 |
| Immolate (27215)          |   6571 |        14.2 % |      43 |      18 |
| Corruption (27216)        |   5758 |        15.4 % |      29 |      18 |
| Siphon Life (30911)       |   2574 |        16.7 % |       9 |       9 |

- All ticks: 0 crits, 0 misses and 0 full resists in 370227 ticks.
- Magic ticks: partial shares of 5 % to 17 %, against 0 on Mind Flay, Insect Swarm, Drain Soul and Ignite ticks
  (EV-0015).
- Area ticks: Explosive Trap Effect 3.0 %, Flamestrike 3.5 % and Consecration 5.1 % read lower. Most of their ticks
  land on trash, which this count does not split by target level.
