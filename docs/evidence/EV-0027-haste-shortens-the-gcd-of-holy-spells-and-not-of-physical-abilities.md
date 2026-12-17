# EV-0027: Haste shortens the global cooldown of a holy spell and not of a physical ability

- Claim: Under Bloodlust or Heroism, the global cooldown after a paladin's instant holy spell (Consecration, Holy
  Shield, a seal) shortens to about 1.09 s, while after a physical ability (a paladin's Crusader Strike, a warrior's
  Shield Slam, Bloodthirst and the rest) it stays about 1.47 s.
- Sources: whole-report casts and buffs of every player in the 20 reports EV-0015 lists, all fights
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: #579

Take each paladin's and warrior's cast events in order. Pair two consecutive casts of abilities on the global
cooldown: for paladins Consecration, Holy Shield and the seals (holy) and Crusader Strike (physical); for warriors
Shield Slam, Revenge, Devastate, Thunder Clap, Sunder Armor, Bloodthirst, Whirlwind, Mortal Strike, Execute, Hamstring
and the shouts. A cast of an ability off the global cooldown (Judgement, Heroic Strike, Cleave, Shield Block and the
like) between them does not break the pair; a begincast or any other cast does. Keep gaps up to 3 s, and group them by
the school of the first cast, whose global cooldown the gap measures. A pair is in lust when Bloodlust or Heroism was
on the caster from 200 ms before the first cast to the second.

| First cast               | In lust | Players |  Gaps | 1st percentile | 5th percentile |  Median | Under 1.4 s |
| ------------------------ | ------- | ------: | ----: | -------------: | -------------: | ------: | ----------: |
| Paladin, holy            | no      |      45 | 12156 |        1.428 s |        1.490 s | 1.608 s |          55 |
| Paladin, holy            | yes     |      41 |  1850 |        1.090 s |        1.102 s | 1.353 s |         991 |
| Paladin, Crusader Strike | no      |      14 |  1580 |        1.480 s |        1.496 s | 1.892 s |           3 |
| Paladin, Crusader Strike | yes     |      13 |   322 |        1.472 s |        1.496 s | 1.791 s |           0 |
| Warrior, physical        | no      |      62 | 22726 |        1.480 s |        1.494 s | 1.571 s |          12 |
| Warrior, physical        | yes     |      61 |  2753 |        1.476 s |        1.492 s | 1.570 s |           3 |

- Holy: the 1st percentile drops from 1.43 s to 1.09 s in lust, below Bloodlust's 1.5 s / 1.3 = 1.15 s; this count does
  not read the paladins' other haste.
- Crusader Strike: the same paladins wait 1.47 s after it in lust, the shortest of 322 gaps 1.456 s.
- Warrior: 1.48 s in and out of lust; 3 of 2753 gaps in lust fall under 1.4 s.
