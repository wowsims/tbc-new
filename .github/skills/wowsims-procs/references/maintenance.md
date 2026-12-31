# Keeping wowsims-procs true

Re-derive a claim before repeating it:

- the trigger's fields: `sed -n '/^type ProcTrigger struct/,/^}/p' sim/core/aura_helpers.go`
- the callbacks wired, the cast path's checks and the zero chance turned into 1:
  `sed -n '/^func (procAura \*Aura) AttachProcTriggerCallback/,/^}/p' sim/core/aura_helpers.go`
- the auto-activation: `sed -n '/^func (unit \*Unit) MakeProcTriggerAura/,/^}/p' sim/core/aura_helpers.go`
- the label collision: `sed -n '/^func (unit \*Unit) GetOrRegisterAura/,/^}/p' sim/core/aura.go`
- the PPM chance per hand and the empty manager: `sed -n '/^func (character \*Character) newDynamicWeaponProcManager/,/^}/p' sim/core/procs.go`
- the cast-gate flag: `grep -n 'SpellFlagNoOnCastComplete' sim/core/cast.go sim/core/spell.go`
- the item ICD: `sed -n '/^func procIcdMs/,/^}/p' tools/database/dbc/item_effect.go`
- the next-cast guards: `grep -n 'TimeActive\|lastProcAt' sim/druid/talents.go`

| You changed…                                                             | Update                        |
| ------------------------------------------------------------------------ | ----------------------------- |
| a `ProcTrigger` field, `AttachProcTriggerCallback` or a one-line handler | "Building a trigger", "Traps" |
| `MakeProcTriggerAura`, `GetOrRegisterAura`                               | "Traps"                       |
| `DynamicProcManager` or its constructors                                 | "Chance"                      |
| a suppress-proc flag, `SpellFlagProc` or `CanProcFromProcs`              | "What a trigger hears"        |
| the item proc builders or how `gen_db` writes a proc                     | "Item and enchant procs"      |
| a ruling's code or its measured number                                   | `references/rulings.md`       |

Then run `sh .github/skills/check_paths.sh .github/skills/wowsims-procs`.
