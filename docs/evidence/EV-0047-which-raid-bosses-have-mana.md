# EV-0047: Which raid bosses have mana

- Claim: Archimonde and Teron Gorefiend have mana and a paladin's armor. Magtheridon, Morogrim Tidewalker and Hydross
  the Unstable have none and a warrior's armor.
- Sources: Mana Tap 28734 casts in 180 Warcraft Logs reports of TBC Anniversary, whose list is not stored. The four
  casts under Stored casts name their report and fight. Public creature data (the CMaNGOS TBC database and two public
  databases) for mana and armor
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports)
- Date: 2026-12-16 to 2026-12-17 for the stored casts, not recorded for the 180 reports
- Pull request: #579

Count the Mana Tap casts of Blood Elf players on each boss. A cast lands only on a target with mana, and a landed cast
gives its caster a charge. Compare the result with the mana pool and armor in the creature data.

| Boss                 | Mana Tap in the 180 reports | Armor in the creature data | Mana in the creature data |
| -------------------- | --------------------------- | -------------------------: | ------------------------- |
| Archimonde           | 16 landed                   |               6193 or 6194 | yes                       |
| Teron Gorefiend      | 17 landed                   |               6193 or 6194 | yes                       |
| Magtheridon          | none in 16 pulls            |               7684 or 7685 | no                        |
| Morogrim Tidewalker  | none in 32 pulls            |               7684 or 7685 | no                        |
| Hydross the Unstable | none in 23 pulls            |               7684 or 7685 | the sources disagree      |

- The 180 reports: neither their codes nor their events were kept, so these counts cannot be run again from here. The
  stored casts below are all that backs them.
- Hydross: two public databases list 303,520 mana, against his armor and the logs. A pull without a cast proves less
  than a landed one, as no Blood Elf may have tried.

## Stored casts

These are every Mana Tap cast on the five bosses in the events kept from the December 2026 pulls. Those pulls cover part
of each report, so a boss missing here had no counted try.

| Boss            | Report           | Fight | Charge at the cast's timestamp |
| --------------- | ---------------- | ----: | ------------------------------ |
| Archimonde      | 3cWq9bkxHaZwnPVC |    64 | yes                            |
| Teron Gorefiend | HBvA7kKVNqp62FGc |    47 | yes                            |
| Teron Gorefiend | Lt2agJVTpNjnG4wB |    34 | yes                            |
| Teron Gorefiend | yJQ3CYrdvMHbFZKz |     4 | not in the stored events       |
