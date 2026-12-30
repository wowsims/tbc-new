# EV-0048: Deathfrost is a weapon proc and a spell proc of its own, and the ticks of a triggered dot roll equip procs

- Claim: Enchant Weapon - Deathfrost (3273) procs 2 times a minute from hits of its weapon, with no cooldown, and apart from
  that at 50% once every 25 s from landed spell hits and dot ticks (46662), a triggered dot's ticks too, while its slow
  (46629) makes swings take 1.15 times as long and adds nothing to Thunder Clap.
- Sources: Warcraft Logs of the 2021/22 TBC Classic realms (classic.warcraftlogs.com, zone 1013), as no TBC Anniversary
  character has the enchant before Sunwell Plateau opens. Whole-report damage, casts and auras of each wearer, with
  CombatantInfo, in 4JgvZfyPBLb9qktp, 6hFYH7mMRdxfkT8X, 94zcXWgCh7ZnQRyq, BTt3aCwHMfJqPb1r, Ct3ncRQJgd9B4Zxk,
  DgV6b7j1MNKcZQqm, HY3qXgGcy1tmx84A, HdAXahvRfmF4kGTK, K7dnwPmQAGztN4xH, L147kBRwGPHDnmVr, LhnwVd2J91gjTkHP,
  Q1nBrJmHfhLtTkag, QRp8qDBwhXkjv4L6, QWKZF8m6q97TL24k, XVKZhzJqa9Ckmjy2, ZYqv2MFCm1p8DNJK, bvK7N9LByaQJh6AX,
  dNTmnFxGWp7gXDfA, fcYAbJgvTdRyC4KD, mgVDqLNf46cyjvdJ, nNfVvQRgw9XcZPzB, pwrRx3gbZHnqzK6t, tpX4jL8JrvQcnhBk,
  xpdH7WAYtTZgBckq and zPxvFBq8KwJhNMgt, the boss fights (171, 25 wearers). Ignite: the mages of PVjhQy4zDY3bx8N7,
  XPVtAdH28mKMJQwf, GdP9yK2R16cLNm8C and AjHKvP9hBDZYGw6y, all fights.
- Game build: not recorded (the 2.5.4 client of summer 2022)
- Date: 2022-06-01 to 2022-08-10
- Pull request: #675

Count only boss fights whose CombatantInfo shows the enchant. Leave out a fight when 30% of its runs of six damage
events stand in one fight of another report. Take the wearer's landed hits on enemies and join those on one target within
60 ms into one try. A proc (46579) belongs to the last try on its target in the 60 ms before it. Take the attack type of
each ability from the client data.

Weapon half: use the tries with exactly one weapon hit and no spell. With the enchant on the main hand, white swings
count only when the off hand holds no weapon, as the log does not name the hand. With it on the off hand, count
Whirlwind's off hand. Intervals are exact binomial.

| Weapon speed | Wearers | Hits | Procs | Chance               | Procs a minute    |
| -----------: | ------: | ---: | ----: | -------------------- | ----------------- |
|          1.4 |       1 |  845 |    42 | 5.0% [3.6%, 6.7%]    | 2.13 [1.55, 2.85] |
|          1.5 |       2 |  558 |    25 | 4.5% [2.9%, 6.5%]    | 1.79 [1.17, 2.62] |
|          1.6 |       5 | 1302 |    75 | 5.8% [4.6%, 7.2%]    | 2.16 [1.71, 2.69] |
|          1.8 |       3 | 1843 |   111 | 6.0% [5.0%, 7.2%]    | 2.01 [1.66, 2.40] |
|          2.5 |       2 |  309 |    28 | 9.1% [6.1%, 12.8%]   | 2.17 [1.47, 3.08] |
|          2.6 |       1 |   14 |     2 | 14.3% [1.8%, 42.8%]  | 3.30 [0.41, 9.88] |
|          3.4 |       2 |  748 |    76 | 10.2% [8.1%, 12.6%]  | 1.79 [1.43, 2.22] |
|          3.5 |       3 | 1364 |   161 | 11.8% [10.1%, 13.6%] | 2.02 [1.74, 2.34] |
|          3.6 |       2 |  186 |    26 | 14.0% [9.3%, 19.8%]  | 2.33 [1.56, 3.30] |
|          All |         | 7169 |   546 |                      | 2.02 [1.85, 2.19] |

Spell half: use the tries of spells and ticks alone. The half is ready 25.5 s or more after the last proc that a spell
or tick can have caused in the fight.

