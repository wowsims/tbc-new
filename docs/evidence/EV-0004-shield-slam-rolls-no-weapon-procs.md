# EV-0004: Shield Slam rolls no weapon enchant procs

- Claim: Shield Slam's hits never proc Mongoose or Crusader, while Devastate, Heroic Strike, Revenge, Execute,
  Bloodthirst and white swings do.
- Sources: the fights listed under Fights, each with one tank's or warrior's whole event stream (protection and fury
  warriors and Guardian druids, from the Warcraft Logs rankings of Prince, Maulgar, Gruul, Morogrim, Void Reaver and
  Vashj)
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-02-25 to 2026-08-24
- Pull request: #580

Count a proc when Mongoose (28093) or Crusader (20007) is applied or refreshed on the warrior from 10 ms before to 30 ms
after the ability's landed damage event or its own cast event. Call a hit isolated when the warrior lands no other hit
within 60 ms. Count only warriors who show the proc.

| Mongoose (35 wearers)                       | All landed hits | Isolated hits |
| ------------------------------------------- | --------------- | ------------- |
| Devastate                                   | 132 / 1551      | 98 / 1262     |
| Heroic Strike                               | 94 / 1598       | 58 / 1107     |
| White melee                                 | 107 / 2353      | 59 / 1685     |
| Revenge                                     | 9 / 170         | 7 / 149       |
| Execute                                     | 13 / 206        |               |
| Bloodthirst                                 | 4 / 70          |               |
| Shield Slam                                 | 0 / 149         | 0 / 133       |
| Thunder Clap (control, not a weapon attack) | 0 / 81          |               |
| Shield Bash                                 | 0 / 3           |               |

- Shield Slam, Mongoose: at each warrior's own Devastate, Heroic Strike and Revenge rate, 9.2 procs are expected, so
  P(0) = e^−9.2 ≈ 1e-4. At the lowest rate (white melee, 3.5 % isolated) P(0) ≈ 0.009.
- Shield Slam, Crusader (2 wearers): 0 of 20, with 1.75 expected, P(0) = 0.17. Weak, but it agrees.
- Shield Bash: 0 of 3 landed here. A report-wide count over 20 of the reports below attributed procs to casts within 25 ms
  and found Mongoose 0 of 42 and Crusader 0 of 2 (about 2 expected, p ≈ 0.1); that count was not repeated.
- Other procs: only weapon enchant procs are counted. Trinket and other "on melee hit" equip procs from Shield Slam are
  not tested.

## Fights

1ZM9W3yKQJYdqpwj:3, 2Hzhkr3GXgYw7ZdL:46, 3LwRvxZahtgbpCPB:4, 4WPdYbTKA81cNMZ6:2, 6FQ3dDV7ACKNzqka:60,
6zXPbZh4txqgCLcp:67, 7BAfrKpzVgTNWXCn:53, 9mjWfb7NDZFCgAaQ:31, C6cm42h3rxTvzfKL:33, Chr9pP7GzwKDVQFN:46,
D4BYbM1vZQ2Ct6gK:7, DwqH2BzLvCcZ6jVM:101, HJwtc7PjaFy6mZMQ:54, HnMqQmJryNLp1aDK:13, HzjbwLXtmJgKZT7P:14,
L8MVGJXbH6kBzp2A:11, P3ZDFy8whHjXpzqQ:11, PA3Fwp7zryBRaL2G:8, PhDWwnzBNY6Z2Lgy:35, QBy83RTjWmabFgfr:26,
QXZFmxrfKLyAqw2P:35, QzZWkKc1r9j2BxqT:30, R4N8hwzc6fV1PtbK:24, Wgq1GnNCfpFbKzm7:59, Wrj8TDmMbQ3wPLzG:45,
YZJD17Tb3r6qmNdW:103, bNXq2MryLf1zgkGC:17, bfahg3HYcv8mJADz:61, bgwnMJLkTdBz1FDp:39, dj2czpb3DJ6RHTPB:31,
h4MZnRNQGTV7xDLm:70, j8LqxA7HRtwW1Qkn:3, kKj7rcxZv2CnQRp4:3, mdX32Wqr6c17YHKh:11, tThzcDrNyYnqGpkj:37 (three
warriors), v1d46mD2r83jHQYJ:121, wkm1BNJx6VgTy7PR:16, xRAP7DZXHrb2Kgvt:7, xavnym2tfN7ZrCHw:26, zdCtVp82TBfK4RJh:71
