# EV-0031: Aspect of the Viper restores one lump of mana every 5 s from its application

- Claim: Aspect of the Viper restores its mana in one lump every 5.0 s, counted from the aura's application and apart
  from the regeneration ticks; the lump follows `Int x (22/35 x (0.9 - clamp(mana%, 0.2, 0.9)) + 0.11) + 24.5` in
  shape, read at the lump's own instant.
- Sources: Viper applications (34074) of 160 hunter-reports in 80 TBC Anniversary reports of zones 1047, 1048, 1056,
  1060 and 1062 (fresh.warcraftlogs.com); Intellect from the combatant info of rLfbQGJjAtcFdwTX, gPvHaGtKcbrp2WMX and
  ZD4FNtj3Y1VMAdQX
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: reports up to 2026-12-19; the first report date is not recorded
- Pull request: #579

A cast event's resources give the hunter's mana before the cost (`classResources`). The logged cost is the unreduced
cost (a Steady Shot logs 110 where it costs 99), so start every pair at an uncosted point: an Auto Shot cast or a gain
event. The residual of a pair is the second snapshot's mana less the first's. No `resourcechange` event carries a Viper
ability, so find the lumps as residuals:

- Take pairs inside Viper windows (applybuff to removebuff of 34074) under 0.9 s long.
- Leave out every pair that holds an energize event of the player. Judgement of Wisdom gains of 74 and 82 to 90 arrive
  without a snapshot.
- Count a residual 40 or more above the regeneration as a lump.

7,309 pairs remain. For the cadence, fold the lump times on the Viper application. For the amount, divide each lump by
the formula at the mana fraction of the snapshot before it.

| Mana fraction | Median lump | Lump / formula (63 lumps with a known Intellect) |
| ------------- | ----------: | -----------------------------------------------: |
| 0 to 0.2      |         209 |                                             1.07 |
| 0.2 to 0.4    |         199 |                                             1.07 |
| 0.4 to 0.6    |         165 |                                             1.12 |
| 0.6 to 0.8    |         117 |                                             1.20 |
| 0.8 to 1.0    |          74 |                                             1.22 |

- Cadence: 17 gaps between consecutive lumps in one window are all multiples of 5 s (10 s: 9, 15 s: 3, 20 s: 4, 30 s:
  1); no 2.5, 3 or 7.5 s gap, and no 5 s gap either (0 of 17). Lumps are found only in short pairs (2 to 5 % of pairs
  against about 9 % expected), so a missed lump turns a 5 s gap into a 10 s one and 0 of 17 does not rule 5 s out.
- Phase: folded on the application at 5.0 s, 436 lumps of 100 to 340 mana in 75 windows of 29 hunters give a Rayleigh R
  of 0.38 (0.04 for random times) at an offset of -106 ms; this was computed before the energize filter, and a 2.5 s
  fold gives R = 0.33 only as the harmonic of 5 s. Periods of 2, 3, 4 and 6 s give 0.04 to 0.06.
- Regeneration ticks: the median regeneration tick is the same inside and outside Viper windows for 13 of 14 hunters,
  so Viper adds nothing to the ticks.
- Net gain: a median 15 mana per second more inside Viper than outside (56 hunters with 60 s or more of each).
- Amount: the lumps follow the formula's shape and sit 7 to 22 % above it, more at high mana. 63 lumps are too few to
  set the scale, and the combatant-info Intellect is the value at the fight's start, not in the fight. The scale stays
  open; the sim keeps the formula.
- Mana Drain (29471): an 8 mana energize that some hunters log at 0.6 to 1.2 per second, at the same rate inside and
  outside Viper; it is not Viper.
- Not tested: the Gronn Stalker 2-piece bonus.
- Lumps are found only in short pairs, 2 to 5 % of the pairs against about 9 % expected, so the count of lumps per
  window is low.
