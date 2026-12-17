# EV-0007: Bloodrage costs 711 health at level 70

- Claim: Bloodrage costs a level 70 warrior 711 health whatever the warrior's Stamina, maximum health, faction or race:
  16 % of a base health of 4444, which counts the first 20 Stamina at 1 health each.
- Sources: 1229 Bloodrage casts by 42 warriors in the 24 reports listed under Reports
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-03-20 to 2026-05-13
- Pull request: #580

Bloodrage (2687) cast events log health as their power, so they carry the cost, the current health and the maximum
health as absolute numbers. Read the cost from every cast. For base health, take maximum health − 10 × Stamina + 180
from the fight's combatant record and each distinct maximum health on the warrior's Bloodrage casts.

- Cost: 711 on all 1229 casts, at maximum health from 8.4k to 22.8k on all but two casts, which log 40.3k and 43.5k
  (the second with a negative current health).
- Base health: 12 of 31 warriors give exactly 4444 on their first cast, and 14 on any cast. Both factions are among
  them.
- The other warriors: most sit at fixed buff offsets of +1080 (Commanding Shout), +1580 and +250. Two sit below 4444 on
  their first cast (−590 and −560), whose combatant record was likely taken under a buff that later dropped.
- Maximum health: the logs' 4444 + 20 + 10 × (Stamina − 20) equals 4264 + 10 × Stamina, the sim's base health and
  Stamina rule.
- Race: two warriors fit the Tauren pattern, maximum health = 1.05 × (4264 + 10 × Stamina), exactly: Stamina 1255 at
  17655 on all 3 casts (17654.7 predicted), and Stamina 934 at 14284 (14284.2 predicted). Both paid 711, so Endurance's
  5 % is not in the cost's base. Logs carry no race; the Tauren reading is inferred.

## Reports

42ypYKhb1tVPX7Mg, 6zXPbZh4txqgCLcp, 7BAfrKpzVgTNWXCn, CYQVt1HAD473Gkgr, DCq3PymxXNh4bkzj, DbtKgpNqzQCvjFwR,
GcTjFa2QKbdNmPJn, HcTD2Fg7NxKmZMY9, HnMqQmJryNLp1aDK, RWKBCzd8MZ963wFY, TCYBcGyRZPxN1hwW, Wgq1GnNCfpFbKzm7,
XftAZHk8WdBxTL37, XphxPT6j3DWVdfc7, Y62A47FxBCNG1cQM, YgP7vy2VKHaTQXzc, ZmvCGh1YxNkt6M8y, fNrnkWj2mKFVHzLg,
gVj7kQ8fhNdMvzCW, k1MN6hJjrRvXbtDQ, pBAQnTyc6Ffvmtjb, vdhg6wG3qxNR71JW, wC6yfztQ1nWBb3HY, xVLHmKkAfF6M8Z12
