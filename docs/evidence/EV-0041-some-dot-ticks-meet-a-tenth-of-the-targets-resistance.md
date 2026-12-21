# EV-0041: Ticks of Immolate, Flame Shock, Moonfire, Flamestrike, Explosive Trap and Deadly Poison meet about a tenth of the target's resistance

- Claim: A tick of Immolate, Flame Shock, Moonfire, Flamestrike, Explosive Trap or Deadly Poison rolls its partial
  resist at about a tenth of the resistance coefficient that the target's resistance gives, plus the whole level part
  (EV-0039), while a tick of Shadow Word: Pain, Vampiric Touch, Corruption, Curse of Agony, Siphon Life, Serpent
  Sting or Fireball meets the whole resistance, as direct hits do.
- Sources: damage of every player and pet, with each report's enemy Curse of the Elements and Curse of Shadow
  debuffs, Chromatic Resistance Aura (41453) buffs and CombatantInfo. Illidari Council fights 6JM4phDWwRaTBHZd 68;
  8WQhBYGqwdtPbrzC 60, 61; 8pABKtPH4fhydgaZ 79; HBvA7kKVNqp62FGc 77, 80, 81; J9tw41MHvbqA8a3x 58; Lt2agJVTpNjnG4wB
  60; NZfq8724ckFKXbzw 8; PFbpZ8N3L4dKkDYf 65; QnwmkM83CGagFp1q 63; Thbgp3vPrmFCq6BZ 29, 30, 31; W7gDF6jcA28VhYmz 11,
  12, 13; WardPVkm6gA4JnNj 62; XkCNyp2zrMKTdnfG 53, 54; hNp4zWcZkYa1mrA3 99; rKL89QXTyHk4ZgRn 44, 45, 46;
  rNYZ6dMK9XDaPbHA 7; vHabdfCkTznX3A42 105, 171, 232, 233, 234, 235; yJQ3CYrdvMHbFZKz 8; ycMQLfnVFdT1348j 154, 221.
  Supremus fights 6JM4phDWwRaTBHZd 20; 8WQhBYGqwdtPbrzC 16; 8pABKtPH4fhydgaZ 19; HBvA7kKVNqp62FGc 24;
  J9tw41MHvbqA8a3x 13; Lt2agJVTpNjnG4wB 10; NZfq8724ckFKXbzw 2; PFbpZ8N3L4dKkDYf 16; QnwmkM83CGagFp1q 15;
  RbmD8wHP7p9ZTVBt 16; VpBJfyw8RGPtvmQr 30; W7gDF6jcA28VhYmz 2; WardPVkm6gA4JnNj 5, 9; XkCNyp2zrMKTdnfG 17;
  hNp4zWcZkYa1mrA3 50; rKL89QXTyHk4ZgRn 11; rNYZ6dMK9XDaPbHA 2; vHabdfCkTznX3A42 58, 119, 184; yJQ3CYrdvMHbFZKz 2;
  ycMQLfnVFdT1348j 100, 171, 173. Hyjal Summit trash fights with Fel Stalkers 2m47yQkHhZnzMjT8 33, 34, 36, 37;
  3cWq9bkxHaZwnPVC 53, 54, 57, 58; BaYVmpjKAx1Q7wdq 34, 35, 37, 38; Mj2a6yc4JH9T1gmP 34, 35, 37, 38; WardPVkm6gA4JnNj
  102, 103, 107, 108; hNp4zWcZkYa1mrA3 23, 24, 26, 27; mhH8FajV1w7D9AbX 32, 33, 36, 37; my7nYcVvxRLZAFNW 34, 35, 37,
  38; vB7rTbDXq4jCGQ8R 36, 37, 39, 40, 46, 47, 49, 50, 93, 94, 96, 97, 103, 104, 106, 107; vHabdfCkTznX3A42 35, 36,
  38, 39; ycMQLfnVFdT1348j 37, 38, 40, 41, 48, 49, 51, 53; yjrk6pRHTYFNcKDA 31, 32, 35, 36
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-09-08 to 2026-12-17
- Pull request: #616

Take every landed damage event (hit types 1, 2, 16 and 17) that a player, or a player's pet or totem, deals to a member
of the Illidari Council, to Supremus or to a Fel Stalker. Keep a periodic tick apart from a direct hit of the same
spell by the event's `tick` field. Leave out every spell EV-0015 lists as taking no partial resist, and Shadowfury,
Hurricane and Starshards. Read each hit's resist step from `resisted / unmitigatedAmount`, rounded to the nearest
quarter (EV-0039).

