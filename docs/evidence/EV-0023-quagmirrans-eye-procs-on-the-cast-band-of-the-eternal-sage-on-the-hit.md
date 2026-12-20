# EV-0023: Quagmirran's Eye procs on the cast, Band of the Eternal Sage on the hit

- Claim: Quagmirran's Eye (33297) procs when the spell is cast, whether or not it lands; Band of the Eternal Sage
  (35083), whose proc row states the same mask, procs when the spell hits; Sextant of Unstable Currents and Shiffar's
  Nexus-Horn proc on the hit.
- Sources: whole-report casts, buffs and damage of every player in the 20 reports EV-0015 lists, all fights
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: #579

A travel-time spell (Shadow Bolt, Frostbolt, Fireball, Pyroblast, Ice Lance) logs its cast and its damage half a
second or more apart. For each application or refresh of the proc buff on its wearer, look for the wearer's own cast
event and own direct damage event of a travel-time spell within 20 ms. A proc with neither, or with only another
spell's event, does not count toward the timing.

Then, for each of the Quagmirran's Eye wearers' travel-time casts, find the damage event that lands it and whether a
proc sat on the cast.

| Proc (buff)                          | Wearers | On the cast | On the damage | On both | Other spells only | Nothing within 20 ms |
| ------------------------------------ | ------: | ----------: | ------------: | ------: | ----------------: | -------------------: |
| Quagmirran's Eye (33370)             |      65 |         666 |             1 |       1 |              1605 |                  199 |
| Band of the Eternal Sage (35084)     |     101 |          13 |           889 |       3 |              1764 |                  513 |
| Sextant of Unstable Currents (38348) |       9 |           0 |            47 |       0 |               382 |                   36 |
| Shiffar's Nexus-Horn (34321)         |       3 |           0 |             1 |       0 |                80 |                   18 |

| Quagmirran's Eye wearers' travel-time casts | Casts | With a proc on the cast |
| ------------------------------------------- | ----: | ----------------------: |
| Landed                                      | 15900 |                     633 |
| Fully resisted or missed                    |   330 |                      15 |

- Quagmirran's Eye: 666 procs on the cast, 1 on the damage.
- Quagmirran's Eye on a spell that misses: 15 of its 648 procs on a cast sit on a cast that is later fully resisted
  (2.3 %), the wearers' resist share is 2.0 %, so a miss does not stop the proc.
- Band of the Eternal Sage: 889 procs on the damage, 13 on the cast, though its row states the same proc mask, 0x10000,
  as Quagmirran's Eye.
- Sextant of Unstable Currents: 47 on the damage, none on the cast.
