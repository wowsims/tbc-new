# EV-0010: Troll Beast Slaying raises crit damage against beasts

- Claim: A troll's crits against a beast deal (base crit multiplier × 1.05 − 1) × talent multiplier + 1 times their
  damage, so Beast Slaying scales the base crit multiplier by 1.05 before talents, as the 3 % meta gems do.
- Sources: the Halazzi fights MVczL1QrxFp3dYJN:29, dLnr7vKaFZJ4b3fx:24, ZctPwKJWhfHrqGmA:4 and 10, KJQFnRj3w6kWm71T:4,
  VzBMF4LGaZHQcwtN:26, CRnXakTW1ywLH6vN:20, mxgctQY6HpTqVK2G:28, 9gaQGhDnLmrXdRT8:19 and 3rgbGNYZ4ARtkMaW:21, with
  Spirit of the Lynx as the beast and Halazzi as the humanoid; the Attumen fights of 9 Karazhan reports, whose codes the
  count's write-up does not list
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-12-14 to 2026-12-17 (the Halazzi fights); not listed for the Attumen fights
- Pull request: #580

Find trolls by their Berserking casts (20554, 26296, 26297). A damage event's `unmitigatedAmount` is its amount before
crit and the target's modifiers, so on a target with no damage-taken modifiers amount over `unmitigatedAmount` is the
crit multiplier itself. Every hit on Spirit of the Lynx reads 1.000. Compare each troll's crits on the lynx with the
same troll's crit over hit on Halazzi, and with non-trolls on the same targets. This count was made once and not
repeated.

| Troll                                  | Ability                | Crit on the lynx     | Crit over hit on Halazzi | Formula                                 |
| -------------------------------------- | ---------------------- | -------------------- | ------------------------ | --------------------------------------- |
| Elemental shaman                       | Lightning Bolt         | 2.151 (3 crits)      | 2.101 / 1.050 = 2.001    | (1.5 × 1.05 − 1) × 2 + 1 = 2.150        |
| Shaman with a 3 % crit damage meta gem | Chain Lightning        | 2.245 (3 crits)      | 2.195 / 1.050 = 2.090    | (1.5 × 1.03 × 1.05 − 1) × 2 + 1 = 2.244 |
| Shaman                                 | Chain Lightning        | 2.245 (3 crits)      | 2.090                    | as above                                |
| Hunter with Mortal Shots               | Steady Shot, Auto Shot | 1.749 / 0.720 = 2.43 | 2.30                     | (2.0 × 1.05 − 1) × 1.3 + 1 = 2.43       |

- Trolls on the lynx: 12 crits from 4 trolls in 3 classes; every value matches the formula to 0.001.
- Non-trolls on the lynx: about 1.00 (pooled 0.9999); an Arcane Blast crit reads the same on both targets.
- Beast Slaying's +5 % damage: it is applied on the attacker's side, inside `unmitigatedAmount`, so these logs cannot
  show it.
- Midnight: no troll shows the bonus. Lightning Bolt crits read 2.091 on both Midnight (10 crits) and Attumen (8),
  and three other trolls match too. Midnight is likely not a beast on this client; its creature type is not in the logs.
