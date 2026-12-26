# Traps in the game files' rows

_Source of truth:_ the rows themselves, which `go run ./tools/spelldata <id>` prints. The class ladders' own traps,
with the generator that writes them, are in `docs/spell_data.md` §Traps.

## Ranks

- **The rows hold ranks the game never grants.** Fireball 38692 and Frostbolt 38697 are rank 14 rows at level 70.
  Their `SkillLineAbility` rows and attributes look like the real rank 13s, so nothing in the store tells them apart.
  `go run ./tools/spelldata Fireball` lists 38692 last and prints it as the highest rank. Name the id.
- **A name carries rows that are not the player's spell.** `ByName("Fireball")` also returns 21159 and 21162, which
  carry no rank subtext. Pick the row by id, never by name alone.

## Amounts

- **One die side is a fixed amount, not a roll.** Corruption 27216 states base points 149 and one side, and its tick
  reads 150. A row with several sides rolls from base points plus 1 to base points plus the sides.
- **An effect's spell power coefficient is per tick on a periodic aura.** Corruption 27216 reads 0.156 on each of its
  six ticks.
- **Attack power coefficients are not in the game files.** Almost no effect states one, so the store's `APCoeff()`
  reads 0 where the class code supplies a coefficient by hand (`docs/spell_data.md` §Attack power).
- **Rage is stated in tenths.** `Effect.Tenths()` reads an energize or cost modifier in whole rage. The tool's header
  already prints a rage cost in whole rage (Heroic Strike 29707: `15 rage`).
