# EV-0016: Mind Flay is fully resisted more often than its caster's other shadow spells on bosses

- Claim: On raid bosses, Mind Flay casts are fully resisted 2.5 points more often than the same priests' Mind Blast and
  Shadow Word: Death; Earth Shock shows no such excess, and Frostbolt, Shadowburn and Death Coil are not settled.
- Sources: whole-report casts and damage of every player in the 20 reports EV-0015 lists, all fights, boss targets
  only
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-29 to 2026-12-17
- Pull request: #579

Take each caster's direct spells on each boss (an actor the report types Boss). For a spell that logs a direct event
on every cast, the casts are its direct events with hit types 0, 1, 2, 14, 16 and 17, and the full resists are hit
types 0 and 14. Mind Flay logs only ticks when it lands, so count its casts from the cast events and its full resists
from its non-tick events of hit type 14. Leave out immune events.

Control: the same caster's other direct spells on the same boss (Mind Blast, Shadow Word: Death, Shadow Bolt,
Lightning Bolt, Chain Lightning, Starfire, Wrath, Fireball, Scorch, Fire Blast, Arcane Blast, Ice Lance, Exorcism,
Hammer of Wrath, Incinerate, Searing Pain, Soul Fire), in the same school where the caster has at least 20 such casts,
else in any school. The expected count is each caster-boss pair's casts times its control's full-resist share.

The mean resisted share of landed non-binary spell damage on the same bosses is 4.4 % to 6.1 % by school and class
(shadow priests 5.6 %, warlocks 4.4 %, frost mages 6.1 %, shamans 5.4 % nature).

| Spell (caster-boss pairs) | Control                         | Casts | Full resists | Share | Control share | Expected |
| ------------------------- | ------------------------------- | ----: | -----------: | ----: | ------------: | -------: |
| Mind Flay (71)            | Mind Blast, Shadow Word: Death  |  3232 |          106 | 3.3 % |         0.8 % |     25.4 |
| Earth Shock (50)          | Lightning Bolt, Chain Lightning |   198 |            3 | 1.5 % |         1.8 % |      4.3 |
| Shadowburn (104)          | Shadow Bolt                     |   144 |            3 | 2.1 % |         2.1 % |      3.0 |
| Death Coil (62)           | Shadow Bolt                     |    95 |            4 | 4.2 % |         2.0 % |      2.1 |
| Frostbolt (41 mages)      | mostly Arcane Blast, any school |  4174 |          209 | 5.0 % |         1.5 % |     61.9 |
| Lightning Bolt (105)      | Chain Lightning, other ids      |  9285 |          109 | 1.2 % |         1.9 % |    189.3 |

- Mind Flay: 106 full resists against 25.4 expected, an excess of 2.5 points (± 0.3), about half the shadow priests'
  mean resisted share.
- Earth Shock: 3 against 4.3; an excess of 2.5 points would have given about 9, P(3 or fewer) ≈ 0.02.
- Shadowburn: 3 against 3.0; an excess of 2.5 points would have given about 6.6, P ≈ 0.1. Not settled.
- Death Coil: 4 against 2.1; too few to read.
- Frostbolt: 209 against 61.9, but 14229 of its 14826 control casts are Arcane Blast, which arcane talents can make
  harder to resist, so the control is no frost one. Not settled.
- Lightning Bolt (not binary): reads below its control, so the method shows no excess on a non-binary spell.
