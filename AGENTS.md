# Agent instructions

WoWSims TBC: a Go simulator (`sim/`) with a React frontend (`ui/`) for The Burning Crusade as TBC Anniversary runs it
(game build 2.5.x). The sim is built on data extracted from the game files (`tools/database`, `assets/database/db.bin`,
the spell store in `sim/core/spelldata`). It needs Node 26 (`.nvmrc`) and Go 1.27 (`go.mod`). Setup is
`docs/installation.md`. If a gate fails, first rule out a different Node or Go.

## Layout

| Path              | What it holds                                                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| `sim/core`        | the engine: casts, auras, the attack table, resources, APL, the test suite runner                         |
| `sim/<class>`     | each class, with its specs in subfolders (`sim/druid/feralcat`, `sim/paladin/retribution`)                |
| `sim/common`      | items, enchants, sets and metagems (`sim/common/tbc`), and helpers shared by every class                  |
| `sim/siml`        | SIML, the text form of rotations, gear sets and setups (`sim/siml/SPEC.md`)                               |
| `ui/`             | the frontend; each spec's page, presets and rotations are under `ui/specs/<class>/<spec>`                 |
| `proto/`          | the protos the sim, the UI and saved settings share                                                       |
| `tools/database`  | the generators that build `db.bin`, the spell store and the generated Go and TypeScript                   |
| `tools/spelldata` | reads the spell store from the command line and serves the editor hover (`go run ./tools/spelldata <id>`) |
| `cmd/wowsimcli`   | the command-line sim                                                                                      |
| `docs/evidence`   | measurements from logs (`EV-` files)                                                                      |
| `docs/rulings`    | rules no single file owns (`R-` files)                                                                    |

The specs are Balance, Feral (cat and bear) and Restoration druid, Hunter, Mage, Holy, Protection and Retribution
paladin, the damage and healer priest, Rogue, Elemental, Enhancement and Restoration shaman, Warlock, and the damage and
Protection warrior (`enum Spec` in `proto/common.proto`).

Rotations, gear sets and sim setups are JSON under `ui/specs`. The Go suites and the site also read SIML files
(`*.siml`), and no spec has one yet. `sim/siml/SPEC.md` is the language, and the `wowsims-siml` skill is a short guide
to it. A change to a proto, `proto/apl.proto` most of all, reaches SIML on its own. After one, run `make siml`: it
refreshes the SIML name table (`sim/siml/names.json`) and checks any `.siml` file under `ui/specs`. Then write the
skill again with `go run ./cmd/wowsimcli siml llm -o .github/skills/wowsims-siml/SKILL.md`, which
`TestLLMTextIsCurrent` checks.

A proto change that `TestProtoVersioning` calls breaking raises `current_version_number` in `proto/common.proto` and
adds a UI migration, so settings and sim links saved under the older number still load. The old field stays, so an
old payload still decodes. The migration copies it into its replacement when the payload's `apiVersion` is below the
new number. It goes into the conversion map in `updateIndividualSimProtoVersion` (`ui/sim/state/serialization.ts`),
or into `ui/app/proto_version.ts` when it shows the user a notice.

## Toolchain

- **Go tests and vet run with `--tags=with_db`.** Without the tag `sim/core/database_load.go` is left out, the item,
  enchant and consumable tables start empty, and the class suites panic with "No DB data for enchant".
- **Generated code comes first on a fresh checkout or after a proto change:**
  `make sim/core/proto/api.pb.go binary_dist/dist.go` for Go, `make ui/generated/proto/api.ts go-to-ts` for the UI, and
  `npm ci` for Node.
- **Never run `make update-tests`.** It deletes every `.results` file before it copies each `.results.tmp` over it, so a
  suite that did not run loses its file. Copy the files that moved on purpose one by one (below).
- **`TestProtoVersioning` needs `npm ci` and network.** It runs `npx buf breaking` against master on GitHub, or against
  the commit `PROTO_BASELINE_REF` names. A new worktree has no `node_modules`, so run `npm ci` there first.

## Gates

Run the CI gate set (`.github/workflows/run_tests.yml`) locally before every commit, and state its results in the PR
body. `wowsims-testing` `## The gates` says what each step catches.

```
make sim/core/proto/api.pb.go binary_dist/dist.go
GOARCH=amd64 go test --tags=with_db ./sim/...
make skills-check
npm ci && npm run test:locales && npm run fmt && npm run lint:js && npm run lint:css
make ui/generated/proto/api.ts go-to-ts && npm run type-check && npm run test:unit
make dist/tbc/.dirstamp
```

Read the summary line of each gate, not the exit code. A gate piped through `tail` or `grep` exits with the last
command's status, so a red run looks green.

## .results files

