# EV-0020: A damage over time keeps the spell power it was applied with

- Claim: Each tick of Shadow Word: Pain, Vampiric Touch, Corruption, Immolate, Siphon Life, Moonfire, Insect Swarm,
  Flame Shock, Devouring Plague and Mind Flay deals the amount set when the spell was applied; a spell power buff gained
  or lost after that changes no tick until the spell is applied again.
- Sources: the reports, fights and actors EV-0015 lists (111 casters with a buff edge inside an application, 23 reports)
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-08-07 to 2026-12-17
- Pull request: #581

`unmitigatedAmount` is a tick's amount before crit and the target's modifiers, so between two ticks of one application
it moves only with the caster's side. Mark the caster's short spell power buffs: every buff on the caster whose spell
store row adds damage done to all magic schools and lasts under 60 s (34 rows, for example Destruction, Blessing of the
Silver Crescent, Lesser Spell Blasting, Band of the Eternal Sage, Call of the Nexus, Unstable Currents, Dark Iron
Pipeweed). An application starts at the caster's `applydebuff` or `refreshdebuff` of the spell on that target (whole
event streams) or at the caster's cast of it (whole-report pulls). Leave out Curse of Agony and Curse of Doom, whose
ticks change by design, and any tick or application within 150 ms of a buff's start or end.

- Edge pair: two consecutive ticks of one application, with the caster's buffed spell power 50 or more apart at the two
  ticks. Under a tick that reads the stats at the tick, the second tick moves with the buff.
- Control: two consecutive applications on the same target whose buffed spell power at application differs by 50 or
  more. Under a snapshot, the next application's first tick moves with the buff.

| Spell (id)                | Edge pairs | Unchanged | Applications 50+ apart | Moved with the buff |
| ------------------------- | ---------: | --------: | ---------------------: | ------------------: |
| Shadow Word: Pain (25368) |       1137 |      1130 |                    377 |                 355 |
| Vampiric Touch (34917)    |        822 |       822 |                    567 |                 548 |
| Moonfire (26988)          |        547 |       547 |                    321 |                 311 |
| Corruption (27216)        |        362 |       362 |                    206 |                 194 |
| Immolate (27215)          |        360 |       360 |                    199 |                 186 |
| Insect Swarm (27013)      |        259 |       259 |                    162 |                 155 |
| Mind Flay (25387, 18807)  |        193 |       193 |                    768 |                 753 |
| Siphon Life (30911)       |        169 |       169 |                     54 |                  54 |
| Flame Shock (25457)       |         80 |        80 |                     39 |                  36 |
| Devouring Plague (25467)  |         73 |        73 |                      0 |                   0 |

- Every spell: 3995 of the table's 4002 edge pairs keep the same amount (4102 of 4109 over every periodic spell). The 7
  that move are Shadow Word: Pain pairs; 45 of its 18706 pairs with no buff edge move too.
- Control: 2592 of 2693 applications whose spell power differs move with the buff, so the buffs do reach the ticks, at
  the next application.
- Fireball's damage over time (27070) moves with no buff (1 of 68), as it carries no spell power.
