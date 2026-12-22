# EV-0029: Demonslaying's Smite Demon procs about once a minute of weapon speed, on Demons only

- Claim: Enchant Weapon - Demonslaying (912) casts Smite Demon (13907) about 1.05 times a minute of the rolling hit's
  weapon speed on the enchanted hand's landed melee hits against Demons, read as procs per minute rather than a flat
  chance per hit, and never off a hit on anything else.
- Sources: 2Y6Wb17yHFTV8Cna (Black Temple, 48 fights), bQa2Tn6gJNqdhVXP (Black Temple, 49 fights) and 2689BGCX1mynQVbH
  (Hyjal, 13 fights), the full streams of the three players who wear the enchant
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-12-17 to 2026-12-18
- Pull request: not recorded

Find the wearers by scanning each report's ability list for 13907: 1 of the first 1,409 readable reports of zones
1047, 1048, 1056, 1060 and 1062 holds it, and 3 of the next 280 of zone 1060 (Black Temple and Hyjal), of two players.
Leave out Lcb7nYmMNwaZBFQX: it is the same raid and player as bQa2Tn6gJNqdhVXP, boss fights only.

The three wearers are warriors. Two dual wield with 912 on both hands at 2.6 to 2.7 s; the third holds a 1.7 s one hand
and a shield. A hand is enchanted where the combatant info shows 912 as its permanent enchant (gear slots 15 and 16).
Gear snapshots come only at boss fights, so count a fight only when the snapshot before it and the one after it show the
same enchanted weapon. This drops fights 28 to 38 of 2689BGCX1mynQVbH and its fights before the first snapshot.

- Procs: every Smite Demon damage event of a wearer, a resisted one (hit type 14) included. All 185 sit 18 ms before
  to 2 ms after a landed hit of the same player on the same target.
- Demons: the NPCs a proc landed on, by NPC id: Shahraz, Illidan, Supremus, Flame of Azzinoth, the Illidari
  Fearbringer, Boneslicer, Defiler, Centurion, Heartseeker and Nightlord, the Priestesses of Torment and Delight, the
  Mistresses of Woe and Dementia and Parasitic Shadowfiend in Black Temple, and Anetheron, Archimonde and Azgalor in
  Hyjal.
- Rolling hits: landed (hit types 1, 2, 4, 6) white swings, Heroic Strike, Cleave, Bloodthirst, Whirlwind once per
  landed hand, Devastate, Revenge, Victory Rush and Hamstring on a Demon.
- Execute: leave it out, with every proc from 25 ms before to 15 ms after it. A landed Execute rolls twice, once for
  its cast's attack and once for its damage (EV-0036). Here it reads 24 procs on 183 lone hits, more than one roll fits
  (one roll: under 1e-5).
- Shield Slam, Rend's landing and Thunder Clap: not counted. Lone ones show no roll (0 procs on 57 and 68 where 2.2 and
  2.6 are expected).
- Rate: procs over Σ(weapon speed of the rolling hit ÷ 60). Price the off-hand Whirlwind at the off-hand speed, every
  other special at the main-hand speed, and a dual wielder's white swings at the mean of the two hands.
- Lone white swings: a white swing with no other event of the wearer on that target from 35 ms before to 25 ms after,
  and a proc from 20 ms before to 12 ms after it.
- Intervals: Poisson over the pooled procs, and a 4,000-draw bootstrap over fights.

Picking Demons by their procs biases the rate up, so two readings remove that pick: only the hits after each Demon NPC's
first proc, and the Demon bosses named before the data.

| Reading (3 wearers pooled)                                    | Rolls | Procs |  PPM | 95 %                                        |
| ------------------------------------------------------------- | ----: | ----: | ---: | ------------------------------------------- |
| All rolling hits                                              | 3,735 |   160 | 1.03 | 0.87 to 1.19 (fight bootstrap 0.90 to 1.20) |
| All rolling hits, Whirlwind once per cast                     | 3,471 |   160 | 1.11 | 0.94 to 1.28 (fight bootstrap 0.96 to 1.30) |
| All rolling hits after each Demon NPC's first proc            | 3,036 |   132 | 1.05 | 0.87 to 1.23                                |
| Lone white swings                                             | 1,639 |    63 | 0.94 | 0.71 to 1.17                                |
| Shahraz and Illidan                                           | 1,430 |    55 | 0.87 | 0.64 to 1.11                                |
| Shahraz, Illidan, Supremus, Archimonde, Azgalor and Anetheron | 2,320 |    84 | 0.90 | 0.71 to 1.09                                |

- Demonslaying: about 1.05 PPM, 95 % 0.87 to 1.2, from the all-hits readings; the lone white swings (0.94) and the Demon
  bosses named before the data (0.87 to 0.90) read lower and exclude 1.2.
- Per wearer, all rolling hits: 1.05, 1.02 and 1.01 PPM. Lone white swings: 1.19 [0.83, 1.69] (28 of 544 at 2.6 s),
  0.74 [0.51, 1.08] (26 of 793 at 2.65 s) and 1.05 [0.56, 1.96] (9 of 302 at 1.7 s).
- Weapon speed: the 1.7 s hand procs on 16 of 558 rolls (2.9 %), the 2.6 s hands on 144 of 3,177 (4.5 %). A flat 4.5 %
  would give the 1.7 s hand 25.3 procs (16 or fewer: P = 0.033); 1.0 PPM gives it 2.8 %. One wearer, so this leans to
  procs per minute and does not settle it.
- Non-Demons: 0 procs on about 9,800 rolling hits on 65 NPCs of the first wearer alone (Gathios, Teron, Gurtogg,
  Naj'entus and others); the other two wearers read alike.
- Illidan: his procs spread over all three of his fights; only the flame phase, with no melee, holds none.
- Trigger kinds, lone hits, PPM per roll against white's 0.94: Heroic Strike 1.12 (25 of 535), Bloodthirst 1.38 (17 of
  278), Whirlwind 0.82 per landed hand (18 of 504), Cleave 1.74 (5 of 64), Revenge 1.41 (2 of 50), Devastate 0.71 (2 of
  99). Each fits one roll; all but Heroic Strike are small samples.

Caveats:

- Three players, one class (warrior), two raid days, Black Temple and Hyjal only; 160 procs in the rate.
- Only one wearer holds a weapon of another speed, so procs per minute against a flat chance is a lean.
- Whether the three wearers ran the same game build is not recorded.
- A 2.7 s main hand and a 2.6 s off hand are priced at 2.65 s; the white-swing rate is at most 2 % off for it.
