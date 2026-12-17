# EV-0021: Dragonspine Trophy, Band of the Eternal Champion, the Twin Blades and Madness roll a chance per hit

- Claim: Dragonspine Trophy, Band of the Eternal Champion, The Twin Blades of Azzinoth and Madness of the Betrayer do
  not proc on the first eligible hit once their cooldown is over; they roll a chance on each eligible hit.
- Sources: whole-report buffs and damage of every player in the 20 reports EV-0015 lists, all fights
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: #579

Take each wearer's applications and refreshes of the proc buff: Haste (34775), Band of the Eternal Champion (35081),
The Twin Blades of Azzinoth (41435), Forceful Strike (40477). The wearers are the players who receive the buff. Count
the wearer's eligible landed hits (hit types 1, 2, 4, 6, 15, 16, 17, not periodic): white swings and Auto Shot, and
the specials the spell store types melee or ranged, melee only for the Twin Blades. For two procs in one fight, count
the eligible hits after the first proc's cooldown ends (20 s, 60 s, 45 s; none for Madness) and before the second proc.
A proc that fires whenever its condition is met reads 0 there every time.

| Item (proc buff)                     | Reports | Wearers | Windows | Windows with 0 hits | Median hits | Mean hits | Chance per hit |
| ------------------------------------ | ------: | ------: | ------: | ------------------: | ----------: | --------: | -------------: |
| Dragonspine Trophy (34775)           |      20 |      81 |    3073 |               1.5 % |          13 |      18.7 |          5.1 % |
| Band of the Eternal Champion (35081) |      18 |     111 |    1366 |               1.5 % |          13 |      18.6 |          5.1 % |
| The Twin Blades of Azzinoth (41435)  |       6 |       8 |     171 |                 0 % |          15 |      21.1 |          4.5 % |
| Madness of the Betrayer (40477)      |      16 |      42 |    2475 |               2.7 % |          12 |      17.4 |          5.4 % |

- Dragonspine Trophy: the first eligible hit after the cooldown procs in 1.5 % of 3073 windows; the median wait is 13
  hits.
- Band of the Eternal Champion and The Twin Blades: the same shape, 1.5 % and 0 %.
- Madness of the Betrayer: no cooldown; 12 hits between procs at the median.
- Chance per hit: 1 / (1 + mean hits), a rough reading that pools white swings, specials and every weapon speed; it
  sets no rate.
- Fights that ended before the next proc: 866 of Dragonspine Trophy's 1062 such windows held at least one eligible hit
  after the cooldown.
