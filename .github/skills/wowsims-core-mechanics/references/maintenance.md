# Keeping wowsims-core-mechanics true

Re-derive a claim before repeating it:

- the attack table: `grep -n -A25 '^func NewAttackTable' sim/core/target.go`, the levels:
  `grep -n -A12 '^func UnitLevelFloat64' sim/core/utils.go`
- the dual-wield penalty: `grep -n '0\.19\|NoDWPenalty(spell' sim/core/spell_outcome.go`
- the hit and crit chances: `grep -n 'HitSuppression\|SpellMissFloor\|CritSuppression' sim/core/spell_result.go`
- expertise: `grep -n -A3 'func (spell \*Spell) DodgeParrySuppression' sim/core/spell_result.go`
- crit damage: `grep -n -A16 'func (spell \*Spell) CritDamageMultiplier' sim/core/spell.go`
- resists: `grep -n -A16 'func (unit \*Unit) resistCoeff' sim/core/spell_resistances.go`
- the cast order: `grep -n 'applyEffects\|OnCastComplete\|OnApplyEffects' sim/core/cast.go sim/core/spell.go`, then
  `grep -n SpellBatchWindow sim/core/aura_helpers.go sim/core/constants.go`
- the refunds: `grep -n 'IssueRefund\|RefundOnMiss' sim/core/*.go`
- pushback: `grep -n -A10 'func (hc \*Hardcast) pushback' sim/core/cast.go`, `grep -n 'Pushback' sim/core/character.go`
- regen: `grep -n 'manaTickDuration =\|FiveSecondRuleRefreshTime' sim/core/mana.go`,
  `grep -n 'EnergyTickDuration:\|EnergyPerTick:' sim/core/energy.go`
- OOM: `grep -n -B2 -A8 'OOM from the first pass' sim/core/apl.go`
- the area cap: `grep -n 'EV-0014' sim/core/spell_result.go`
- the execute phases: `grep -n 'executeAt\|execute_proportion' sim/core/target_health.go proto/common.proto`
- the panics:
  `grep -n 'Over 1000 registered\|ProcMask for spell\|Aura with 0 duration' sim/core/spell.go sim/core/aura.go`
- the tag reads: `grep -n 'func (at \*auraTracker) [A-Za-z]*WithTag' sim/core/aura.go`
- the proto rules: `grep -n 'current_version_number' proto/common.proto`, `grep -n '^\s*optional ' proto/*.proto`

| You changed…                                                        | Update                                                    |
| ------------------------------------------------------------------- | --------------------------------------------------------- |
| `NewAttackTable`, an outcome function, a hit, crit or resist chance | "The combat model"                                        |
| the order in `cast.go` or `applyEffects`, the proc deferral         | "Cast order", `wowsims-procs`                             |
| `IssueRefund`, `RefundOnMiss`, a cost type, `CastRequirement`       | "What a cast uses"                                        |
| pushback in `cast.go`, `character.go` or `dot.go`                   | "Pushback"                                                |
| `mana.go`, `energy.go`, `rage.go`, Aspect of the Viper, OOM         | "Regen and OOM"                                           |
| flat damage taken, armor, the area cap, a versus helper             | "Damage", `references/rulings.md`                         |
| the target lifecycle, `target_death.go`, `target_health.go`         | "Targets"                                                 |
| `RegisterSpell`, tags, `MakePermanent`, `Dot.Apply`, exclusives     | "Hooks, tags and auras"                                   |
| `ProtoVersion`, the proto toolchain, the field-number rule          | "Protos"                                                  |
| a trap's code, a ruling's code or a measured number                 | `references/traps.md`, `references/rulings.md`, the EV id |

Then run the shared path check:

```
sh .github/skills/check_paths.sh .github/skills/wowsims-core-mechanics
```

After any edit to this skill, run `npm run skills:install`. Commit the refreshed `skills-lock.json` with the change.
The agents read the installed copy, and the lockfile records the skill's hash.
