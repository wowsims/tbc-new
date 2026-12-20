# EV-0034: Innervate multiplies only the Spirit-based regen by 5, at the full rate even while casting

- Claim: Under Innervate a regen tick is MP5 plus 5 times the full-rate Spirit-based regen, in or out of the
  five-second rule; MP5 is not multiplied.
- Sources: 586 Innervate (29166) applications on 232 targets in 80 TBC Anniversary reports of zones 1047, 1048, 1056,
  1060 and 1062 (fresh.warcraftlogs.com), among them 3fZ6w1n8YKR49WJb, Bp7AdKcrZaJx63WN, K4NYkgGXayf6vwqC,
  MHXFTtYp68mBcdrw, V8TRWgNJwQP6M2dL, W4gyX9JhQcZr8ndq, WrfdY1CtcmhGbR62, Zq8G96VtchAWDmwJ, gPvHaGtKcbrp2WMX,
  VRXFgdDcGQNrJHpw, nzFd6LKrPXahwx9W and MD9pRGvAtHyx8wrC
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: reports up to 2026-12-19; the first report date is not recorded
- Pull request: #579

Read the regen ticks from mana snapshots as in EV-0032. Of the 232 targets, 142 have fetched events, which give 383
Innervate windows. Keep players with at least 4 ticks inside an Innervate, 2.6 s or more after its start, and drop
duplicate uploads: 18 players remain. Per player, take medians of three ticks:

- L: the casting-rate tick outside Innervate.
- F: the full-rate tick outside Innervate.
- R: the tick inside Innervate.

With M the MP5 part of a tick, S the full Spirit-based part and c the share of S paid while casting, F = M + S and L =
M + c x S. Spirit only times 5 predicts R = M + 5S = 5F - 4M; everything times 5 predicts R = 5F. Solve M = (5F - R)/4
and c = (L - M)/(F - M) per player.

- R / F: median 4.19, interquartile 3.92 to 4.45; 16 of 18 players below 4.7, none at 5.0 (the highest are 4.70 and
  4.74). Everything times 5 would put every player at 5.0.
- c: 10 of 18 players land at 0.29 to 0.35 (the 30 % of Meditation or Intensity), one at 0.00 (a class without casting
  regen); median 0.30, interquartile 0.12 to 0.31. Five fall between -0.42 and 0.23 (few ticks inside Innervate or a
  noisy F).
- c by player: 3fZ6w1n8YKR49WJb:35 0.31, Zq8G96VtchAWDmwJ:16 0.30, Bp7AdKcrZaJx63WN:14 0.31, W4gyX9JhQcZr8ndq:31
  0.31, gPvHaGtKcbrp2WMX:19 0.29, V8TRWgNJwQP6M2dL:9 0.30, K4NYkgGXayf6vwqC:12 0.31, VRXFgdDcGQNrJHpw:17 0.30,
  MHXFTtYp68mBcdrw:4 0.35, WrfdY1CtcmhGbR62:9 0.00.
- M: 40 to 65 a tick (100 to 165 MP5) for the ten at c = 0.3, one at 15.
- While casting: almost every tick inside an Innervate is in the five-second rule, and those ticks read 4.2 times F,
  for example 1,506 for a druid with F = 335 and L = 132. Innervate lifts the casting-rate tick to the full Spirit
  regen times 5.
- Unexplained: three players read c = 0.59 to 0.60 (nzFd6LKrPXahwx9W:11, gPvHaGtKcbrp2WMX:10, MD9pRGvAtHyx8wrC:30).
- F is each player's own median full tick outside Innervate, which moves with Spirit buffs (MAD 0 to 66). The classes
  were not looked up.
