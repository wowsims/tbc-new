# EV-0001: How far each hit pushes back a hardcast

- Claim: The first hit that pushes a hardcast back delays it 1.0 s, and each later one 0.2 s less (0.8, 0.6, 0.4, then
  0.2 for every hit after), each capped at the cast's progress: the time cast less the pushback already taken.
  Periodic damage pushes nothing back.
- Sources: C6hAv4gX2pzqjRJF (121 fights) and xY8DQrLjcqPNXpT3 (71 fights), every player's `begincast` and `cast`
  events with their damage taken
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-07 (xY8DQrLjcqPNXpT3) and 2026-10-16 (C6hAv4gX2pzqjRJF)
- Pull request: #580

Pair each `begincast` with the `cast` of the same spell. Take the cast's base length as the median length of at least
three hit-free casts of the same spell by the same player within 20 s, and keep it only when their spread is 60 ms or
less. The delay is the cast's length less that base. Attach the player's damage taken between the two events. This
leaves 723 casts with hits.

For casts with several hits, take only spells that are never resisted in these reports (Lightning Bolt, Steady Shot,
Seed of Corruption, Chain Lightning, Frostbolt, Starfire) and casts with no periodic damage inside. Assume that every
hit pushes, so each model has no free parameter.

## Casts with one hit

353 casts took one landed direct hit and no periodic damage.

| Delay                   | Casts |
| ----------------------- | ----: |
| about 0 (resisted)      |   169 |
| fits `min(1000 ms, t)`  |   168 |
| fits a flat 0.5 s       |     1 |
| fits nothing (outliers) |    15 |

Here t is how far into the cast the hit came. A fit is within 25 ms.

- Pushback resists: Shadow Bolt 54 of 73, Chain Heal 42 of 51, Holy Light 13 of 17, Healing Wave 4 of 4 and Flash Heal
  4 of 4 pushed nothing, in line with talents such as Intensity and Healing Focus.
- The 15 outliers are pairing or base errors, among them two Auto Shot rows and a few Shadow Bolts with negative delays.
- The cap: about 115 pushed hits in the first second each delay the cast by about t: 27 ms gives 33, 51 gives 49, 202
  gives 198, 508 gives 498, 780 gives 783 and 998 gives 994.

## Casts with several hits

| Model                                         | Fits within 30 ms |
| --------------------------------------------- | ----------------: |
| 1.0, 0.8, 0.6, 0.4, 0.2 s, capped by progress |          22 of 24 |
| 1.0 s every hit                               |           2 of 24 |
| 0.5 s every hit                               |           1 of 24 |
| 1.0, 0.8, 0.6, 0.4, 0.2 s, no cap             |           3 of 24 |

- The cap counts pushback already taken. Seed of Corruption, hits at 182 and 560 ms: 182 + min(800, 560 − 182) = 560
  predicted, 555 observed. Steady Shot, hits at 585 and 1220 ms: 1220 predicted, 1218 observed.
- The two misses: one Lightning Bolt whose two hits were both resisted (+10 ms), and one Starfire.
- The 0.2 s floor after five hits rests on one cast, from a first count over the same reports that was not repeated: a
  Seed of Corruption with 7 hits was delayed 3112 ms, against 3114 predicted with the floor and 2714 for a rule that
  stops after five hits.
- A resisted hit does not seem to take a step. One clean case: a Shadow Bolt with hits at 159 and 1168 ms was delayed
  1005 ms, so the first hit was resisted and the second pushed the full 1.0 s. n = 1, so this is not settled.

## Periodic damage

- Casts hit only by periodic damage: 223 of 242 sit within 30 ms of no delay.
