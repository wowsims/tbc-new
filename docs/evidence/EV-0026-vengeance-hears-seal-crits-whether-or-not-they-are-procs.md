# EV-0026: Vengeance hears seal and judgement crits, procs and non-procs alike

- Claim: A crit of Seal of Command, Seal of Blood, Seal of the Martyr, Judgement of Blood, Judgement of Command or
  Judgement of Righteousness gives the paladin's Vengeance like a white or Crusader Strike crit.
- Sources: whole-report buffs and damage of every player in the 20 reports EV-0015 lists, all fights
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: #579

Take the paladins who receive Vengeance (20055). Keep those whose isolated white crits give Vengeance at least 95 % of
the time, with 20 or more such crits: the paladins with the talent (8 of 15, 6 reports). Take each direct crit (hit
type 2 or 17) with no other crit of the paladin within 100 ms, and look for a Vengeance application, stack or refresh
within 50 ms either side.

| Crit                               | Spell store attribute   | Isolated crits | With Vengeance |
| ---------------------------------- | ----------------------- | -------------: | -------------: |
| White swing                        |                         |           1606 |           1604 |
| Crusader Strike (35395)            |                         |           1011 |           1010 |
| Seal of the Martyr (348701)        | suppresses weapon procs |            747 |            744 |
| Seal of Blood (31893)              | suppresses weapon procs |            373 |            367 |
| Judgement of Blood (31898)         | not a proc              |            207 |            206 |
| Seal of Command (20424)            | not a proc              |            142 |            142 |
| Judgement of Righteousness (27157) | not a proc              |             54 |             54 |
| Exorcism (27138)                   |                         |             30 |             30 |
| Judgement of Command (20467)       | not a proc              |             27 |             27 |
| Hammer of Wrath (27180)            |                         |             10 |              0 |

- Seal of Command: 142 of 142, with the Not A Proc bit.
- Seal of Blood and Seal of the Martyr: 367 of 373 and 744 of 747, without it. Vengeance hears a seal's crit either
  way, so this count does not show what the bit changes.
- Hammer of Wrath: 0 of 10; too few to read.
