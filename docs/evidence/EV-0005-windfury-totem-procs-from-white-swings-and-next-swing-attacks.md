# EV-0005: Windfury Totem procs from white swings, Heroic Strike and Cleave only

- Claim: Windfury Totem procs from white main-hand swings and from Heroic Strike and Cleave, and never from Shield
  Slam, Shield Bash, Revenge, Devastate, Bloodthirst, Whirlwind, Mortal Strike, Hamstring, Sunder Armor or Thunder
  Clap.
- Sources: 31 protection warrior fights (11 with a shield, the rest dual-wielding) and 6 fury warrior fights among the
  fights listed under Fights; for the specials, §Count of the 2026-08-29 to 2026-12-17 reports
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-02-25 to 2026-08-24
- Pull request: #580
- Later count: every special, §Count of the 2026-08-29 to 2026-12-17 reports

Attribute each Windfury Attack (25584) application or refresh on the warrior to the warrior's own cast in the same
millisecond, within 25 ms. Count procs per cast, and only for warriors who show the proc.

| Ability                              | Windfury Totem procs |
| ------------------------------------ | -------------------: |
| White main-hand swing (shield tanks) |             38 / 335 |

- Shield specials, Devastate and the other specials:
    - Count: §Count of the 2026-08-29 to 2026-12-17 reports

## Fights

1ZM9W3yKQJYdqpwj:3, 2Hzhkr3GXgYw7ZdL:46, 3LwRvxZahtgbpCPB:4, 4WPdYbTKA81cNMZ6:2, 6FQ3dDV7ACKNzqka:60,
6zXPbZh4txqgCLcp:67, 7BAfrKpzVgTNWXCn:53, 9mjWfb7NDZFCgAaQ:31, C6cm42h3rxTvzfKL:33, Chr9pP7GzwKDVQFN:46,
D4BYbM1vZQ2Ct6gK:7, DwqH2BzLvCcZ6jVM:101, HJwtc7PjaFy6mZMQ:54, HnMqQmJryNLp1aDK:13, HzjbwLXtmJgKZT7P:14,
L8MVGJXbH6kBzp2A:11, P3ZDFy8whHjXpzqQ:11, PA3Fwp7zryBRaL2G:8, PhDWwnzBNY6Z2Lgy:35, QBy83RTjWmabFgfr:26,
QXZFmxrfKLyAqw2P:35, QzZWkKc1r9j2BxqT:30, R4N8hwzc6fV1PtbK:24, Wgq1GnNCfpFbKzm7:59, Wrj8TDmMbQ3wPLzG:45,
YZJD17Tb3r6qmNdW:103, bNXq2MryLf1zgkGC:17, bfahg3HYcv8mJADz:61, bgwnMJLkTdBz1FDp:39, dj2czpb3DJ6RHTPB:31,
h4MZnRNQGTV7xDLm:70, j8LqxA7HRtwW1Qkn:3, kKj7rcxZv2CnQRp4:3, mdX32Wqr6c17YHKh:11, tThzcDrNyYnqGpkj:37 (three
warriors), v1d46mD2r83jHQYJ:121, wkm1BNJx6VgTy7PR:16, xRAP7DZXHrb2Kgvt:7, xavnym2tfN7ZrCHw:26, zdCtVp82TBfK4RJh:71

## Count of the 2026-08-29 to 2026-12-17 reports

- Sources: whole-report casts, buffs and damage of every player in the 20 reports EV-0004 lists, all fights (42
  warriors who show the proc, 15 reports)
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: #579

Take each warrior's cast events of the specials below. Leave out a cast with another of the warrior's casts or landed
white swings within 25 ms. Count a proc when Windfury Attack is applied or refreshed on the warrior from 10 ms before to
30 ms after the cast. White swings are not recounted here: this window catches 494 procs in 57981 of them and a
window of 200 ms either side 2101, so the window that fits the specials does not fit them.

| Ability       | Windfury Totem procs |
| ------------- | -------------------: |
| Heroic Strike |          565 / 16676 |
| Cleave        |           375 / 4139 |
| Devastate     |             4 / 8982 |
| Whirlwind     |             5 / 6387 |
| Bloodthirst   |             2 / 6324 |
| Shield Slam   |             1 / 2534 |
| Mortal Strike |             1 / 2406 |
| Revenge       |             0 / 1931 |
| Hamstring     |             1 / 1770 |
| Sunder Armor  |             1 / 1600 |
| Thunder Clap  |              1 / 852 |
| Shield Bash   |               0 / 71 |

- Heroic Strike and Cleave: 565 and 375 procs. Their shares (3.4 % and 9.1 %) are below the totem's 20 %; the count
  does not check whether a warrior stood in the totem's range.
- Every other special: 16 procs in 32857 casts, at the noise level of a same-millisecond attribution.