Find the resistant targets from the direct hits, not from a list of names: every enemy and school whose players'
direct hits read well above the 6% level part. Three do:

- Gathios the Shatterer and the other Council members under Chromatic Resistance Aura, which game files give as 250
  resistance to every school but holy (41453). Count a member only in a report that logs the aura on that member, and
  leave out his hits within 2 s of an aura change on him. The aura down is the zero-resistance control on the same
  target.
- Supremus in fire. His other schools read the level part.
- Fel Stalkers in Hyjal Summit, in every school but holy. Their white swings glance as often as those of the level 70
  trash (0.053), and Consecration and Exorcism read 0 partials on them (11,775 ticks, 42 hits), so they have no level
  part.

Two reports of one raid count once: leave out qZBK2QVcPgyvwaXd (yJQ3CYrdvMHbFZKz) and rzda6fnw37tJL9Rk
(8WQhBYGqwdtPbrzC).

Turn a mean step m into the sim's resistCoeff c with `partialResistRollThresholds`, inverted. The level part c_lvl is
0.08 at level 73 (EV-0039) and 0 on a Fel Stalker. The share of the resistance part a tick meets is
f = (c(tick mean) − c_lvl) / (c(control mean) − c_lvl). The control is the same casters' direct hits of the same
school on the same target, in the same aura state; for Deadly Poison it is the same rogues' Instant Poison. So f is
1 when a tick meets the whole resistance and 0.1 when it meets a tenth, whatever the target's resistance, curses and
the caster's Spell Penetration. Count a caster for f only with 5 or more ticks and 5 or more control hits. On the
Council with the aura up, also give the sim's mean at c = R/350 + 0.08 (whole) and c = R/3500 + 0.08 (a tenth), R =
max(0, 250 − curse − Spell Penetration) for each hit, curse and Spell Penetration as EV-0039 reads them. Confidence
intervals are the 2.5% and 97.5% points of 1000 bootstrap draws over (report, caster).

