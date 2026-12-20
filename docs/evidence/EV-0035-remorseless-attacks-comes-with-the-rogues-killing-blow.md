# EV-0035: Remorseless Attacks comes with the rogue's killing blow on trash and adds

- Claim: A rogue with Remorseless Attacks gets Remorseless (14143 at rank 1, 14149 at rank 2) when its own killing blow
  kills a trash mob or an add that yields experience, and the next Sinister Strike, Mutilate or Backstab spends it with
  the rank's added crit chance.
- Sources: 7 TBC Anniversary reports of zones 1047, 1048, 1056, 1060 and 1062 (fresh.warcraftlogs.com), one rogue with
  the talent each: ycMQLfnVFdT1348j, 7KXzfbFL1vnmqcyT, nZ1qfXvbK8z3cpTd, vHabdfCkTznX3A42, pb8DYht9KnmTdFkM,
  rNYZ6dMK9XDaPbHA and TDyFXV79fcCJj6NM
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: reports up to 2026-12-20; the first report date is not recorded
- Pull request: #579

Find rogues with the talent by its own buff: sweep the ability tables of 300 Assassination-ranked reports for
Remorseless (14143 or 14149), and keep the rogues whose Buffs events show it. 9 of the 300 reports list it; 7 serve
buff events. The common Mutilate raid builds skip the talent: 38 Mutilate rogues in 37 reports show no buff over 605
trash and add killing blows.

Count a killing blow as the rogue's first overkill hit on a target, one per target within 5 s. Count it as a proc when
Remorseless is applied or refreshed on the rogue from 200 ms before it to 1.5 s after it. Leave kills of units that
give no experience (totems, Greater Shadowfiend, Angered Soul Fragment) out of the trash and add count.

| Kill                                                             | Killing blows | Buff followed |
| ---------------------------------------------------------------- | ------------- | ------------- |
| trash                                                            | 110           | 90            |
| add (a unit that is not the boss, in a boss fight)               | 38            | 37            |
| trash and add, units that give no experience left out            | 135           | 127           |
| boss-type unit, not the kill within 100 ms of a kill fight's end | 29            | 1             |
| the kill that ends a kill fight, within 100 ms of its end        | 3             | 0             |

| First listed hit after the buff    | Crit                                      |
| ---------------------------------- | ----------------------------------------- |
| rank 1 (14143)                     | 33 of 53, 62.3 %                          |
| rank 2 (14149)                     | 50 of 71, 70.4 %                          |
| all                                | 83 of 124, 66.9 % (Wilson 58.3 to 74.6 %) |
| the same rogues' other listed hits | 37.7 % (36.6 to 38.8 %, n = 7,292)        |

- Trash and adds: 127 of 135 killing blows put up the buff (94 %). The buff lands a median 12 ms after the killing
  blow (5th to 95th percentile 1 to 24 ms). Of the 8 without it, 5 end the fight within 100 ms, where a buff would land
  outside the fight window the logs serve, and 3 come while a Remorseless buff is still up.
- Units that give no experience: 13 kills of totems, Greater Shadowfiend and Angered Soul Fragment, no buff.
- Encounter-ending boss kill: 0 of 3, too few to settle it alone; with the boss-type 1 of 29 it points to no proc.
- Consumption: 124 of 132 buffs end at a listed hit, a median 11 ms after it: 104 Sinister Strike (26862), 19
  Mutilate (34419), 1 Backstab (26863). 5 end early with no listed hit, 2 run out at 20 s, 1 has no removal.
  Hemorrhage, Ambush and Ghostly Strike never appear in the sample and are untested.
- Crit: the first listed hit crits +24.6 points over the baseline at rank 1 (+20 expected) and +32.7 at rank 2 (+40
  expected), both within the about ±10 point interval of the tooltip's values.
- Damage events do not list 14143 or 14149 in their buffs, even for these rogues; read the buff from Buffs events.
