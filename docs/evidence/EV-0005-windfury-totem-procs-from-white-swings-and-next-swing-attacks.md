# EV-0005: Windfury Totem procs from white swings, Heroic Strike and Cleave only

- Claim: Windfury Totem procs from white main-hand swings and from Heroic Strike and Cleave, and never from Shield
  Slam, Shield Bash, Revenge, Devastate, Bloodthirst, Whirlwind or Thunder Clap.
- Sources: 31 protection warrior fights (11 with a shield, the rest dual-wielding) and 6 fury warrior fights among the
  fights EV-0004 lists; for Shield Bash, report-wide queries over 20 of those reports
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-02-25 to 2026-08-24
- Pull request: #580

Attribute each Windfury Attack (25584) application or refresh on the warrior to the warrior's own cast in the same
millisecond, within 25 ms. Count procs per cast, and only for warriors who show the proc. This count was made once and
not repeated.

| Ability                              |   Windfury Totem procs |
| ------------------------------------ | ---------------------: |
| White main-hand swing (shield tanks) |               38 / 335 |
| Heroic Strike                        |             231 / 1772 |
| Cleave                               |               38 / 137 |
| Devastate                            |               1 / 1796 |
| Revenge                              |                0 / 206 |
| Shield Slam                          |                0 / 185 |
| Shield Bash (landed)                 |                 0 / 44 |
| Bloodthirst, Whirlwind, Thunder Clap | 0 / 72, 0 / 49, 0 / 80 |

- Shield specials: 0 procs in about 500 Shield Slam, Shield Bash and Revenge casts.
- Devastate: 1 proc in 1796 casts, at the noise level of a same-millisecond attribution.
