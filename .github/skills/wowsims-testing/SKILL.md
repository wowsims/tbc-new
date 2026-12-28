---
name: wowsims-testing
description: 'Use when WoWSims TBC Go work has to be proven: running the gates run_tests.yml runs before a commit, the with_db tag, a class suite''s .results file and its CompareResults subtests, why make update-tests is never run, TestProtoVersioning and PROTO_BASELINE_REF, writing a test for an item, enchant, buff, proc or class rule and choosing its file, or printing a value at runtime before claiming it. Use it too when a spec package panics with "No DB data for enchant", a package passes with none of its tests compiled, a .results file moves with no cause or disappears, a CompareResults subtest fails, a tools test fails on a fresh checkout, a suite cannot see the spell a change touched, a test asserts a number the game files state, or a piped gate looks green. UI gates and component tests are wowsims-ui; regenerating generated files is wowsims-db-pipeline; the APL validations are wowsims-apl; judging a diff is wowsims-review; the spell skills map is wowsims-spells.'
---

# wowsims-testing

A sim change is proven by a run that could have failed on it. The rule this skill exists for: before reading a pass as
evidence, check that the suite exercises the change, that the tests compiled at all, and that no `.results` file moved
for a reason you did not intend. Text here follows `wowsims-conventions`.

## Where things live

| Path                                   | What it is                                                                               |
| -------------------------------------- | ---------------------------------------------------------------------------------------- |
| `.github/workflows/run_tests.yml`      | the CI gates: `build-ui` (skills check, format, lint, types, vitest, build), `test` (Go) |
| `tools/gates.sh`                       | `make gates`: the gates before a commit, cut to what the branch changes                  |
| `makefile`                             | `gates`, `test`, `update-tests`, `spelldata-check`, `skills-check`                       |
| `sim/core/database_load.go`            | the `with_db` file: loads `db.bin` into the sim's item, enchant and consumable tables    |
| `sim/core/test_suite.go`               | runs a class suite, compares it against `<Suite>.results`, writes `<Suite>.results.tmp`  |
| `sim/core/test_result_compare.go`      | the CompareResults subtest: the run again in three parts, compared with the one run      |
| `sim/core/test_generators.go`          | the suite's test matrix: settings combinations, `AllItems`, stat weights, casts          |
| `sim/core/test_utils.go`               | the builders tests share (`NewTestSim`, `StepFor`, `GetTestBuildFromJSON`)               |
| `sim/core/proto_test.go`               | `TestProtoVersioning`: the proto version against breaking changes                        |
| `sim/core/spelldata/spelldata_test.go` | `withRows`: a test's own copy of the spell store rows                                    |

| You are…                                                   | Open                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------ |
| running the UI gates, or reading vitest output             | `.github/skills/wowsims-ui/references/verification.md` |
| red after a merge, a pull or on a fresh checkout           | `references/stale-inputs.md`                           |
| dumping a preset's validations                             | `wowsims-apl`                                          |
| regenerating the database or the spell store before a test | `wowsims-db-pipeline`                                  |
| comparing runs, or UI and CLI numbers that differ          | `references/traps.md`                                  |

## The gates

When the gates run and where their results go is `AGENTS.md` (Gates, Pull requests). Judging the diff before a commit
is `wowsims-review`.

**`make gates` runs them before a commit** (`tools/gates.sh`), Go and UI. Run nothing beside it. It takes the gates one
at a time, waits for the run of another checkout on the machine, and runs Go on four cores and vitest on two workers.

- It runs what the branch changes against `origin/master`: the Go test packages that depend on a changed package or
  read a changed file, the vitest files that import one, and nothing of a side the change cannot reach. A file its rules
  do not place runs everything. So a new kind of input gets its line in the `case` of `tools/gates.sh`.
- A pass is cached. `go test` reruns a package only when its code or a file it opened changed, and the UI gates run again
  only when a file they read changed.
- Without `FULL=1` the suites run with `-short`. Every row is still compared with `.results`. The rerun of each row as
  three blocks covers the Average test and one Settings row in eleven (`comparesResults` in `sim/core/test_suite.go`).
  CI reruns every row. After a change to a `Reset`, an `OnReset` or anything else that lives through an iteration, run
  the class's suite once without `-short`.
- `make gates FULL=1` runs every gate with no cut and no sample. CI alone checks the SIML extension
  (`tools/vscode-apl`) and the tree-sitter grammar, and builds the site with its wasm.

Print CI's steps instead of quoting them from memory. The list after the print says what each Go step of CI catches.

```
grep -n 'name:\|run:\|shard:' .github/workflows/run_tests.yml
node -e "console.log(require('./package.json').scripts)"
grep -n -A3 '^test:\|^update-tests' makefile
```

