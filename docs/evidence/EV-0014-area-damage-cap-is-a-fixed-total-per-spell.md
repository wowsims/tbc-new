# EV-0014: An area spell's damage cap is a fixed total per spell, before crits

- Claim: Arcane Explosion, Seed of Corruption's detonation, and Hurricane's, Blizzard's and Hellfire's ticks cap their
  total damage per cast or tick at a fixed amount per spell, by giving each target min(base, cap / N) before crits;
  Consecration shows no cap up to 20 targets.
- Sources: C6hAv4gX2pzqjRJF, xY8DQrLjcqPNXpT3 and Y4d9hWG1LVmTzayr; which report each spell's count comes from is not
  listed in the count's write-up
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-07 to 2026-12-17
- Pull request: #580

Group each caster's damage events by caster, spell and time, events within 60 ms in one group, to get N targets per
cast or tick. Take the median non-crit, unresisted amount per target (amount plus absorbed), and find where N × that
median stops growing. Spell ranks that share a name are merged. This count was made once and not repeated.

| Spell                                                 | Per target, uncapped | Capped total per cast or tick         | The cap starts at about |
| ----------------------------------------------------- | -------------------- | ------------------------------------- | ----------------------- |
| Arcane Explosion (1 mage, 1054 casts)                 | 820–890              | 10179–10183 at N = 13, 14, 15, 19, 20 | N = 12–13               |
| Seed of Corruption detonation (6 warlocks, 2 reports) | 1850–1950            | about 12300–13000                     | N = 7                   |
| Hurricane tick (2 druids)                             | 410–440              | about 3850–3990                       | N = 9–10                |
| Blizzard tick (4 mages, 3.4k to 4.4k spell power)     | 400–440              | about 3617–3640, the same for all 4   | N = 9                   |
| Hellfire tick (1 warlock)                             | 500–530              | about 4960–5200                       | N = 10                  |
| Consecration tick (3 paladins)                        | about 300            | none: 285–337 per target at N = 16–20 | none                    |

- Totals: approximate, not exact cap constants; they include per-target modifiers (848 against 891 non-crits in one
  Arcane Explosion cast).
- Before crits: at N = 14, Arcane Explosion hit each target for 727 and its crits read 1321 to 1322, 1.817 × 727, the
  mage's usual crit multiplier.
- Fixed per spell: at N = 25, Blizzard reads 3620 and 3617 for two mages whose uncapped amounts differ.
- Consecration: only one paladin gives clean data at N of 16 or more; the other two show a second, low level of about
  77 to 118 per target at every N, a lower-damage state rather than a cap.
- Flamestrike, Volley, Rain of Fire and Multi-Shot: too few events.
