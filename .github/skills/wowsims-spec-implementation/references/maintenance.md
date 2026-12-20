# Keeping wowsims-spec-implementation true

Re-derive a claim before repeating it:

- the registered specs: `grep -n 'Register' sim/register_all.go`
- the launch statuses: `grep -rn 'status: LaunchStatus' ui/sim/player/specs/`
- how tests read presets: `sed -n '/^func GetAplRotation/,/^}/p;/^func GetGearSet/,/^}/p' sim/core/test_utils.go`
- the preset files of a spec: `ls ui/specs/<class>/<spec>/*/`
- the `.results` promotion trap: `grep -n -A3 '^update-tests:' makefile`

| You changed…                                            | Update                    |
| ------------------------------------------------------- | ------------------------- |
| a spec folder, a new spec, or where a spec registers    | "Where a spec lives"      |
| the preset file format or `GetAplRotation`/`GetGearSet` | "Presets"                 |
| a healer's `LaunchStatus`, or healing spells land       | "Healers"                 |
| `make update-tests` or the test suite generators        | "Verifying"               |
| a `##` heading this skill names in another skill        | the pointer that names it |

Then run `sh .github/skills/check_paths.sh .github/skills/wowsims-spec-implementation`.
