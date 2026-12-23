# EV-0044: What a druid's white hit is made of in Cat Form and Dire Bear Form

- Claim: In Cat Form and Dire Bear Form a white hit rolls 54.8 damage per second of swing time, 20% either way, whatever
  weapon the druid holds, plus attack power / 14 per second of swing time, and an Adamantite Weightstone adds its full
  12 damage to every swing.
- Sources: white hits, Shred and Mangle of the feral druids, with their casts, CombatantInfo and the Hunter's Mark and
  Expose Weakness debuffs, in 2m47yQkHhZnzMjT8, 3cWq9bkxHaZwnPVC, 6JM4phDWwRaTBHZd, 7KXzfbFL1vnmqcyT, 8WQhBYGqwdtPbrzC,
  8pABKtPH4fhydgaZ, 9zkKRXDWPA7r4J6a, BaYVmpjKAx1Q7wdq, C6hAv4gX2pzqjRJF, CTfz9Ap4MQcNnJYm, HBvA7kKVNqp62FGc,
  J9tw41MHvbqA8a3x, JQv9tHcYCTN741nR, Lt2agJVTpNjnG4wB, Lv4NW2kaTzmdBbQr, Mj2a6yc4JH9T1gmP, NZfq8724ckFKXbzw,
  PFbpZ8N3L4dKkDYf, QnwmkM83CGagFp1q, RbmD8wHP7p9ZTVBt, TDyFXV79fcCJj6NM, TNGJg7pHYntvwxqr, Thbgp3vPrmFCq6BZ,
  VpBJfyw8RGPtvmQr, VywcXGt8gZzkW3dJ, W7gDF6jcA28VhYmz, WardPVkm6gA4JnNj, XkCNyp2zrMKTdnfG, Y4d9hWG1LVmTzayr,
  ZD4FNtj3Y1VMAdQX, b3nd6twqZMcgP4Dr, gPvHaGtKcbrp2WMX, gy92Qw8XtfDzhcJp, hNp4zWcZkYa1mrA3, mhH8FajV1w7D9AbX,
  my7nYcVvxRLZAFNW, nZ1qfXvbK8z3cpTd, pb8DYht9KnmTdFkM, rKL89QXTyHk4ZgRn, rLfbQGJjAtcFdwTX, tGq7pCLfYmjnVgN4,
  v3htKCJDMFPTxa4Z, vB7rTbDXq4jCGQ8R, vHabdfCkTznX3A42, xY8DQrLjcqPNXpT3, yJQ3CYrdvMHbFZKz, ycMQLfnVFdT1348j and
  yjrk6pRHTYFNcKDA
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-06-20 to 2026-12-19
- Pull request: #633

Read each white hit's `unmitigatedAmount`, which is before crit, glance and armor and holds the druid's own damage
multipliers. Divide it by those multipliers: 1.10 for Naturalist, 1.03 for Ferocious Inspiration and 1.02 for Improved
Sanctity Aura. Subtract attack power / 14 for each second of swing time (1.0 s in Cat Form, 2.5 s in Dire Bear Form).
What is left is the paw's own roll with the stone in it. Take the weapon, the stone (enchant 2955) and the buffs from
the CombatantInfo of the same pull. Damage events carry no attack power of the druid, so take it from the casts around
the hit. Keep a hit only when all of these hold:

- The cast before it and the cast after it are in the same form, at most 6 s apart, and show the same attack power.
- The target has no Hunter's Mark and no Expose Weakness, which raise the hit and not the logged attack power.
- The druid has no Elixir of Demonslaying and no Tiger's Fury, and the hit was not blocked.

## The roll

Hits with neither Ferocious Inspiration nor Improved Sanctity Aura. The roll is the range that best fits an even spread
with 3% stray hits, and "in it" counts the hits inside. A druid counts once for each report. The weapon column is what
the roll would be if the paw took the weapon's own damage for its swing time, with the stone's 12 divided by the
weapon's speed.

| Form | Stone | Weapon speed | Hits | In it | Druids | Roll           | Fixed paw      | The weapon's damage |
| ---- | ----- | ------------ | ---: | ----: | -----: | -------------- | -------------- | ------------------- |
| Cat  | no    | any          |   37 |    37 |      4 | 44.4 to 65.5   | 43.8 to 65.8   | 45 to 99            |
| Cat  | yes   | 3.0 s        |  432 |   408 |     19 | 55.3 to 77.3   | 55.8 to 77.8   | 48 to 102           |
| Cat  | yes   | 2.0 s        |  144 |   144 |     10 | 55.6 to 80.6   | 55.8 to 77.8   | 51 to 105           |
| Bear | no    | any          |  350 |   346 |     26 | 109.4 to 164.3 | 109.6 to 164.4 | 111 to 248          |
| Bear | yes   | 3.0 s        |  190 |   187 |     20 | 120.9 to 175.4 | 121.6 to 176.4 | 121 to 254          |
| Bear | yes   | 2.0 s        |   97 |    96 |     14 | 121.5 to 175.7 | 121.6 to 176.4 | 127 to 263          |

