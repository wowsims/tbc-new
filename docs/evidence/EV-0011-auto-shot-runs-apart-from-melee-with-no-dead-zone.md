# EV-0011: Auto Shot runs apart from melee swings and fires from melee range

- Claim: White melee swings neither reset nor delay Auto Shot, and hunters shoot from 5.8 yards center to center, so
  there is no 5 to 8 yard dead zone.
- Sources: 7Y8CALxDcW9BwnmT:9 (Naj'entus, hunters 55 and 74) and CRnXakTW1ywLH6vN:20 (Halazzi, one hunter), all three
  weaving melee
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-11-14 (7Y8CALxDcW9BwnmT) and 2026-12-16 (CRnXakTW1ywLH6vN)
- Pull request: #580

Take the hunters' casts, the Auto Shot `begincast` included, and their damage with positions. Measure the distance from
the hunter's cast position to the target's position on the damage events, center to center. Compare Auto Shot's windup,
`begincast` to `cast`, with and without a melee hit inside it. This count was made once and not repeated.

| Hunter                | Windup, no melee hit inside | Windup, melee hit inside | Casts   |
| --------------------- | --------------------------: | -----------------------: | ------- |
| Hunter 55 (Naj'entus) |                      322 ms |                   319 ms | 37 / 10 |
| Hunter 74 (Naj'entus) |                      311 ms |                   204 ms | 33 / 19 |
| Halazzi hunter        |                      300 ms |                   315 ms | 50 / 22 |

- Melee during the windup: the shot fires on time. One Auto Shot began at 2481344 ms, a melee hit landed at 2481345 ms,
  and the shot fired at 2481611 ms.
- Auto Shot intervals: about 1.2 to 1.9 s while white melee runs without a break (about 100 intervals).
- Raptor Strike: no reset; the next `begincast` came 0.23 to 0.26 s after it. Intervals around it run somewhat longer
  (median 1.7 to 2.2 s against 1.2 to 1.5 s, 4 to 7 cases), confounded with Kill Command and Steady Shot, so its delay
  is not settled.
- Range: on Halazzi, Raptor Strike lands at 5.8 to 6.0 yards and Auto Shot fires at 5.8 to 6.8 yards seconds later
  from the same spot; on Naj'entus (a large hitbox) both come from about 14 yards. No shot was tried closer than 5.8
  yards, so the exact minimum is not measured; the data fits a 5 yard minimum and rules out an effective 8 yard one.
