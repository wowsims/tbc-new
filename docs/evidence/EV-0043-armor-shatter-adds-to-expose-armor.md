# EV-0043: Annihilator's Armor Shatter adds to Expose Armor

- Claim: The second stack of Annihilator's Armor Shatter (16928) lowers the target's armor by its full amount while
  Improved Expose Armor (26866), read from its effect, is up, so the two do not exclude each other.
- Sources: Wrj8TDmMbQ3wPLzG fight 45 (Void Reaver), every event of one Warrior with Annihilator (12798) in the main hand
  at the pull
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: not recorded for this report alone; it is one of EV-0006's, taken 2026-03-30 to 2026-08-24
- Pull request: #619 (issue #618)

Take the Warrior's landed normal hits on the boss (hit type 1) with an amount above 200. Leave out crits, glancing
blows, blocked and absorbed hits, ticks, and hits within 50 ms after a stack change. An armor A leaves amount /
unmitigated amount = f / (1 + A / 10557.5) for a level 70 attacker, where f is any constant bonus on the target such as
Blood Frenzy. So unmitigated / amount is linear in A. Fit it by weighted least squares with one level for each debuff
state in the table and one term for the stacks of Insight of the Qiraji (26481, from Badge of the Swarmguard). The
Insight stacks ignore a known 200 armor each and set the scale, which gives f = 1.042. Errors are one standard error.

The pull holds only events with this Warrior as source or target. So a Rogue's Expose Armor would not show in it. It is
read from the Warrior's own five-stack Sunder Armor (25225), last refreshed 3.1 s before, dropping off while the armor
fell.

Heroic Strike's unmitigated damage over Bloodthirst's shows when Annihilator leaves the main hand. It reads 0.43 to 0.48
through the second stack and 0.58 to 0.78 from the first hits after the third. So the Warrior changed weapons as soon as
the third stack was on, and only the levels up to two stacks were read with one weapon.

| Sunder Armor | Armor Shatter stacks | Insight stacks | Main hand      | Normal hits | Armor the hits read |
| -----------: | -------------------: | -------------: | -------------- | ----------: | ------------------: |
|            5 |                    0 |              0 | Annihilator    |           2 |               4,797 |
|         gone |                    1 |              0 | Annihilator    |           1 |               4,153 |
|         gone |                    2 |              0 | Annihilator    |          12 |               3,938 |
|         gone |                    3 |              0 | another weapon |          19 |               3,744 |
|         gone |                    3 |              1 | another weapon |           1 |               3,542 |
|         gone |                    3 |              4 | another weapon |           1 |               2,937 |
|         gone |                    3 |              6 | another weapon |           6 |               2,545 |

- Armor Shatter: the second stack took 215 ± 12 armor, against 200 in full and 0 if a stronger debuff hid it. The third
  took 194 ± 4, which would include any armor penetration on the weapon that came in with it.
- Expose Armor: from five Sunder Armors to two Armor Shatter stacks the armor fell 859 ± 10. Improved Expose Armor 2/2
  at five combo points in place of Sunder Armor plus two full stacks gives 875, and without the stacks 475.
  To the first stack it fell 644 ± 15, read from a single hit, where one full stack gives 675.
- Sunder Armor: both debuffs stayed on the boss together for 0.64 s, so applying one does not remove the other. The only
  hit in that time was a glancing blow, so the armor with both up is not measured. That Armor Shatter adds to Sunder
  Armor is inferred from Expose Armor, which holds the same place as Sunder Armor.
- Other logs: four more Warriors, in tThzcDrNyYnqGpkj fight 37 and R4N8hwzc6fV1PtbK fight 24, have an Annihilator in the
  main hand at the pull and show no Armor Shatter event. The three in the first fight changed weapons about 10 s in by
  the same Heroic Strike reading, too soon to expect a proc from each. The fourth casts no Bloodthirst, so that reading
  does not cover it.
