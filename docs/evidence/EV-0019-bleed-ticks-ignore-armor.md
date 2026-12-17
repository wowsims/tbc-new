# EV-0019: Bleed ticks ignore armor, Deep Wounds and Lacerate included

- Claim: Ticks of Rend, Rip, Rake, Rupture, Garrote, Lacerate and Deep Wound meet none of the target's armor; they take
  only the target's damage-taken modifiers, such as Blood Frenzy's 4 %.
- Sources: the reports, fights and actors EV-0015 lists
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-07 to 2026-12-17
- Pull request: #581

`unmitigatedAmount` is the amount before crit, the target's modifiers and armor, so amount over `unmitigatedAmount`
on a clean tick is the product of the target-side modifiers. Take clean ticks: hit type 1, no absorb, block, resist or
overkill. As a positive control, take the same source's clean white swings on the same target within 10 s of the tick:
their ratio carries the target's armor.

For each tick, take the median ratio of the same source's clean white swings on the same target within 10 s of it
(any source's, where that source has none). That ratio is the target-side product P times the armor factor A, with
P = 1.00 or 1.04 (Blood Frenzy). Predict the tick under each rule for both values of P: no armor reads P, a tenth of
the armor reads P × (1 − (1 − A) / 10), full armor reads the white ratio. Assign the tick to the prediction nearest its
amount, if that is within 1 damage; where two predictions are equally near, take the one with less armor.

| Bleed (id)         | Sources, reports | Ticks with a white swing near | No armor, 1.00 | No armor, 1.04 | A tenth | Full | None within 1 damage |
| ------------------ | ---------------: | ----------------------------: | -------------: | -------------: | ------: | ---: | -------------------: |
| Deep Wound (12721) |           61, 20 |                         26647 |          13505 |           7008 |       6 |    9 |                 6119 |
| Lacerate (33745)   |           31, 18 |                          7625 |           5235 |           1660 |       0 |   11 |                  719 |
| Rupture (26867)    |           30, 18 |                          6340 |           3386 |           2217 |       2 |    2 |                  733 |
| Rip (27008)        |           18, 12 |                          2161 |            848 |           1149 |       0 |    4 |                  160 |
| Rend (25208)       |            14, 9 |                          1181 |            976 |            119 |       0 |    1 |                   85 |
| Garrote (26884)    |           24, 15 |                          1165 |            709 |            384 |       0 |    0 |                   72 |
| Rake (27003)       |            10, 9 |                           299 |            112 |            155 |       0 |    0 |                   32 |

- Every bleed: of 45418 ticks with a white swing near, 37463 sit nearest no armor, 8 nearest a tenth and 27
  nearest full armor; 7920 are more than 1 damage from every prediction.
- Full: 24 of the 27 come from targets whose white swings read 0.99 or above, where full armor and none read
  alike; 3 remain.
- Deep Wound and Lacerate: their ticks read like the other bleeds, not at the white swings' armor factor.
- None within 1 damage: they read above 1.04 (1.05 to 1.10 on Deep Wound, 1.25 on Rupture and Lacerate) or below
  0.99. EV-0003's flat bonuses explain part of Deep Wound's; the rest is not attributed here.
- Ticks with no white swing within 10 s (7184 Deep Wound, 6159 Lacerate, 218 of the rest) are left out of the table;
  over all clean ticks, 99 % or more of each bleed's read 0.99 or above.
- Below 0.99: 451 ticks over all bleeds; 408 on Black Temple trash (Priestess of Torment and of Delight, Bonechewer
  Shield Disciple, Shadowmoon Weapon Master, Soldier and Houndmaster), 14 on Kael'thas and 29 on targets the reports do
  not name. This count does not check those targets' own damage reductions.