- Strays: the high ones come in groups that share a fight and a factor, so they read as a damage bonus the method does
  not divide out. Druid 14 in VpBJfyw8RGPtvmQr has 9 hits at about 2.0 times the expected hit in fight 68 and 5 at about
  1.25 times in fight 70. Druids 4 and 114 in HBvA7kKVNqp62FGc have 5 at 1.06 to 1.10 times in fight 60. The top edge of
  80.6 on 2.0 s weapons has the same cause: 6 hits at 1.04 times of druid 10 in CTfz9Ap4MQcNnJYm.
- Weapon: the weapons above have 66 to 72 DPS. One druid fought a pull in Cat Form with a two-hander of 126.9 DPS
  (hNp4zWcZkYa1mrA3 pull 100). Its 64 hits with Hunter's Mark and Expose Weakness on the target rolled 47.6 to 89.5 with
  the attack power those two give still in the roll. That rules out the weapon's own damage, which starts at 101.4, and
  does not measure the paw.
- The 54.8: the hits put the paw between 54.3 and 55.4 DPS, depending on how the log rounds. The items name the number:
  on 44 of the 49 weapons with feral attack power it is 14 times the DPS above 54.8 that the weapon would have without
  the damage feral weapons give up for it (the item's quality modifier), within 6 attack power.
- The 20%: 54.8 and 20% either way fits the hits better than the 43.5 to 66.5 often quoted for level 70, in both forms.
- Attack power: a free fit gives a divisor of 14.00 and a multiplier of 1.100 in both forms, and 1.00 for the one druid
  without Naturalist. A regression inside each fight gives a multiplier of 1.089 ± 0.016 in Cat Form and 1.059 ± 0.022
  in Dire Bear Form, where 1.10 is 1.9 standard errors away.

## The stone

The size of the stone, fitted with the paw at 54.8 DPS, on hits without the two group buffs. The range is a bootstrap
over the druids.

| Form | Weapon speed | Hits | Druids | Stone               | If divided by the weapon's speed |
| ---- | ------------ | ---: | -----: | ------------------- | -------------------------------: |
| Cat  | 2.0 s        |  182 |     10 | 12.0 (12.0 to 15.0) |                                6 |
| Cat  | 3.0 s        |  526 |     19 | 12.0 (12.0 to 12.0) |                                4 |
| Bear | 2.0 s        |  123 |     14 | 12.0 (11.5 to 12.5) |                               15 |
| Bear | 3.0 s        |  254 |     21 | 11.5 (11.5 to 13.5) |                               10 |

- Cat Form, the same druid with and without the stone: 12.2 ± 1.1 on a 2.0 s weapon and 12.3 ± 0.6 on a 3.0 s weapon,
  one druid each. These count hits with the two group buffs as well, divided out.
- Dire Bear Form: the pair 15 and 10 is ruled out. On 3.0 s weapons alone 12 is very likely, not proven.
- Shred and Mangle (Cat): the full 12 is inside the weapon damage they multiply.
- Adamantite Sharpening Stone: its enchant (2713) applies the same spell, 45793, as the Weightstone's (2955).

## Enchants for weapon damage

Not measured: none of 269 druids checked wears one, such as Major Striking or Greater Impact. That is 165 in reports
already at hand and 104 in 95 more Karazhan and Gruul's Lair reports, each druid counted once for each report. The sim
gives the paw nothing for them, on these grounds:

- The client's enchant table (`SpellItemEnchantment`) has two kinds of enchant for flat damage. The stones and Enchant
  Ring - Striking apply an equip spell (effect 3), which is a buff on the druid. The weapon enchants raise the damage of
  the weapon itself (effect 2). The paw takes nothing else from the weapon's damage, so it should not take this.
- The notes of patch 2.4.0 name the stones alone: "Weightstones and Sharpening Stones: The bonus damage from these
  temporary enchantments now works while shapeshifted."
  [Patch 2.4.0](https://warcraft.wiki.gg/wiki/Patch_2.4.0)
- WoWWiki's druid page of early Wrath of the Lich King: "Weapon DPS and weapon +damage enchants have no effect", while
  Enchant Ring - Striking, the Crystalforged Trinket and the stones do work. The text is known from a quote in
  [Sunwell issue 2438](https://github.com/SunwellWoW/Sunwell-TBC-Bugtracker/issues/2438), where the players of a private
  server argue it both ways.

## Not measured

- Weapons far below 55 DPS: no usable hits.