| Target, school             | Hits or ticks           | Landed | Casters | Mean resisted share   | f (casters)            | Sim, whole / a tenth |
| -------------------------- | ----------------------- | -----: | ------: | --------------------- | ---------------------- | -------------------- |
| Council, aura up, fire     | Direct hits             |    596 |      78 | 38.13% [36.26, 39.86] |                        | 39.39% / 9.35%       |
| Council, aura up, fire     | Flame Shock ticks       |    872 |      39 | 9.98% [9.02, 11.32]   | 0.12 [0.09, 0.15] (23) | 41.31% / 9.54%       |
| Council, aura up, fire     | Immolate ticks          |    672 |      28 | 8.85% [7.94, 9.85]    | 0.10 [0.07, 0.15] (14) | 40.94% / 9.51%       |
| Council, aura up, fire     | Fireball ticks          |    217 |       4 | 36.06% [33.61, 39.03] | 0.95 [0.86, 1.07] (4)  | 37.29% / 9.14%       |
| Council, aura up, arcane   | Direct hits             |  1,861 |      49 | 37.22% [35.41, 38.78] |                        | 38.05% / 9.21%       |
| Council, aura up, arcane   | Moonfire ticks          |    434 |      16 | 10.89% [9.33, 12.44]  | 0.15 [0.09, 0.20] (12) | 38.85% / 9.29%       |
| Council, aura up, shadow   | Direct hits             |  3,537 |      84 | 39.62% [38.31, 40.85] |                        | 39.77% / 9.38%       |
| Council, aura up, shadow   | Shadow Word: Pain ticks |  1,207 |      23 | 37.55% [34.15, 40.27] | 0.92 [0.86, 0.98] (22) | 40.59% / 9.48%       |
| Council, aura up, shadow   | Vampiric Touch ticks    |  1,045 |      22 | 38.76% [35.00, 41.73] | 0.96 [0.89, 1.04] (22) | 40.64% / 9.49%       |
| Council, aura up, shadow   | Corruption ticks        |    671 |      20 | 37.41% [33.41, 41.13] | 0.98 [0.87, 1.07] (20) | 40.65% / 9.49%       |
| Council, aura up, shadow   | Siphon Life ticks       |    205 |       3 | 38.41% [35.78, 47.12] | 0.95 [0.91, 1.06] (3)  | 43.62% / 9.80%       |
| Council, aura up, shadow   | Curse of Agony ticks    |    190 |      11 | 32.11% [19.26, 39.66] | 0.80 [0.43, 0.99] (11) | 45.80% / 10.03%      |
| Council, aura up, nature   | Direct hits             |  1,872 |      33 | 52.04% [50.15, 53.84] |                        | 55.04% / 11.06%      |
| Council, aura up, nature   | Serpent Sting ticks     |    556 |      28 | 56.65% [54.26, 58.94] |                        | 57.27% / 11.36%      |
| Council, aura up, nature   | Deadly Poison VII ticks |    335 |      13 | 13.06% [10.57, 14.76] | 0.13 [0.08, 0.17] (4)  | 57.27% / 11.36%      |
| Supremus, fire             | Direct hits             |    866 |     103 | 29.79% [27.54, 32.28] |                        |                      |
| Supremus, fire             | Flame Shock ticks       |  1,663 |      51 | 8.67% [8.02, 9.37]    | 0.11 [0.08, 0.14] (41) |                      |
| Supremus, fire             | Immolate ticks          |    605 |      28 | 8.64% [7.73, 9.48]    | 0.12 [0.09, 0.18] (12) |                      |
| Supremus, fire             | Fireball ticks          |    173 |       3 | 25.29% [22.64, 29.08] | 1.15 [1.00, 1.27] (3)  |                      |
| Fel Stalker, arcane        | Direct hits             |  8,455 |      44 | 34.35% [33.29, 35.35] |                        |                      |
| Fel Stalker, arcane        | Moonfire ticks          |    620 |      14 | 3.39% [2.32, 4.21]    | 0.10 [0.07, 0.12] (11) |                      |
| Fel Stalker, fire          | Direct hits             |    134 |      26 | 35.07% [30.83, 38.38] |                        |                      |
| Fel Stalker, fire          | Flamestrike ticks       |    313 |      12 | 3.75% [3.09, 4.46]    | 0.10 [0.09, 0.12] (10) |                      |
| Fel Stalker, fire          | Explosive Trap ticks    |    823 |      10 | 4.34% [3.95, 4.68]    |                        |                      |
| Fel Stalker, shadow        | Direct hits             |  6,320 |      42 | 37.40% [36.58, 38.16] |                        |                      |
| Fel Stalker, shadow        | Shadow Word: Pain ticks |    916 |      10 | 35.40% [34.34, 36.33] | 0.94 [0.87, 1.02] (6)  |                      |
| Fel Stalker, shadow        | Vampiric Touch ticks    |    371 |       9 | 37.60% [35.07, 39.25] | 1.05 [0.98, 1.14] (6)  |                      |
| Fel Stalker, shadow        | Curse of Agony ticks    |    202 |       5 | 33.79% [32.66, 43.92] | 0.92 [0.88, 1.20] (4)  |                      |
| Fel Stalker, nature        | Direct hits             |  1,008 |      25 | 34.45% [33.22, 35.95] |                        |                      |
| Fel Stalker, nature        | Deadly Poison VII ticks |    134 |      10 | 4.29% [2.37, 6.94]    |                        |                      |
| Council, aura down, fire   | Flame Shock ticks       |  1,061 |      38 | 5.73% [5.15, 6.31]    |                        |                      |
| Council, aura down, fire   | Immolate ticks          |    711 |      26 | 6.12% [5.23, 6.93]    |                        |                      |
| Council, aura down, arcane | Moonfire ticks          |    491 |      14 | 5.65% [4.57, 6.86]    |                        |                      |
| Council, aura down, nature | Deadly Poison VII ticks |    539 |      12 | 4.55% [3.72, 5.38]    |                        |                      |

- Immolate, Flame Shock and Moonfire: their ticks meet about a tenth of the resistance part on every resistant target,
  f 0.10 to 0.15, while their own direct hits meet all of it. Each of the 65 Flame Shock, 26 Immolate and 24 Moonfire
  casters with enough ticks reads f under 0.6 (median 0.09, 0.10 and 0.13).
- Immolate, Flame Shock and Moonfire, level part: with the aura down the same ticks read 5.65% to 6.12%, the 6% level
  part, so they keep the whole level part and take nothing extra without resistance.
- Immolate, Flame Shock and Moonfire, step shape: one roll at a tenth fits the counts. The Council's fire ticks read
  70.5/22.0/6.7/0.8% (1,544 ticks) against 72.0/20.3/6.6/1.1% at a tenth (chi-square 3.7); a mix of ticks at the whole
  resistance and ticks at the level part with the same mean gives 74.1/15.9/8.0/2.1% (chi-square 53.0). Supremus's
  read 8.7 against 24.1, the Fel Stalkers' Moonfire 3.0 against 28.9.
