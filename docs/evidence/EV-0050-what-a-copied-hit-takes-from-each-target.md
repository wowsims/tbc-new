# EV-0050: What a copied hit takes from each target, and that a target's level takes nothing off what is made of a hit

- Claim: The copied hits of Sweeping Strikes (12723) and Blade Flurry (22482) are the hit with the first target's armor
  taken out and the second target's put in. The second target's percent damage taken applies to them, its flat physical
  damage taken adds nothing, and neither target's level lowers them. The level lowers no Ignite tick and no Devouring
  Plague heal either.
- Sources: the stored damage and heal events of 135 Warcraft Logs reports with a copied hit, 15 with an Ignite and 2
  with a Devouring Plague heal
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports, and TBC Classic of 2022; the client build and
  hotfix are not in the logs)
- Date: 2026-02-19 to 2026-12-25 (Anniversary), 2022-06-01 to 2022-08-11 (Classic)
- Pull request: #579

Pair a copy with the player's one other landed hit above 400 on another target in the 60 ms before it. Leave out kills,
blocks and absorbs, and copies with more than one such hit. An event that two reports hold counts twice.

- A copy's `unmitigatedAmount` is the copy after the second target's armor and before its damage taken.
- A target's armor share is the median of `amount / unmitigatedAmount` of the normal white hits on it within 15 s.

## Armor

The copy before the second target's damage taken, over its hit, by the second target's armor share over the first's.
Anniversary reports only.

| Share over share | Sweeping Strikes, copies | Median share | Median copy / hit | Blade Flurry, copies | Median share | Median copy / hit |
| ---------------- | -----------------------: | -----------: | ----------------: | -------------------: | -----------: | ----------------: |
| 0.60 to 0.75     |                       65 |        0.727 |             0.770 |                   28 |        0.724 |             0.892 |
| 0.75 to 0.85     |                      305 |        0.824 |             0.845 |                  295 |        0.832 |             0.834 |
| 0.85 to 0.93     |                      838 |        0.898 |             0.920 |                  666 |        0.898 |             0.921 |
| 0.93 to 0.98     |                      590 |        0.957 |             0.966 |                  448 |        0.959 |             0.970 |
| 0.98 to 1.02     |                      530 |        1.000 |             1.000 |                  324 |        1.001 |             1.000 |
| 1.02 to 1.07     |                      465 |        1.042 |             1.022 |                  243 |        1.052 |             1.032 |
| 1.07 to 1.15     |                      411 |        1.099 |             1.082 |                  318 |        1.101 |             1.082 |
| 1.15 to 1.40     |                      305 |        1.192 |             1.167 |                   93 |        1.220 |             1.088 |

- Both copies follow the armor. Without the exchange the copy would read 1.00 in every row.
- The share is read from few swings around the copy, so the outer rows lean toward 1. The first Blade Flurry row holds 4
  rogues.
- Envenom (32684) pays no armor, yet its Blade Flurry copy exchanges the armor too. Two copies between creature types of
  clearly different armor read 0.89 and 1.14 of the hit, and the armor gives 0.89 and 1.15. Three more read 1.00, 1.00
  and 0.83. All are one rogue's.

## Damage taken

`amount / unmitigatedAmount` of the copy:

| Copy             | Copies | Players | 1.00   | 1.04  |
| ---------------- | -----: | ------: | ------ | ----- |
| Sweeping Strikes | 25,450 |     149 | 18,672 | 6,606 |
| Blade Flurry     |  7,314 |      49 | 5,412  | 1,772 |

- 1.04 is Blood Frenzy's 4% on the second target (EV-0003 reads the same on direct hits). The rest are bosses' own
  damage taken effects, such as 0.50 and 1.25.
- First target: with 1.04 on the second target and both of one creature type, 1,007 of 1,980 Sweeping Strikes copies
  before damage taken read 1.00 of the hit and 113 read 0.96, as 567 of 9,056 do over all pairs. So the hit's own 4%
  stays in the copy.
- Flat damage taken: after a landed Hemorrhage (26864, 42 more physical damage taken) on the second target within 3 s,
  all 53 Sweeping Strikes and all 27 Blade Flurry copies land within 1 of 1.00 or 1.04 times their `unmitigatedAmount`.
- Control for it: a normal white hit within 3 s after a Hemorrhage reads 0.736 of its `unmitigatedAmount` in the
  median, and 0.688 otherwise (Anniversary).
- The player's own damage bonuses do not apply again. Take the Sweeping Strikes copies between two of one creature type
  while the warrior's own buff is up. Under Enrage (25%) 96 of 128 copies read 1.00 and none reads 1.17 or more (52
  warriors). Under Death Wish (20%) 123 of 277 read 1.00, 203 are within 0.07 of it and 1 reads 1.17 to 1.23 (23
  warriors).

## Level

| Made of a hit on a level 73 boss          | Payouts | Players | Median share |
| ----------------------------------------- | ------: | ------: | ------------ |
| Sweeping Strikes copy, over armor and hit |     271 |      36 | 1.007        |
| Blade Flurry copy, over armor and hit     |     228 |      17 | 0.992        |
| Ignite tick, over a fifth of the crit     |     490 |      16 | 1.000        |
| Devouring Plague heal, over its damage    |     236 |       2 | 1.000        |

- Copies of a hit on a boss that land on a boss too read 0.949 for Blade Flurry (121 copies, 9 rogues) and 1.000 for
  Sweeping Strikes. What lowers the first is open.
- Ignite: the tenth and ninetieth percentiles are 0.999 and 1.001. The tick is the first after a lone crit.
- Siphon Life: its heal is 1.2 times its tick on Prince Malchezaar (EV-0012), which is Fel Armor's 20% and no loss.
- WoWSims Forever's logs (its #1881) show such payouts 8.4% lower on a target three levels up. TBC has no such factor.

## Reports

The event store holds them: the Anniversary reports with 12723, 22482, 12654 or 25467 in the pulls `sdc-damage-done`,
`hd-wearer`, `rk-dd-all`, `sdc-all-res` and `streams`, and the Classic ones in `c21-charges` and `c21-wearer`.
