# EV-0028: An avoided Sinister Strike refunds 80 % of its energy; an avoided finisher refunds none

- Claim: A Sinister Strike that is dodged, parried or missed gives back 80 % of the energy paid for it (32 of 40); an
  avoided Eviscerate, Rupture or Expose Armor gives back nothing.
- Sources: whole event streams with resources of rogue 12 in Lt2agJVTpNjnG4wB, 191 in 3cWq9bkxHaZwnPVC, 10 and 25 in
  HBvA7kKVNqp62FGc, 40 in PFbpZ8N3L4dKkDYf and 29 in JQv9tHcYCTN741nR; the cast events with resources and the event
  streams of rogues 4 and 39 in Y4d9hWG1LVmTzayr
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: #579

A cast event's resources give the rogue's energy before the cost and the cost (`classResources`, power type 3). Take
two consecutive casts of one rogue in one fight, at most 6 s apart, with no energize event between them, no Adrenaline
Rush, and under 80 energy at the second. The gain between them is the second cast's energy less the first's energy
after its cost. Natural regeneration adds 20 or 21 a tick (EV-0033), so compare the gain modulo 20 after an avoided
cast (a miss, dodge or parry of it within 40 ms) with the same rogue's gains after landed casts of the same spell.

| First cast (logged cost)      | Pairs | Gains (count)                                   | Gain modulo 20      |
| ----------------------------- | ----: | ----------------------------------------------- | ------------------- |
| Sinister Strike, landed (45)  |  6983 | 5 (5729), 25 (788), 26 (248), 45 (104), 46 (92) | 5 or 6 in 6973      |
| Sinister Strike, avoided (45) |   271 | 37 (224), 57 (40), 58 (7)                       | 17 or 18 in all 271 |
| Eviscerate, landed (35)       |   120 | 0 (97), 20 (11), 21 (5), 41 (4)                 | 0 or 1 in 120       |
| Eviscerate, avoided (35)      |     8 | 0 (6), 20 (2)                                   | 0 in all 8          |
| Rupture, avoided (25)         |     4 | 0 (4)                                           | 0                   |
| Expose Armor, avoided (25)    |     4 | 0 (4)                                           | 0                   |

- Sinister Strike, landed: gains sit 5 above a multiple of 20, so these rogues pay 40 energy where the cast logs 45
  (likely the Improved Sinister Strike talent).
- Sinister Strike, avoided: gains sit 32 above the landed ones (37 against 5, 57 against 25), 80 % of the 40 paid, in
  all 271 pairs (8 rogues, 6 reports).
- Regeneration: 5729 of the 6983 landed pairs gain no regeneration tick between the two casts, and 224 of the 271
  avoided ones; the modulo reading does not depend on it.
- Finishers, avoided: Eviscerate, Rupture and Expose Armor gain what a landed one does, so they refund nothing (16
  pairs; few).
