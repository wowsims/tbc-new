# Keeping wowsims-consumables-items true

Re-derive a claim before repeating it:

- the pipeline order: `grep -n 'WriteBinaryAndJson\|Generate[A-Za-z]*(' tools/database/gen_db/main.go`
- what loads the database: `grep -n 'go:embed' assets/database/loader.go` and `head -12 sim/core/database_load.go`
- one effect per id and the missing-item panic: `grep -n 'panic(' sim/core/item_effects.go`
- what the generated files register: `grep -n '^func Register' sim/common/tbc/*_auto_gen.go` and `cat sim/common/includes.go`
- the consumables and static imbues: `grep -n 'case \|if consumables\.' sim/core/consumes.go`
- the stone rewrite in the batch: `grep -n 'func adjustWeaponImbueID' sim/core/bulk/weapons.go`
- the versus helpers: `grep -n 'func NewEnchantMobTypeStats\|func (unit \*Unit) AddMobTypeBonusStats\|func (character \*Character) RegisterVersusProc' sim/core/*.go`

| You changed…                                                           | Update                                 |
| ---------------------------------------------------------------------- | -------------------------------------- |
| a step or its order in `tools/database/gen_db/main.go`                 | "The pipeline"                         |
| the item or enchant registries, or the generated file names            | "Hand-written effects", "The pipeline" |
| a `ConsumesSpec` field, `applyConsumeEffects` or `registerStaticImbue` | "Consumables and imbues"               |
| the versus helpers or a slayer enchant                                 | "Stats against a creature type"        |
| what a request's database carries                                      | "The request database"                 |

Then run `sh .github/skills/check_paths.sh .github/skills/wowsims-consumables-items`.