| Spell half                                     | Tries | Procs | Chance               |
| ---------------------------------------------- | ----: | ----: | -------------------- |
| First hit once ready                           |   233 |   116 | 49.8% [43.2%, 56.4%] |
| First tick once ready                          |   340 |   185 | 54.4% [49.0%, 59.8%] |
| Every try while ready, Deep Wounds' ticks      |   304 |   118 | 38.8% [33.3%, 44.5%] |
| Every try while ready, Consecration's ticks    |   497 |   168 | 33.8% [29.7%, 38.1%] |
| Every try while ready, Lightning Bolt          |   169 |    72 | 42.6% [35.0%, 50.4%] |
| While ready, a weapon proc in the 25 s before  |   579 |   224 | 38.7% [34.7%, 42.8%] |
| While ready, no weapon proc in the 25 s before |   864 |   300 | 34.7% [31.5%, 38.0%] |

- Weapon half, rate: a rate a minute fits the speeds better than one chance for all of them, by 38 units of log
  likelihood.
- Weapon half, cooldown: 832 of 1,051 gaps between two procs of the weapon in one fight are under 25 s.
- Weapon half, hand: with the enchant on the off hand, main hand abilities show 0 procs on 1,806 tries, about 158
  expected if they rolled too.
- Weapon half, abilities: Heroic Strike, Slam, Mortal Strike, Whirlwind, Revenge, Hamstring, Crusader Strike and the
  Judgements of Blood and the Martyr roll. Shield Slam shows 0 of 145 and Shield Bash 0 of 6 (EV-0004). Devastate shows
  7 of 232 from two warriors, fewer than the two rolls of EV-0004 give; not followed up.
- Spell half, cooldown: the shortest gaps between procs that only a spell can have caused are 24,984, 25,033 and
  25,033 ms. The casters who swing no weapon show no gap under 25 s in 126.
- Spell half, chance: the first try once ready is the clean reading. A later try in the same fight only exists when the
  first failed.
- Spell half, one warlock: 53 tries of one fight in nNfVvQRgw9XcZPzB, while ready, show no proc. Not explained.
- Resisted hits and ticks: 0 of 51 while ready, of spells that roll when they land (Judgement of Righteousness 16,
  Consecration 15, Exorcism 14, Flame Shock 4, Lightning Bolt 2).
- Triggered hits: Blizzard's pulses 0 of 526, the second bolts of Lightning Overload 0 of 233, the bolts of The Lightning
  Capacitor 0 of 220, Thorns 0 of 365 and Retribution Aura 0 of 84. A white swing with Seal of Righteousness procs 123
  of 1,909 times while the spell half waits and 19 of 296 while it is ready, so the seal's damage rolls neither half.
- Fire totems: Magma Totem's pulses 0 of 161 and Searing Totem's bolts 0 of 19 while ready, with no hit of the shaman
  within 60 ms. While it waits, one of 193 Searing bolts has a proc beside it, which the weapon half can have given.
- Thunder Clap: 0 of 110 lone hits, 57 of them with no proc in the 25.5 s before, though its row states a magic attack type.
- Ticks of a triggered dot, Timbal's Focusing Crystal (45055, 10%): its bolt lands 0.9 to 1.6 s after the tick. With no
  other tick within 0.8 s and 14 s since the last bolt, Ignite's ticks show 39 on 449 (8.7%), the ticks of Fireball and
  Pyroblast 49 on 899 (5.5%) and a window before the tick 27 on 3,151 (0.9%).
- Hellfire: its ticks are not in these logs. Its row 27214 states what Blizzard's pulses state.

The slow: take the time between a boss's white swings while Deathfrost, Thunder Clap and Thunderfury stay as they are,
and read the most common value (parry haste, casts and walks fall outside it).

| Boss                     |     None | Deathfrost        | Thunder Clap      | Both              |
| ------------------------ | -------: | ----------------- | ----------------- | ----------------- |
| Brutallus                | 1,003 ms | 1,158 ms (x1.155) | 1,205 ms (x1.201) | 1,204 ms (x1.200) |
| Felmyst                  | 2,002 ms | 2,307 ms (x1.152) | 2,406 ms (x1.202) | 2,398 ms (x1.198) |
| Sathrovarr the Corruptor | 2,007 ms | 2,304 ms (x1.148) | 2,403 ms (x1.197) | 2,397 ms (x1.194) |
| Entropius                | 1,500 ms | 1,730 ms (x1.153) | 1,806 ms (x1.204) |                   |
| Sinister Reflection      | 2,002 ms | 2,305 ms (x1.151) | 2,405 ms (x1.201) |                   |

- Slow, Brutallus: 653 intervals with both at the common value, 1,272 with Thunder Clap alone, 43 with Deathfrost alone.
- Slow, Kalecgos: with Deathfrost alone 81 intervals read about 2,305 ms and 97 the unslowed 2,005 ms. With both up he
  reads Thunder Clap's 2,403 ms as the others. The unslowed ones are not explained.
- Slow, duration: 2,044 of 2,682 applications without a refresh end after 7.9 to 8.1 s, most others earlier.
- Slow, casts and shots: not measured. They take the same row value.
- Damage: 150 before multipliers. It crits (156 of 2,086) and is never resisted in full, where 711 of the wearers' other
  direct magic hits are.
