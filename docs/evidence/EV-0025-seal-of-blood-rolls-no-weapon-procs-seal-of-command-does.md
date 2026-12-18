# EV-0025: Seal of Blood's hit rolls no weapon procs; Seal of Command's does

- Claim: The hit Seal of Blood (31893) or Seal of the Martyr (348701) adds to a white swing does not roll Mongoose, so a
  swing under them procs it about as often as one roll; the hit Seal of Command (20424) adds rolls it again.
- Sources: whole-report buffs and damage of every player in the 20 reports EV-0015 lists, all fights
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: #579

Take the landed white swings (hit types 1, 2, 4, 6) of the retribution paladins who show Mongoose: those who cast no
Holy Shield. A seal's hit lands 0 to 250 ms after the swing it rides on (Seal of Blood and Seal of the Martyr 1 to
200 ms, Seal of Command mostly in the same millisecond), so group each swing by the seal hit within 250 ms after it.
Leave out a swing with any other damage event from 60 ms before it to 60 ms after its seal hit. Count a proc when
Mongoose is applied or refreshed from 10 ms before the swing to 30 ms after its seal hit. For the paired column, take
each paladin's own swings with no seal hit (at least 50) as one roll, and sum each paladin's seal swings times that
rate.

| Swing                         | Paladins | Isolated landed swings | Mongoose |  Share | Paired: paladins, swings, procs, one roll expected |
| ----------------------------- | -------: | ---------------------: | -------: | -----: | -------------------------------------------------: |
| With a Seal of Blood hit      |        4 |                   1153 |       60 |  5.2 % |                                  2, 1094, 55, 61.5 |
| With a Seal of the Martyr hit |        5 |                   2171 |      115 |  5.3 % |                                  4, 1523, 80, 77.1 |
| With a Seal of Command hit    |        9 |                    341 |       38 | 11.1 % |                                   6, 318, 34, 17.0 |
| With no seal hit              |        9 |                    744 |       36 |  4.8 % |                                                    |

- Seal of Blood and Seal of the Martyr: 55 and 80 procs where the same paladins' swings alone give 61.5 and 77.1;
  their hit adds no roll.
- Seal of Command: 34 procs where the swings alone give 17.0, twice; its hit rolls Mongoose too.
- Protection paladins left out: their swings are 1.6 to 1.8 s apart against 2.5 to 3.6 s for the retribution
  paladins, and their rate per swing is lower.
- Crusader and Executioner: no paladin here wears them with enough swings to count.