Each class suite compares its numbers against the `<Suite>.results` file beside it and writes `<Suite>.results.tmp`.

- A `.results` file moves only in a commit of its own, titled `[Tests] Update results for <cause>`.
- That commit's body lists the `cp <Suite>.results.tmp <Suite>.results` command for each file it moves, and the commit
  the run was made at. It also says what moved and why, and that every other `.results.tmp` is byte-identical.
- Any other commit leaves every `.results` file unchanged. So a move in it stands out as a defect.
- On a rebase, drop a results commit and make it again from a fresh run. Do not resolve its conflicts by hand.

## Skills

**Rule: tests never add code to the sim or the UI.** No export, prop, parameter, branch, flag or hook goes into `sim/`
or `ui/` only so a unit test can reach or cover something. A test works through the code's real surface. A fixture
or stub it needs lives with the tests. The settled exceptions are listed in `wowsims-testing` §What a test asserts.

The project's skills live in `.github/skills/`. Read the one that matches the task before starting. Always read
`wowsims-conventions` before writing comments, docs, test messages, commit messages or GitHub text. `make skills-check`
verifies every path and skill name the skills mention, and every evidence and ruling id. `npm run skills:install`
(part of `make setup`) installs these skills and the `humanizer` skill for the agents on this machine. A change that
edits a skill reruns it and commits the refreshed `skills-lock.json` with the change. The agents read the installed
copy, and the lockfile records each skill's hash.

| Skill                         | Use it for                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| `wowsims-conventions`         | How comments, docs, commits and PR text are written; "game files", not "client"; banned terms   |
| `wowsims-comments`            | How much of a comment stays: what one may hold, sizes, EV- and R- citation shapes, the proof    |
| `wowsims-spells`              | The map: which spell data skill to read, where things live, when sim and game files disagree    |
| `wowsims-spell-store`         | Reading the spell store: rows, ranks, effects and the tools that print them                     |
| `wowsims-abilities-auras`     | Building abilities, auras, dots, talents and buffs                                              |
| `wowsims-procs`               | Proc triggers: chances, PPM, ICDs, charges, item, enchant and set procs                         |
| `wowsims-consumables-items`   | Items, enchants and consumables in the database, and the effects registered for them            |
| `wowsims-db-pipeline`         | Regenerating the database and the spell store from the game files                               |
| `wowsims-core-mechanics`      | What `sim/core` does around a spell: cast order, costs, scaling, targets, hooks, auras, state   |
| `wowsims-apl`                 | Rotations (APL): preset lines, timing, values, why a cast never fires                           |
| `wowsims-testing`             | Proving Go work: the CI gates, `.results` files, what a test asserts, runtime proofs            |
| `wowsims-spec-implementation` | Working on a class or spec: its files, presets and suite                                        |
| `wowsims-review`              | Reviewing a change, your own before committing or a pull request, against the game files        |
| `wowsims-evidence`            | Recording a log count, an in-game check or an owner ruling: EV- and R- files, what to ask first |
| `wowsims-ui`                  | The frontend under `ui/`                                                                        |
| `wowsims-siml`                | SIML rotations, gear sets and setups: syntax, every action and value, CLI, language server      |
| `wowsims-bulk-sim`            | Bulk sim, locally, on the server and in the browser                                             |
| `wowsims-reforge-optimizer`   | The gear optimizer: gems and socket bonuses (EP, stat caps, HiGHS)                              |
| `wowsims-dependencies`        | Upgrading Node, Go, npm and Go modules: order, proof, and the packages held back                |

## Pull requests

- **Review and simplify when asked.** Once a PR is open, ask the user before running the review pass
  (`wowsims-review`) and the simplify pass. Fix their findings before the PR leaves draft.
- **Gates before every commit.** The gate set above runs locally before every commit, and the PR body states its
  results.
- **One worktree, one draft PR.** A big change runs in its own worktree and branch. Open one draft PR at the first
  commit, and keep its body current as each slice lands.

## Writing down what you learn

A ruling, trap or workflow fact learned while working is written down in the same change.

- A rule one spell, aura effect, item or component owns is a comment at its implementation: the rule in present tense,
  no pull request number.
- A rule no single file owns goes into the subject skill's body. Or it goes into its own `docs/rulings/` file under the
  next free `R-` id, with a line in that skill's `references/rulings.md` index.
- A measurement behind a rule (log counts, rates, "checked in game") goes into its home. That is the lowest-numbered
  `docs/evidence/` file that holds its items, rewritten in place with the newest numbers. If no file holds them, it
  goes into a new file under the next free `EV-` id. The comment or ruling cites that id instead of the numbers.

Each folder's `README.md` has the format. `wowsims-evidence` has the questions to ask the user before writing either:
the game build, what was counted and what the rule covers.
