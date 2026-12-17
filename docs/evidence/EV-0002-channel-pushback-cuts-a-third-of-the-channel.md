# EV-0002: How far each hit cuts a channel short

- Claim: Each hit that pushes a channel back cuts a third of the channel's full (hasted) duration off its end, and ends
  it at once when the new end has already passed.
- Sources: Mind Flay (25387) of priest 13 in C6hAv4gX2pzqjRJF and priest 23 in xY8DQrLjcqPNXpT3; Hurricane (27012) of
  druid 15 in C6hAv4gX2pzqjRJF and druid 35 in xY8DQrLjcqPNXpT3; Blizzard of mages 18 and 36 and Hellfire and Drain
  Soul of the warlocks in Y4d9hWG1LVmTzayr fights 31 to 141
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-07 (xY8DQrLjcqPNXpT3), 2026-10-16 (C6hAv4gX2pzqjRJF) and 2026-12-17 (Y4d9hWG1LVmTzayr)
- Pull request: #580

Channels log no `begincast`. Take each channel's length from its aura's application to its removal, with the direct
hits the caster took before its end. Leave out channels that end at the caster's next cast (clipped). Take the full
duration from the channel's own ticks (Mind Flay three times its first tick offset, Hurricane ten times its tick
period), or as the longest hit-free channel of the same caster and spell within 120 s that runs at least 0.8 of the
spell's base duration (Blizzard). Predict the end by taking each landed hit before the current end in turn: the new end
is the later of the hit and the current end less a third of the full duration.

A cut of a third, a cut of one tick and a cut of 25 % predict different ends when the channel has more than three
ticks. Mind Flay has 3 ticks, Blizzard 8 and Hurricane 10.

## Mind Flay

- One hit, unclipped, 35 channels: the median loss is 0.340 of the full duration for priest 13 and 0.330 for priest 23. 24 of 35 fall between 0.30 and 0.37, 2 between 0.22 and 0.28, and 2 lose about nothing (resisted).
- Two hits, 27 channels: 22 end at or within about 15 ms of the later of the second hit and the full duration less two
  thirds. A 25 % cut would end them at about half the full duration, for example at 1435 ms against 977 ms observed.
  The rest read as one or both hits resisted.
- Mind Flay does not tell a third from one tick.

## Hurricane

- All 5 hit channels fit a third within about 45 ms. Druid 15's tick period reads 950 ms, so its full duration is
  9500 ms; druid 35's channels run 10003 ms.
- Druid 15's two-hit channels: a third predicts an end at 3167 ms against 3211 and 3212 ms observed. One tick per hit predicts
  7600 ms and 25 % predicts 4750 ms.

## Blizzard

A third of the full duration is 2.67 s, one tick 1.0 s and 25 % 2.0 s.

| Hits (ms after the start) | Full (ms) | Ended (ms) | A third predicts (ms) |
| ------------------------- | --------: | ---------: | --------------------: |
| 500                       |      8026 |       5341 |                  5351 |
| 567                       |      8003 |       5326 |                  5335 |
| 1740                      |      7996 |       5378 |                  5331 |
| 1936                      |      7996 |       5323 |                  5331 |
| 3694                      |      8001 |       5353 |                  5334 |
| 4089                      |      7823 |       5275 |                  5215 |
| 4552                      |      7796 |       5205 |                  5197 |
| 4708                      |      7796 |       5175 |                  5197 |
| 522, 3531                 |           |       3531 |     3531 (at the hit) |

25 % predicts 3892 ms for the last row.

- Two more channels, hit at 4318 and 5035 ms, end at 5187 and 5184 ms: a third of a hasted 7.78 s full duration.
- All 19 hit Blizzard channels:
    - 11 fit a third and rule out the other models.
    - 1 fits a third but does not tell the models apart (the hit lands at the channel's end).
    - 2 are rank 1 casts whose full duration is uncertain; they fit a third if it is about 7.77 s.
    - 4 end earlier than a third predicts, 0 to 400 ms after a hit, which reads as a clip, a move or a target death.
    - 1, with hits at 803, 1440, 1786 and 2783 ms, ends at 2783 ms, past the 1786 ms every hit pushing predicts. It fits a
      third if one of the first three hits was resisted (Concentration Aura).
- None of the 19 fits one tick (about 7.0 s) or 25 % (about 6.0 s).

## Not measured

- Hellfire and Drain Soul: inconclusive. Fel Concentration, Intensity, manual cancels and target deaths scatter the
  ends. The 5 hit Hellfire channels lost 1.1, 2.7, 3.3, 3.7 and 6.3 s.
- Evocation and Tranquility: no hits in 49 and 17 channels.
- Drain Life and Arcane Missiles: not counted.
