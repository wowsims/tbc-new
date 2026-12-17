# EV-0013: Current mana and health stay put when a buff raises the maximum

- Claim: A buff that raises maximum mana, or maximum health through Stamina, leaves the current amount where it is, and
  a lost maximum clamps current mana to the new maximum; Commanding Shout's flat health keeps a full player full.
- Sources: Y4d9hWG1LVmTzayr (Black Temple, 12 fights, among them 3, 35 and 37) and Jjzy1WnaRFX4d7KB:36 (Karazhan)
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-12-14 (Jjzy1WnaRFX4d7KB) and 2026-12-17 (Y4d9hWG1LVmTzayr)
- Pull request: #580

Take buffs applied in combat with a resource snapshot just before and just after: a cast's snapshot, taken before its
cost, a damage-taken event or a heal. Mana logs as an absolute amount, health only as a percentage. This count was made
once and not repeated.

- Arcane Intellect, self-cast by a mage: 5823 mana before the cast less its 700 cost leaves exactly 5123, while the
  maximum rose from 9836 to 10496. Scaling with the maximum would give about 5467.
- Greater Blessing of Kings on a hunter: 4027 of 6958 became 4035 of 7333, 8 of it regeneration.
- Kings removed from the same hunter: 6945 of 7333 became 6958 of 6958, clamped to the new maximum.
- Three casters' Kings gains (+353, +479 and +398 mana against maximum gains of 840 to 930 over 2 to 2.6 s) are muddied
  by regeneration.
- Greater Blessing of Kings (25898) on players at full health (fight 3): 100 % fell to 94 % at +34 ms, +116 ms, +317
  ms, +1.8 s and +3.1 s, with no damage in between, and rose again only with heals.
- Prayer of Fortitude (25392): 96 % fell to 90 % at +618 ms, about +790 maximum health on about 12k with the current
  amount unchanged.
- Commanding Shout (+1080) on melee players at full health (fights 35 and 37): they read 100 % on every snapshot for up
  to 11 s with no heals in between, about 8 cases; with the current amount unchanged they would read about 90 %. A
  hunter at 37 % read 37 % at +313 ms and +463 ms, where +1080 would give about 43 % and no change about 33 %.
- Tremendous Fortitude (+1750): mixed, with damage taken in the same instant.
- At each player's first cast of a fight, 242 of 284 were at full health, and 146 of the mana users at exactly full
  mana; most of the other 83 had cast before the pull.
