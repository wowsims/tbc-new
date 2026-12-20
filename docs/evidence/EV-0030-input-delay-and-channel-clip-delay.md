# EV-0030: Players' input delay after the GCD and clip delay after a channel

- Claim: Players who do not queue their next cast start it a median 335 ms after the GCD or the hardcast ends (232 ms for
  the fastest quarter of each spec), and start the next cast a median 154 ms after a Mind Flay's last tick, so a draw
  between 150 and 350 ms for the input delay and between 100 and 250 ms for the clip delay sits at the top players'
  pace.
- Sources: Warcraft Logs (forever.warcraftlogs.com, zone 3000), 1,764 end-game dungeon runs in 1,548 reports from
  2026-12-01 22:00 to 2026-12-03 04:50 UTC, 5,512 player runs; players with Warchief's Blessing or Might of Stormwind
  left out.
- Game build: 1.60.1.71139 by report date, after the 2026-12-01 21:40 UTC hotfix (push 114504); the relog of each
  player is not recorded
- Date: 2026-12-01 to 2026-12-03
- Pull request: wowsims/forever#1364 (measured there as Forever's evidence file 0255); carried to TBC in #579

These logs are WoW Classic Forever end-game dungeons, not TBC. The delays are a person's pace at the keyboard after
the GCD and after a channel, not a rule of either game, so TBC takes the same ranges. No TBC count has been made yet.

The input delay of two consecutive actions A and B on the GCD is B's start minus a time. That time is the later of A's
start plus the GCD and A's hardcast end. The GCD is the nominal 1.5 s or 1 s scaled by the haste the player's own
instant start-to-starts show in the run. Leave out a gap when any of these holds:

- The player lacked the resource for B.
- Between the two, the player moved over 1 yd or changed target, a cast was cancelled, someone died or the fight
  changed.
- The gap ran over 1 s.

Take at most 400 gaps per spec from each player. Of 795,566 gaps, 69% are under 50 ms: queued casts. Leave those out
of the numbers below, since the sim starts queued casts at the GCD's end with no delay. The rest still holds some
deliberate waits, so a reaction runs a little faster than these gaps. Rank a player's quarter by the player's own median
gap among the spec's players with 30 gaps or more. This ranking picks the players these numbers favour. So the fastest
quarter reads as a floor.

All 3,260 players with 30 gaps or more, non-queued gaps pooled:

| Players     | Gaps    | p10 | p25 | Median | Mean | p75 | p90 |
| ----------- | ------- | --- | --- | ------ | ---- | --- | --- |
| All         | 212,771 | 86  | 161 | 335    | 394  | 584 | 815 |
| Fastest 50% | 112,119 | 78  | 134 | 273    | 351  | 516 | 772 |
| Fastest 25% | 56,592  | 71  | 116 | 232    | 321  | 474 | 745 |
| Fastest 10% | 23,562  | 67  | 98  | 189    | 290  | 418 | 710 |

Median non-queued gap by spec, in ms (specs with 10 players or more):

| Spec                 | Players | All | Fastest 25% |
| -------------------- | ------- | --- | ----------- |
| Druid Balance        | 65      | 220 | 123         |
| Druid Feral (Bear)   | 134     | 263 | 164         |
| Druid Feral (Cat)    | 73      | 316 | 212         |
| Druid Restoration    | 136     | 359 | 250         |
| Hunter Beast Mastery | 100     | 410 | 319         |
| Hunter Marksmanship  | 135     | 386 | 269         |
| Hunter Survival      | 34      | 297 | 193         |
| Mage Arcane          | 162     | 301 | 184         |
| Mage Fire            | 16      | 255 | 156         |
| Mage Frost           | 116     | 235 | 140         |
| Paladin Holy         | 93      | 322 | 193         |
| Paladin Protection   | 321     | 442 | 355         |
| Paladin Retribution  | 234     | 413 | 329         |
| Priest Discipline    | 29      | 394 | 281         |
| Priest Holy          | 178     | 360 | 259         |
| Priest Shadow        | 83      | 210 | 119         |
| Rogue Assassination  | 46      | 238 | 150         |
| Rogue Combat         | 183     | 253 | 166         |
| Rogue Subtlety       | 11      | 273 | 217         |
| Shaman Elemental     | 37      | 285 | 200         |
| Shaman Enhancement   | 268     | 369 | 278         |
| Shaman Restoration   | 135     | 378 | 262         |
| Warlock Affliction   | 67      | 254 | 158         |
| Warlock Demonology   | 70      | 233 | 153         |
| Warlock Destruction  | 20      | 253 | 185         |
| Warrior Arms         | 22      | 359 | 262         |
| Warrior Fury         | 143     | 354 | 277         |
| Warrior Protection   | 323     | 362 | 259         |

The top tenth of players by DPS react about as fast as all players, with two exceptions:

- Shadow Priests (median 131 ms).
- Demonology warlocks (114 ms).

A channel's clip delay is the next cast's start minus the later of the channel's last tick and its start plus the GCD.
The ticks are the channel's damage or heal events. The aura's removal is not used as the end, since the next cast often
removes a Volley or Blizzard aura early. Channels that ran every tick, gaps from 0 to 1,000 ms, in ms:

| Channel   | Channels | p10 | p25 | Median | Mean | p75 | p90 |
| --------- | -------- | --- | --- | ------ | ---- | --- | --- |
| Mind Flay | 13,074   | 22  | 66  | 154    | 234  | 337 | 584 |
| Volley    | 2,800    | 68  | 178 | 364    | 410  | 618 | 828 |
| Blizzard  | 2,875    | 48  | 195 | 428    | 447  | 685 | 874 |
| Hurricane | 1,158    | 0   | 132 | 347    | 383  | 602 | 819 |

Volley, Blizzard and Hurricane read as an upper bound, since their last tick can come before the channel's end. Arcane
Missiles logs no channel start, so it gives no number. 14% of Mind Flays lose their last tick to a next cast about
60 ms before it. A channel cut before its last tick is cut anywhere in the tick. The median cut falls 430 to 550 ms
after the tick for 1 s ticks. The sim cuts a channel through the rotation's condition, which this delay does not cover.
