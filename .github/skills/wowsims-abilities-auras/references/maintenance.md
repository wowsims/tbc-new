# Keeping wowsims-abilities-auras true

Re-derive a claim before repeating it:

- the GCD floor: `grep -n 'GCDMin' sim/core/cast.go sim/core/constants.go`
- which classes set `CastRequirement`: `grep -rn 'CastRequirement' sim --include=*.go | grep -v '^sim/core/'`
- the one-line casts: `grep -n 'ActivateOnCast\|) CalcAndApplyDot' sim/core/aura_helpers.go sim/core/spell_result.go`
- the casts built from a rank: `grep -n '^func' sim/common/shared/spell_data_casts.go`
- the druid form gate: `grep -n 'func (druid \*Druid) RegisterSpell' sim/druid/druid.go`
- the dot snapshot: `grep -n 'func (dot \*Dot) Apply\|func (dot \*Dot) Snapshot' sim/core/dot.go sim/core/spell_result.go`
- the per-caster debuff labels: `grep -n 'casterIndex' sim/core/debuffs.go`
- the `SingleAura` reset: `grep -n 'SingleAura = ' sim/core/exclusive_effect.go`
- the label collision: `sed -n '/^func (unit \*Unit) GetOrRegisterAura/,/^}/p' sim/core/aura.go`

| You changed…                                                               | Update                                 |
| -------------------------------------------------------------------------- | -------------------------------------- |
| `SpellConfig`, `CastConfig` or the GCD floor                               | "An ability"                           |
| a class's stance or form gate, or a class starts setting `CastRequirement` | "An ability"                           |
| `ActivateOnCast`, `CalcAndApplyDot` or `spell_data_casts.go`               | "An ability", "An aura or dot"         |
| `DotConfig`, `Dot.Apply` or the snapshot functions                         | "An aura or dot", `docs/spell_data.md` |
| a debuff constructor's label or tag in `sim/core/debuffs.go`               | "An aura or dot"                       |
| `NewExclusiveEffect` or `GetOrRegisterAura`                                | "Buffs and debuffs", "Traps"           |
| `SpellModConfig` or the talent readers                                     | "A talent's effect", `wowsims-spells`  |

Then run `sh .github/skills/check_paths.sh .github/skills/wowsims-abilities-auras`.
