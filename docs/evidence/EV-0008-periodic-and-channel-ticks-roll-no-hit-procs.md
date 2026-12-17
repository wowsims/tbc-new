# EV-0008: Periodic and channel ticks roll no on-hit procs

- Claim: Deadly Poison and Deep Wounds ticks proc no Mongoose, trinket or ring buffs, and Mind Flay, Hurricane and
  Blizzard ticks proc no Judgement of Wisdom, Arcane Concentration or item procs; Mind Flay's cast rolls on-hit procs,
  and Blizzard's cast rolls Arcane Concentration.
- Sources: C6hAv4gX2pzqjRJF (priest 13, druid 15, rogue 11, warriors 9 and 35) and Y4d9hWG1LVmTzayr (mages 18 and 36,
  warlock 17, rogues 4 and 39)
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-10-16 (C6hAv4gX2pzqjRJF) and 2026-12-17 (Y4d9hWG1LVmTzayr)
- Pull request: #580

This count was made once and not repeated.

## Channel ticks

For each proc event, a Judgement of Wisdom mana energize (27165) on the caster or a buff's application or refresh,
list the caster's damage, cast and channel aura events in the 40 ms before it. Judgement of Wisdom's energize lands 7
to 20 ms after its trigger. For Judgement of Wisdom, count only hits on targets that carry its debuff (27164).

| Trigger                                                                              | Judgement of Wisdom on its targets        | Other procs                                                                     |
| ------------------------------------------------------------------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------- |
| Mind Flay tick (priest 13)                                                           | 4 / 1018 = 0.4 %                          | Quagmirran's Eye (33370), Lesser Spell Blasting (32108): none from ticks        |
| Mind Flay cast                                                                       | 255 / 448 = 57 %                          | Lesser Spell Blasting: 36 of its 75 procs                                       |
| Mind Blast, Shadow Word: Death                                                       | 64 %, 58 %                                |                                                                                 |
| Other DoT ticks: Shadow Word: Pain, Vampiric Touch, Moonfire, Insect Swarm (control) | 0.2–1.0 %                                 |                                                                                 |
| Hurricane tick (druid 15, 2919 events)                                               | 0 / 194; 0 of 460 overall                 | Band of the Eternal Sage (35084): 0 of 72                                       |
| Hurricane cast (44)                                                                  | 0                                         |                                                                                 |
| Blizzard tick (mages 18 and 36, about 5500 events)                                   | 0 / 28 (too few); 0 of 1354 overall       | Arcane Concentration (12536): 0 of 586 procs; Band of the Eternal Sage 0 of 222 |
| Blizzard rank 7 cast (224)                                                           | 0                                         | Arcane Concentration 21 / 224 = 9.4 %; Band of the Eternal Sage 0               |
| Hellfire tick (warlock 17, 410 events, 19 casts)                                     | no ticks on its targets; 0 of 409 overall | Band of the Eternal Sage 0 of 6                                                 |

- Ticks: the 0.4 % of Mind Flay's ticks matches the chance overlap that other periodic ticks show.
- Mind Flay's cast: it rolls Judgement of Wisdom, Misery and Lesser Spell Blasting like any targeted spell; Starfire,
  Frostbolt and Arcane Blast hits give about 50 % Judgement of Wisdom.
- Blizzard's cast: it rolls Arcane Concentration at the talent's 10 % (7 more procs came from rank 1 casts), but not
  the procs that need a target.
- Hellfire: weak, few events.
- Not tested: Arcane Missiles, Rain of Fire, Drain Life, Volley.

## Periodic damage

Take isolated Deadly Poison VII ticks (27187): no other event from that rogue within 200 ms either side. Count the procs
within 60 ms after each, and compare with landed auto attacks. Sword Specialization and Windfury extra attacks log 0.5
to 1.2 s after their trigger, so count extra attacks in the 1.5 s after each isolated tick against the 1.5 s before it.

| Proc                         | After isolated Deadly Poison ticks (1346 ticks, 3 rogues) | After melee hits |
| ---------------------------- | --------------------------------------------------------: | ---------------: |
| Mongoose                     |                                                         0 |        1.8–2.9 % |
| Band of the Eternal Champion |                                                         0 |            1.2 % |
| Warp-Spring Coil             |                                                         0 |        0.2–0.7 % |
| Madness of the Betrayer      |                                                         0 |            4.1 % |
| Tsunami Talisman             |                                                         0 |            1.5 % |

- Deadly Poison, extra attacks: Sword Specialization 138 after against 121 before (+17 ± 16, where about +70 would show
  if ticks rolled its 5 %); Windfury 82 after against 100 before.
- Deep Wounds (12721), warriors 9 and 35, 1356 isolated ticks: Dragonspine Trophy 0 procs against about 32 expected
  from its 2.3 to 2.5 % after melee hits; Mongoose 0 against about 27.
- Instant Poison and Wound Poison: their damage lands in the same millisecond as the hit that procs them, so these
  logs cannot tell whether they proc anything.
