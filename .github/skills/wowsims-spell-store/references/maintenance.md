# Keeping wowsims-spell-store true

Re-derive a claim before repeating it:

- who imports the store: `grep -rln 'tbc/sim/core/spelldata"' --include=*.go . | grep -v '_test\|sim/core/spelldata/'`
- the tool's arguments: `go run ./tools/spelldata` with no arguments prints the usage line
- the ladder readers: `grep -n '^func' sim/core/spelldata/ladder.go`
- the effect readers: `grep -n '^func (e \*Effect)' sim/core/spelldata/effect.go`
- the gated fills: `grep -n 'No CastRequirement\|No SpellFlagNoActiveDefense' sim/core/spelldata/resolve_spell.go`
- the generator's flags: `grep -n 'flag\.' tools/database/gen_spelldata/main.go`
- the make targets: `grep -n -A2 '^spellstore:\|^spelldata-check:\|^db:' makefile`
- the overrides: `grep -n '^var ' tools/database/overrides/spelldata.go`

| You changed…                                                    | Update                                                                    |
| --------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `sim/core/spelldata/ladder.go`, `effect.go`, `spell.go`         | "Reading a row", `docs/spell_store.md` §Reading a row                     |
| a class or item now registers through the resolvers             | the opening paragraph, "What the resolvers fill", `docs/spell_store.md`   |
| the `CastRequirement` or `NoActiveDefense` gate in `rowFlags`   | "What the resolvers fill"                                                 |
| the tool's arguments in `tools/spelldata/main.go`, or its hover | "The spelldata tool" and the command block in `tools/spelldata/README.md` |
| the generator's roots, flags, or the make targets               | "Regenerating", `docs/spell_store.md` §Regenerating                       |
| `ExtraSpells`, `HandTriggers` or `RatesOwed`                    | "Regenerating"                                                            |
| `VersusAura` in `sim/core/spelldata/mob_types.go`               | "Traps", `wowsims-db-pipeline`                                            |

Then run the shared path check:

```
sh .github/skills/check_paths.sh .github/skills/wowsims-spell-store
```

After any edit to this skill, run `npm run skills:install`. Commit the refreshed `skills-lock.json` with the change.
The agents read the installed copy, and the lockfile records the skill's hash.