- **`make sim/core/proto/api.pb.go binary_dist/dist.go`**: the compiled protos and the dist stub. Nothing under `sim/`
  builds without them.
- **`go test --tags=with_db` over `./sim/...`**, `GOARCH=amd64`, in four shards: every class suite against its
  `.results`, the shared and core tests, and `TestProtoVersioning`.
- **`go test ./tools/...`**, untagged, on one shard: the generators, the extraction tool, the spell store reader and the
  tooltip parser. The tests that need an input git ignores skip there (`references/stale-inputs.md`). Run them locally.
- **`go test --tags=with_db ./cmd/wowsimcli/...` and `go test ./sim/siml/...`**, on one shard: the SIML command line and
  language server, and the SIML reader built without the name table.
- **`simlnames -base HEAD^1`**, on one shard of a pull request: every name of the base branch's SIML name table still
  means the same. A name that changes on purpose gets its line in `sim/siml/gen/repinned.txt`.
- **`make skills-check`** in `build-ui`: every path, route and skill name the skills under `.github/skills/` mention,
  and every evidence and ruling id. The format gate on markdown is `wowsims-conventions` `## Before committing`.

`make gates` adds `go vet` and, when a change touches spell data and `wowsims.db` is there, `make spelldata-check`. A
generator change regenerates and diffs (`wowsims-db-pipeline`). To run one test, for a throwaway print or a single
suite, add `-v`. In package-list mode `go test` drops a passing package's output:

```
go test --tags=with_db ./sim/<class>/... -run <Test> -count=1 -v
```

- **`with_db` decides what compiles.** Without the tag `sim/core/database_load.go` is left out and the item, enchant
  and consumable tables start empty. The class suites panic with "No DB data for enchant" (`FindAllEnchants` in
  `sim/core/test_generators.go`). That panic is the missing tag, not a data gap. Every test file that opens with
  `//go:build with_db` drops out too (`grep -rl '^//go:build with_db' sim tools --include=*.go`). So a package of
  only such files passes without the tag having compiled none of them.
- **Read the summary line, not the exit code.** A gate piped through `tail` or `grep` exits with the last command's
  status, so a red run looks green. A wrapper that shortens `go test` output can hide the exit code the same way. Run it
  bare, or check for `FAIL` or vitest's "Test Files" line before committing.

### TestProtoVersioning

`TestProtoVersioning` (`sim/core/proto_test.go`) runs `npx buf breaking` from the repository root. It diffs `proto/`
against master on GitHub, or against the commit `PROTO_BASELINE_REF` names. So it needs `npm ci` and network, and a
new worktree has no `node_modules` until `npm ci` runs there.

- **A breaking change needs a version bump, and a bump needs a breaking change.** The test compares
  `current_version_number` in `proto/common.proto` with `.deployedprotoversion`, which the deploy workflow commits.
- **The bump moves `sim/core/TestProtoVersioning.results` too.** The test writes the new number to
  `TestProtoVersioning.results.tmp`. Copy it over the `.results` file like a suite's (§.results discipline).
- **`PROTO_BASELINE_REF` names another commit to diff against**, one GitHub has. The deploy workflow sets it on a
  master push, where master already holds the change under test and a diff against it finds nothing.

## .results discipline

Each class suite records its numbers in `<Suite>.results` beside it, under `sim/<class>/` or `sim/<class>/<spec>/`, and
every run writes `<Suite>.results.tmp`, which git ignores. Its presence means nothing. The commit rules for a move are
in `AGENTS.md` (.results files).

- **A file that cannot move proves nothing.** Before reading a pass as evidence, check the suite can see the change.
  The suites key their rows by test name, `AllItems` rows by item name and id, and the cast rows by action. So the
  proof is often a cast count or a value printed at runtime (§Proving a claim at runtime). Cast counts must be
  possible.
- **Never run `make update-tests`.** It deletes every `.results` before copying each `.results.tmp` over it. So a suite
  that did not run loses its file, and the next run fails every one of its tests as unexpected. Run the tests, `cmp`
  each `.results.tmp` against its `.results`, and copy only the ones that moved on purpose. Afterwards
  `git status --porcelain -- '*.results'` is empty unless a number was meant to move. A `.results.tmp` is as old as its
  suite's last run, and `make gates` runs only the suites a change reaches.
- **One isolated cause per move**, found by reverting one change at a time. Runs that differ for a known reason are in
  `references/traps.md`.
- **`.results` carry no OOM metric**: `TestDPS` records DPS, TPS, DTPS, HPS and TMI (`proto/test.proto`). Compare an OOM
  change with a throwaway test on the merge base and on the branch.

