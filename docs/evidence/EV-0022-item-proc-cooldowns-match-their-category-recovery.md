# EV-0022: Item proc cooldowns are the proc rows' category recovery; Felsteel Shield Spike's recovery time is none

- Claim: Dragonspine Trophy (20 s), Band of the Eternal Champion and Band of the Eternal Sage (60 s), The Twin Blades of
  Azzinoth, Tsunami Talisman, Quagmirran's Eye, Shiffar's Nexus-Horn and Sextant of Unstable Currents (45 s) and
  Hourglass of the Unraveller (50 s) never proc twice within the cooldown their proc row states as category recovery;
  Felsteel Shield Spike, whose row states a 5 s recovery time and no category recovery, deals damage less than 5 s
  apart.
- Sources: whole-report buffs and damage of every player in the 20 reports EV-0015 lists, all fights; for Felsteel
  Shield Spike, the three of them where a tank wears it (MVczL1QrxFp3dYJN, PFbpZ8N3L4dKkDYf, fbJzk8tXnP2g1LCp)
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: #579

Take each wearer's applications and refreshes of the proc buff and the gaps between consecutive ones in one fight.
For Felsteel Shield Spike, take the gaps between one tank's damage events of 29455 in one fight.

| Item (proc buff)                      |      Store cooldown | Reports | Wearers | Gaps | Shortest gap | Gaps under the cooldown | Median gap |
| ------------------------------------- | ------------------: | ------: | ------: | ---: | -----------: | ----------------------: | ---------: |
| Dragonspine Trophy (34775)            |                20 s |      20 |      81 | 3073 |     20.000 s |                       0 |     32.4 s |
| Band of the Eternal Champion (35081)  |                60 s |      18 |     111 | 1366 |     60.025 s |                       0 |     76.3 s |
| Band of the Eternal Sage (35084)      |                60 s |      18 |     101 | 1215 |     60.016 s |                       0 |     78.8 s |
| Quagmirran's Eye (33370)              |                45 s |      17 |      65 | 1142 |     44.988 s |                       1 |     61.4 s |
| Tsunami Talisman (42084)              |                45 s |      11 |      17 |  253 |     45.046 s |                       0 |     62.0 s |
| Hourglass of the Unraveller (33649)   |                50 s |       9 |      19 |  189 |     50.175 s |                       0 |     67.3 s |
| Sextant of Unstable Currents (38348)  |                45 s |       7 |       9 |  184 |     45.186 s |                       0 |     63.2 s |
| The Twin Blades of Azzinoth (41435)   |                45 s |       6 |       8 |  171 |     45.046 s |                       0 |     56.7 s |
| Shiffar's Nexus-Horn (34321)          |                45 s |       3 |       3 |   37 |     44.915 s |                       1 |     59.0 s |
| Felsteel Shield Spike (29455, damage) | none (5 s recovery) |       3 |       3 |  451 |          0 s |           381 under 5 s |          — |

- Cooldowns: the shortest gap of each item sits at its store cooldown, Dragonspine Trophy at exactly 20.000 s over 3073
  gaps.
- Quagmirran's Eye and Shiffar's Nexus-Horn: one gap each falls 12 ms and 85 ms short of 45 s. This count cannot tell
  timing noise in the logs from a shorter cooldown.
- Felsteel Shield Spike: 381 of 451 gaps are under 5 s and 253 under 2 s. On one target alone, 308 of 391 gaps are
  under 5 s and 151 under 2 s. Its 5 s recovery time does not space its hits.
