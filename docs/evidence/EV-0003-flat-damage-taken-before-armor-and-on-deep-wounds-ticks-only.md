# EV-0003: Flat damage taken lands before armor and skips bleed ticks except Deep Wounds

- Claim: Hemorrhage's flat +42 physical damage taken adds to direct melee hits before armor, and adds nothing to Rip,
  Rupture, Garrote and Lacerate ticks; Deep Wounds ticks take it, read at each tick; Gift of Arthas's +8 splits the same
  way. Rend and Rake ticks are not measured.
- Sources: the Naj'entus fights 7Y8CALxDcW9BwnmT:9, Yw7H1t4L9Bayj6hv:14, 48yMNXCRr9F73H1k:19, 8FJkGyprq2WCdPTn:53,
  gmMGJ91LkhzwvNKf:11 and RaT9CxrGADPhBvqH:7, each with a Subtlety rogue keeping Hemorrhage (26864) up; for Blessing
  of Sanctuary, the damage taken in Y4d9hWG1LVmTzayr fights 2 to 37
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-09-07 to 2026-11-14 (the Naj'entus fights), 2026-12-17 (Y4d9hWG1LVmTzayr)
- Pull request: #580

Each damage event carries `unmitigatedAmount`, the amount before crit, the target's modifiers, armor and flat changes.
Take the Hemorrhage debuff windows on the boss and all friendly damage on it. For each source and spell, take the
median ratio of amount to `unmitigatedAmount` outside the windows; it reads 1.040 to 1.042, which is Blood Frenzy's 4 %.
A hit's residual is its amount less its `unmitigatedAmount` times that ratio, with ±1 of rounding noise.

| Bleed tick in a Hemorrhage window | Ticks | Median residual | Residual over 20 |
| --------------------------------- | ----: | --------------: | ---------------: |
| Rip                               |    34 |             0.0 |                0 |
| Lacerate                          |    17 |             0.0 |                0 |
| Garrote                           |     8 |             0.0 |                0 |
| Rupture                           |     7 |             0.0 |                0 |
| Deep Wound                        |    27 |           +44.0 |               27 |

- Deep Wounds: +44.0 is 42 × 1.04. It reads the bonus at each tick, not at its snapshot.
- Gift of Arthas (11374, +8): three Deep Wound ticks in 48yMNXCRr9F73H1k:19 read +51 to +53 inside a Hemorrhage
  window, which is (42 + 8) × 1.04. Outside the Hemorrhage windows in that fight, against ticks of the same base, Deep
  Wound reads +7, +8, +8 and +8, Rip 0 and 0, Lacerate 0 and 0.
- Direct melee hits: 165 white non-crit hits inside the windows have a median residual of +33.4. Their local ratio of
  amount to `unmitigatedAmount` is 0.80, and 42 × 0.80 = 33.6, so the +42 adds before armor. After armor it would read
  43.7.
- Rend: no tick fell inside a window. Rake: 3 ticks in the whole set, none inside a window.
- Hemorrhage's charges: no bleed tick uses one. 79 bleed ticks inside a window had no other hit in the same
  millisecond, and none of them lines up with a charge being used. 205 of 226 charge decrements match the number of
  direct physical hits in the same millisecond.
- Blessing of Sanctuary: the logs do not isolate it. Fitting amount = s × `unmitigatedAmount` + b to a Sanctuary
  paladin tank's normal hits gives b = −24.2, −24.5, −27.5 and −30.2 at s 0.33 to 0.34, about −80 before armor. The
  same paladin's hits whose event lists no Sanctuary give −34 and −38 at s 0.29, and a druid tank without it gives b
  about 0 (14 pairs). The events' buff lists drop and regain auras between hits, so the fits cannot tell which buff
  reduces the damage.
- Acidic Wound ticks on Sanctuary paladins: none shows a flat −80 (102 ticks); they show only Righteous Fury's 6 %. The
  spell's school is not confirmed.

The Gift of Arthas readings outside the Hemorrhage windows, the charge counts and the Sanctuary fits come from a first
count over the same fights and were not repeated.
