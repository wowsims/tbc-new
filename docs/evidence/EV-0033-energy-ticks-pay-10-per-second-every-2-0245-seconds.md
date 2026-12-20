# EV-0033: Energy ticks pay 10 a second every 2.0245 s, and Adrenaline Rush restarts the tick

- Claim: Energy regenerates in ticks every 2.0245 s that pay 10 energy a second in whole energy, 20 or 21 a tick with
  the fraction carried on; Adrenaline Rush doubles the pay, keeps the period and restarts the tick timer at its
  application and again at its fade, with no partial and no immediate tick.
- Sources: whole event streams with resources of rogue 10 and 25 in HBvA7kKVNqp62FGc, 191 in 3cWq9bkxHaZwnPVC, 29 in
  JQv9tHcYCTN741nR, 12 in Lt2agJVTpNjnG4wB and 40 in PFbpZ8N3L4dKkDYf
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17 (the same rogues as EV-0028)
- Pull request: #579

A cast event's resources give the rogue's energy before the cost (`classResources`, power type 3). The residual of two
consecutive casts of one rogue in one fight is the second cast's energy less the first's energy after its cost. Leave
out pairs that hold an energize event of the rogue (Thistle Tea, Relentless Strikes). Split each fight into segments
at the Adrenaline Rush (13750) applications and fades. Score the pairs whose residual is 0 or one tick against a tick
grid of period P and phase phi per segment, and search P and phi for the fewest mismatches. For the amount, take the
pairs that hold exactly one grid tick, 80 ms or more from both snapshots.

| Period P  | Mismatch against a whole-tick grid (356 segments, 27,562 pairs) |
| --------- | --------------------------------------------------------------: |
| 2000 ms   |                                                            18 % |
| 2020 ms   |                                                           4.3 % |
| 2024.5 ms |                                                           2.5 % |

- Ticks: the six rogues give 40,212 consecutive-cast residuals in all. Of those with a gap of 0.3 to 0.6 s (the count of
  that subset is not recorded), 60 % are 0, 20 % are 20 or 21 and 15 % are +5 (an ability whose logged cost is 5 too
  high); no other value reaches 2 %. Energy comes in ticks, not continuously.
- Period: the fewest mismatches are at 2024.5 ms; the range within 10 % of the minimum is 2023 to 2026 ms.
- Amount: of 5,044 pairs with exactly one tick, 3,834 gain 20 and 1,210 gain 21; the share of 21 is 24.0 % (Wilson
  22.8 to 25.2 %) and the mean tick 20.240 (20.228 to 20.252), 10 a second times 2.024 s. A pay of 20.2 every 2.02 s
  would give 20 % of 21 and P = 2.02 s.
- Adrenaline Rush, amount: of 64 pairs with one grid tick inside a window, 56 gain 40 or 41 (share of 41 50 %, 37 to 63
  %, mean 40.50); the other 8 gain 0. No 20 appears inside a window.
- Adrenaline Rush, application: the grid fitted to the ticks inside each of 83 windows sits at the application time +87
  ms (median), 90 % within 250 ms (25 % for a uniform phase). The grid from before the window predicts the inside ticks
  no better than a random phase (481 mismatches against 388 for a random phase).
- Adrenaline Rush, fade: the grid after the fade sits at the removal time +85 ms (83 % within 250 ms, 77 windows) and 0
  % within 250 ms of the grid from the application.
- Adrenaline Rush, no partial or immediate tick: in 60 pairs from the Adrenaline Rush cast to the next cast (up to 1.1
  s), the gain is 0 every time; the first doubled tick comes about 2.02 s after the application.
- Phase between fights: not tested for energy.
- Not tested: cat form shifts, other changes of the regeneration rate.
