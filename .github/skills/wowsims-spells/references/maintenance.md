# Keeping wowsims-spells true

Re-derive a claim before repeating it:

- the table accessors: `grep -n '^func (t SpellDataTableOf' sim/common/shared/spell_data.go`
- the talent readers: `grep -n 'At(rank int32)' sim/common/shared/spell_data_talents.go`
- the spell flags and what each does: `sed -n '/^type SpellFlag/,/^)/p' sim/core/flags.go`
- which spells set a flag: `grep -rln 'SpellFlagChannelPushback' sim --include=*.go`
- the leech heal: `grep -n 'func (unit \*Unit) RegisterLeechHeal' sim/core/health.go`
- the GCD floor: `grep -n 'GCDMin' sim/core/cast.go sim/core/constants.go`

| You changed…                                                    | Update                                                     |
| --------------------------------------------------------------- | ---------------------------------------------------------- |
| added, renamed or removed a skill                               | "Which skill" in `SKILL.md`                                |
| a `SpellFlag` in `sim/core/flags.go`, or what core does with it | "Spell flags"                                              |
| `RegisterLeechHeal`                                             | "Leech heals"                                              |
| the table accessors, the value shapes or the talent readers     | "Using a rank", "Using a talent", and `docs/spell_data.md` |
| `tools/database/gen_spell_data.go` or the generator binary      | "Regenerating", "Traps"                                    |

Then run `sh .github/skills/check_paths.sh .github/skills/wowsims-spells`.
