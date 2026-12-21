# EV-0042: Chance on hit weapon procs roll on a landed Sunder Armor, which deals no damage

- Claim: The "Chance on hit" proc of a weapon item needs no damage from the hit, so Dragonstrike's haste (21165) rolls
  twice on a landed Devastate, once for its damage and once for the Sunder Armor it applies, and also procs from a
  Sunder Armor cast on its own.
- Sources: whole-report casts, buffs and damage with CombatantInfo of the warriors with a Dragonstrike (28439) in the
  main hand only, in 4hJLtPCZyYArM1kz, CKDgdzpNZQwx2AY7, DcY2PFrqt8vwbZW1, HBvA7kKVNqp62FGc, JQv9tHcYCTN741nR,
  TNGJg7pHYntvwxqr, XkCNyp2zrMKTdnfG, fbJzk8tXnP2g1LCp, fqwDQ6PBCXhTLjty and tGq7pCLfYmjnVgN4, all fights
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-20
- Pull request: #617

Take each warrior's landed, non-tick damage events (hit types 1, 2, 4, 5, 6, with an amount above 0) and Sunder Armor
(25225) casts. Keep one only when the warrior has no other swing, melee ability, Sunder Armor or Rend within 70 ms.
Count a proc when 21165 is applied or refreshed on the warrior from 35 ms before to 10 ms after it. Read the weapon
from the CombatantInfo in force. Count a run logged in two reports once.

The baseline is the same warrior's own lone main-hand specials that roll once: Heroic Strike, Revenge, Bloodthirst,
Mortal Strike, Slam, main-hand Whirlwind, Hamstring, Overpower, Cleave, Victory Rush and Pummel. Add the white swings
where the off hand holds a shield. Use a warrior and weapon setup with at least 100 of them. The expected count is the
setup's hits times its own baseline chance, summed. Intervals are Poisson on the procs and leave out the noise of the
baseline (113 procs on 3,191 hits for Devastate).

Warriors change weapons between trash and bosses, and CombatantInfo comes only at boss pulls. So read it a second way:
keep only the hits with another 21165 event 1 to 60 s away.

| Dragonstrike (21165) | Setups | Lone hits or casts | Procs | Expected at one roll | Ratio to one roll |
| -------------------- | -----: | -----------------: | ----: | -------------------: | ----------------- |
| Devastate            |      6 |              2,677 |   194 |                 91.1 | 2.13 [1.84, 2.45] |
| Sunder Armor cast    |      7 |                638 |    21 |                 28.6 | 0.74 [0.46, 1.12] |
| Shield Slam          |      6 |                393 |     0 |                 13.9 | 0 [0, 0.27]       |

- Devastate: two rolls. The six setups are five warriors, one of them counted both with a shield and with a second
  weapon. The two shield setups alone read 107 of 1,330 against 59 of 1,653 on the baseline.
- Sunder Armor cast: it deals no damage and still procs. The casts include the dodged, parried and missed ones, which
  the cast event does not show, so the ratio may read below one roll.
- Shield Slam: no proc, as for the weapon enchants (EV-0004). It also shows that no procs fall in the window by
  chance.
- Second reading: Devastate 187 of 2,337, 2.17 times one roll; Sunder Armor cast 19 of 579, 0.68; Shield Slam 0 of 328.
- Other weapons: not counted here. Thunderfury, another item with a "Chance on hit" proc, is in EV-0004's Devastate
  count.
