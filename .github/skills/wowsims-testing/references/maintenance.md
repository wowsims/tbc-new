# Keeping wowsims-testing true

Re-derive a claim before repeating it, the gates with the print commands in §The gates:

- the tagged test files: `grep -rl '^//go:build with_db' sim tools --include=*.go`; the panic without the tag:
  `grep -n 'No DB data' sim/core/test_generators.go`
- where `.results` live: `git ls-files '*.results'`
- what a `.results` row holds: `grep -n -A6 'message DpsTestResult' proto/test.proto`
- the CompareResults subtest: `grep -n 'CompareResults\|DEBUG_FIRST_COMPARE' sim/core/test_suite.go`,
  `grep -n 'func runIterationsInThree' sim/core/test_result_compare.go`
- `TestProtoVersioning`: `grep -n 'PROTO_BASELINE_REF\|deployedprotoversion' sim/core/proto_test.go .github/workflows/*.yml`
- the ignored files: `grep -n 'results\|db_inputs\|wowsims.db' .gitignore`
- the shared builders: `grep -n '^func NewTestSim\|^func StepTo\|^func StepFor\|^func EmptyItemSpecs' sim/core/test_utils.go`
- the pin helper: `grep -n 'func withRows' sim/core/spelldata/spelldata_test.go`
- `references/stale-inputs.md`: `go test ./tools/...` on a checkout without `assets/db_inputs/dbc/`
- `references/traps.md`: `grep -n 'RandomSeed + i' sim/core/sim.go`, `grep -rn DiscardUnknown cmd/wowsimcli/cmd/`

| You changed…                                                                          | Update                                    |
| ------------------------------------------------------------------------------------- | ----------------------------------------- |
| a step in `run_tests.yml`, a make test target, `database_load.go` or a tag            | §The gates, `tools/gates.sh`              |
| a test that reads a file outside its own package or, in the UI, from disk             | the `case` in `tools/gates.sh`            |
| `proto_test.go`, or the deploy workflow's proto version step                          | §TestProtoVersioning                      |
| `test_suite.go`, `test_result_compare.go`, `test_generators.go` or `proto/test.proto` | §.results discipline                      |
| a test that reads an ignored input                                                    | `references/stale-inputs.md`              |
| a pin helper, a builder in `test_utils.go`, or where a kind of test lives             | §What a test asserts, "Where things live" |
| `sim.go`'s seeds, `sim_request.go`, `encounter.ts`'s fallback target                  | `references/traps.md`                     |

Then run the shared path check:

```
sh .github/skills/check_paths.sh .github/skills/wowsims-testing
```

After any edit to this skill, run `npm run skills:install` and commit the refreshed `skills-lock.json` with the change.
The agents read the installed copy, and the lockfile records the skill's hash.
