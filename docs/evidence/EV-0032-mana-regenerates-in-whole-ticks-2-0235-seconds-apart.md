# EV-0032: Mana regenerates in whole ticks 2.0235 s apart, each at the rate of its own instant

- Claim: Mana regeneration is paid in whole ticks every 2.0235 s on a grid whose phase is fixed within a fight and
  differs between fights and players; each tick is paid at one rate, chosen at its own instant: the full rate if it
  lands 5.0 s or more after the last costed cast completes and after the end of a channel, the casting rate otherwise.
- Sources: 300 player-report event sets in 65 TBC Anniversary reports of zones 1047, 1048, 1056, 1060 and 1062
  (fresh.warcraftlogs.com), among them yWfX1Q6Z87YqmjMC (pilot) and gPvHaGtKcbrp2WMX; for rate changes, the Innervate
  windows of EV-0034
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: reports up to 2026-12-19; the first report date is not recorded
- Pull request: #579

A cast event's resources give the player's mana before the cost (`classResources`), and a gain aimed at the player
(`resourcechange`) gives it after the gain. For consecutive snapshots x then y of one player in one fight, the
residual is y's mana less x's mana after x's cost. Count each case as follows:

- Start every pair at an uncosted point, an Auto Shot cast or a gain event. The logged cost is the unreduced cost (a
  Steady Shot logs 110 where it costs 99).
- Leave out pairs that hold an energize event of the player where clean residuals are needed. Judgement of Wisdom
  gains arrive without a snapshot.
- Drop duplicate uploads of one raid (45 of the 300 sets, found by identical cast and mana sequences).
- Grid fit: score the pairs whose residual is 0 or one tick (within 1) against a tick grid of period P and phase phi
  per player and fight. Search P and phi for the fewest mismatches.
- Five-second rule: keep the players with a clean split of low and full ticks (full at least 1.6 times casting).
  Classify each tick by the time since the player's last cast with a non-zero logged cost.

Five-second rule, the share of ticks by the time since the last costed cast (80 deduplicated player-reports):

| Time since the cast | Ticks | Casting rate | Full rate | Between the two |
| ------------------- | ----: | -----------: | --------: | --------------: |
| 2.0 to 4.0 s        | 7,065 |         76 % |       1 % |             3 % |
| 4.0 to 4.8 s        | 1,081 |         72 % |       2 % |             4 % |
| 4.8 to 5.0 s        |   242 |         64 % |      10 % |             7 % |
| 5.0 to 5.2 s        |   171 |         20 % |      46 % |             7 % |
| 5.2 to 5.5 s        |   278 |          9 % |      59 % |             6 % |
| 5.5 to 6.0 s        |   417 |          5 % |      61 % |             8 % |
| 6.0 to 7.0 s        |   623 |          2 % |      64 % |             7 % |
| 7.0 to 8.0 s        |   457 |          2 % |      70 % |             7 % |

The rest of each row sits above the full rate (other gains) or below the casting rate (stat changes).

Channels, ticks 5.2 s or more after the channel's own cast:

| Channel                | Ticks inside | At the casting rate | At the full rate | Ticks after the end | At the full rate |
| ---------------------- | -----------: | ------------------: | ---------------: | ------------------: | ---------------: |
| Blizzard (3 mages)     |           45 |                  35 |                2 |                  57 |               26 |
| Hurricane (1 druid)    |            4 |                   4 |                0 |                   6 |                2 |
| Tranquility (2 druids) |            3 |                   3 |                0 |                   1 |                1 |
| Drain Soul             |            0 |                     |                  |                   6 |                5 |

- Whole ticks: one whole-tick grid per fight explains 98.2 % of 66,831 pairs in 570 fight segments (at least 60 pairs
  and at most 6 % mismatch each) of 119 player-reports in 39 reports.
- Short gaps: of 3,670 pairs 250 to 700 ms long (24 players with a tick of 12 or more), 59.2 % gain nothing, 12.0 %
  exactly one tick and 2.7 % between 0.2 and 0.8 of a tick; a linear regeneration would put almost every one at 0.12 to
  0.35 of a tick.
- Period: 2.0235 s (2.0231 to 2.0239 s, bootstrap over segments); per-segment median 2023.5 ms, interquartile 2020 to
  2026.5 ms. Log timestamps jitter by about 50 ms, so the period is quoted to 0.5 ms only by pooling. The energy ticks
  give 2.0245 s on their own (EV-0033).
- Tick amount: a hunter's ticks alternate 16 and 17, or 10 and 11, which is what a rate times the period with a
  fractional carry would give. That reading is an inference: for mana only the alternation was seen; the carry is
  measured for energy (EV-0033).
- Phase within a fight: 123 segments split in half shift by a median 24 ms, 93 % under 100 ms; casting, Innervate and
  buffs do not move the grid.
- Phase between fights: one grid per player for a whole report fails (9 players in yWfX1Q6Z87YqmjMC, 12 to 21 %
  mismatch against 3 % per fight). The phase at a fight's start is uniform against the fight's start time.
- Five-second rule: the best threshold on the cast event's time is 5.01 to 5.08 s; bootstrap over players (200 draws)
  median 5.03 s, 95 % interval 4.95 to 5.08 s. 146 of 2,910 ticks (5 %) fall on the wrong side.
- Cast event against begincast: in the pilot (6 players in yWfX1Q6Z87YqmjMC, 304 ticks) the threshold on the cast
  event is 4.96 to 4.98 s with 11 ticks wrong; on the begincast time 82 of 515 are wrong. The clock starts when the
  spell completes.
- No proration: the share between the two rates stays at 3 to 8 % at every time and has no bump at 5 to 7 s, where a
  tick prorated over the boundary would sit.
- Channels: the casting rate holds to the channel's end; the first tick after the end is at the full rate when 5 s have
  passed since the cast, and the end adds no further 5 s. Mage 31 of yWfX1Q6Z87YqmjMC: 13 of 13 ticks inside a
  Blizzard 5.2 to 7.8 s after its cast are 19 to 20 (casting) and 12 after its end are 192 to 205 (full), one of them 33
  ms after the fade.
- Channels, full ticks inside: only two events at 6,964 ms of one Blizzard of gPvHaGtKcbrp2WMX player 10; that player's
  other 17 ticks inside are 9 at the casting rate and 8 other values.
- Hard casts: a cast in progress does not hold the casting rate; a tick during a Fireball, 5 s after the last costed
  cast, was full.
- Rate changes between ticks: a tick is paid at the rate of its own instant (weak, about 25 ticks at Innervate edges).
  A tick 184 ms after an Innervate starts is at the old rate; nine ticks 405 ms to 2.2 s after the start are at the
  full Innervate amount (0.59 to 1.77 of the premium); 7 ticks 176 to 525 ms after the fade and 6 at 1.97 to 2.2 s are
  at the old rate (-0.15 to 0.21 of the premium). Two ticks at 567 and 848 ms after the fade read 0.87 and 0.89 (still
  innervated), contrary to the rest, likely a late logged fade. Proration would give 0.2 at 405 ms and 0.9 just after a fade.
- Not tested: Evocation (its regeneration is its own periodic energize). Casts with a cost the log does not show would
  read as late casting-rate ticks (the 2 % at 6 s and more).