### CompareResults

Each DPS test of a suite runs a `<test>/CompareResults` subtest. It runs the same request again as three sims after one presim, which
start at the seeds `seed`, `seed + ⌈n/3⌉` and `seed + 2⌈n/3⌉` for `n` iterations, combines the parts, and compares the result with the one run
(`runIterationsInThree` in `sim/core/test_result_compare.go`). A failure means the combination of results is broken,
or state leaks from one iteration into the next. Rerun with `DEBUG_FIRST_COMPARE=1` to print the first differences
between the two combat logs.

## What a test asserts

- **Tests add no production code**: the rule is in `AGENTS.md`, and `wowsims-review` step 2 checks for it. The
  UI's settled exception is in `wowsims-ui` (Popover `container`).
- **Builders that the tests of several packages share live in `sim/core/test_utils.go`.** They are the exception to the
  rule above. A helper that one package needs stays in that package's `_test.go`.
    - `NewTestSim` gives a reset sim on seed 1.
    - `StepFor` steps it on by a duration and fails the test if the encounter ends first.
    - `StepTo` steps it to a time. If it returns false, the encounter ended first, so fail the test.
    - `EmptyItemSpecs` gives gear for a test to fill in.
- **Logic, not data.** Outside `sim/<class>/` a test asserts what an effect does (what it modifies, when it fires, what
  it uses, how it scales). So a game build that changes an amount leaves it green. Expected values come from the game
  files data the production path reads, not from a literal. A test over the real tables checks only data-independent
  invariants, never counts or specific ids.
- **A test has to be able to catch a bug.** No test pins what the compiler already checks, the standard library, or a
  one-line getter or wrapper. No test pins a constant or literal the code also holds, or the calls a mock received. No
  two tests assert one behaviour. A slow integration test runs only the legs no cheaper test covers. UI tests have their
  form of it in `.github/skills/wowsims-ui/references/testing.md`.
- **Pin the precondition on a row copy** (`withRows` for the spell store), never `t.Skip`. A needed amount that reads 0
  fails the test. Names and messages quote no game-file numbers. The exception is a test that needs an input git
  ignores, such as `tools/database/wowsims.db`: it skips with a message that names the command that makes the input.
- **Where a new test goes.**
    - A class test outside the spec suites goes into the class's own test files under `sim/<class>/` or its spec
      folder, one test per fixed bug or class rule (`sim/hunter/aspect_of_the_viper_test.go`,
      `sim/warrior/dps/bleed_immune_test.go`).
    - A test of cast, resource, aura or proc mechanics goes in the `sim/core` tests.
    - Item and enchant behaviour goes beside its code in `sim/common/tbc` (`sim/common/tbc/enchants_versus_test.go`).
      The spell data helpers are tested in `sim/common/shared`.
    - The stats sheet's per-source shares are tested in `sim/core/character_sheet_test.go`. The combat log tag's form
      is tested in `sim/core/attack_table_helpers_test.go`.
    - UI component tests are `wowsims-ui`.
- **A test that steps the sim to a time calls `core.StepTo`.** No mana or energy tick keeps the clock moving. With an
  empty rotation the queue can be dry, and then `sim.Step()` returns finished without advancing. A
  `for sim.CurrentTime < end` loop then spins forever or stops far past `end`. `core.StepTo` queues a no-op wake at `end`
  and stops there.

## Proving a claim at runtime

Print a value, a count, an order or a consumption before you claim it. That covers which handler sees which cast and
when a charge goes. Reading the call order is not enough. Write a throwaway `_test.go` in the package under test.
Build the sim with the helpers in `sim/core/test_utils.go`. Log the value with `t.Logf`. Run it as §The gates shows.
Delete the file before committing. Name the printed value in the claim ("`maxEnergy=110` at rank 2").

- **An `AllItems` row equips its item** (`ItemsTestGenerator` in `sim/core/test_generators.go`). A test weapon takes the
  first hand it fits, and a two-hander empties the off hand (`equipTestItem`). So a proc rate or a
  weapon effect moves that row in every suite whose filter admits the item. A rate change comes with those `.results`.

## Keeping this skill true

Where this skill and the code disagree, the code is right. Fix the skill in the same change. The commands that
re-derive each claim, the "You changed → Update" table and the path check are in `references/maintenance.md`.

When this skill teaches you a ruling, trap or workflow fact, write it down in the same change. `AGENTS.md` says where.
If one file owns the rule, write a comment at the code. Otherwise write it in this skill. A memory file is a pointer to
this skill, not a second copy.