- Immolate, Flame Shock and Moonfire, a tenth against a fixed amount: the extra coefficient over the level part is
  0.0465 [0.0376, 0.0564] on the Council in fire and 0.0355 [0.0283, 0.0421] on Supremus, against 0.0428 and 0.0317 at
  a tenth of each target's resistance part (0.43 and 0.32). Flame Shock and Immolate read +0.0110 [−0.0012, +0.0245]
  more on the Council than on Supremus, where a tenth gives +0.0111 and a fixed amount 0; 4% of the bootstrap draws
  fall at 0 or below.
- Immolate, Flame Shock and Moonfire, fitted hit by hit: a tenth (no free parameter) gives a log likelihood of
  −5328.7 over the 7,913 ticks, a fixed 0.046 over the level part −5326.4, and a fitted share f = 0.112 [0.099,
  0.124] (no caster clustering) −5327.1. A fixed share that replaces the level part fits worse (−5382.3), because the
  Fel Stalkers have no level part. Council ticks with no curse up (R 250, 115 ticks) read 9.57% [7.68, 11.36],
  against 11.18% at a tenth and 9.43% at the fixed amount. These targets' resistance parts lie too close together to
  rule the fixed amount out.
- Moonfire on the Council: 10.89% [9.33, 12.44], 1.6 points over a tenth (f 0.15 [0.09, 0.20]); on the Fel Stalkers
  it reads f 0.10 [0.07, 0.12].
- Flamestrike: its ticks on the Fel Stalkers read f 0.10 [0.09, 0.12] (10 mages), while its direct hits read
  36.11% (99 hits).
- Explosive Trap: its ticks on the Fel Stalkers read 4.34% [3.95, 4.68] (823 ticks, 10 hunters) and its direct hits
  37.99% (77 hits), f 0.117 [0.109, 0.129] (8 hunters with both).
- Flamestrike and Explosive Trap together on the Fel Stalkers read +0.0090 [+0.0030, +0.0156] over a tenth, and their
  step shape fits a tenth poorly (chi-square 16.1), so a tenth is not exact for every spell in this group.
- Deadly Poison VII: its ticks meet a tenth, though the spell has no direct part. On the Council they read 13.06%
  [10.57, 14.76] (13 rogues), against 11.36% at a tenth and 57.27% at the whole resistance; the same rogues' Instant
  Poison reads 57.38%. f is 0.13 [0.08, 0.17] (4 rogues), and 4.29% on the Fel Stalkers gives about 0.12.
- Fireball: its ticks meet the whole resistance, though the spell has a direct part: f 0.95 [0.86, 1.07] on the
  Council and 1.15 [1.00, 1.27] on Supremus (4 and 3 mages, ticks of about 23 before resists).
- Shadow Word: Pain, Vampiric Touch, Corruption, Siphon Life, Curse of Agony, Serpent Sting: their ticks meet the
  whole resistance, f 0.80 to 1.05 and Serpent Sting at 56.65% against 57.27%. Curse of Agony reads lowest, 0.80
  [0.43, 0.99] on the Council and 0.92 [0.88, 1.20] on the Fel Stalkers.
- No row property separates the two groups: neither a direct part (Fireball has one, Deadly Poison has none), nor the
  dispel type, the aura's period, the tick's bonus coefficient, the spell levels or the attribute words.
- Spell Penetration: whether it comes off the resistance before the tenth is not measured. Of the casters of these
  ticks 139 carry none and 40 carry 6 to 69, where it moves a tick's mean by under 1.5 points.
- Rain of Fire's hits (42218) on the Fel Stalkers read 1.61% (31 hits, 1 warlock), and the Infernal's Immolation
  (20153) on Supremus 9.00% (825 hits, 12 warlocks) against 32.81% for fire pets; both look like a tenth but are too
  thin or too indirect to count.
- Hurricane's hits on the Fel Stalkers take partials at the full share, 37.38% (1,940 hits, 16 druids).
- Pyroblast, Unstable Affliction, Curse of Doom, Devouring Plague, Drain Life and Immolation Trap: too few ticks on
  the resistant targets to place (4, 0, 38, 26, 21 and 0). Devouring Plague's 26 read 44.23%, Drain Life's 21
  38.10%, both near the whole resistance.
