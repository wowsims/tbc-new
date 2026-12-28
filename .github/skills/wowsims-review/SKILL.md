---
name: wowsims-review
description: 'Use when reviewing any WoWSims TBC change, in sim/, ui/, tools/ or docs: your own branch before a commit or a pull request, or someone else''s pull request. Use it whenever a diff, branch or PR is to be checked or audited, even when the request does not say "review". A fixed pass: test-only production code, stale comments, tests that pin data, measurements written inline and orphans on every change; for spell, talent, aura, dot and proc code, every number and hand-built piece against the game files and the tooltip. Each finding is verified and comes with a drop-in fix. Also covers the SIML name table and a change to the SIML grammar. How text is written is `wowsims-conventions`.'
argument-hint: 'Name the branch, the pull request number or the files to review.'
---

# Reviewing a change

The pass is the same on your own branch before a commit and on someone else's pull request. The author of a
change reads it the way they meant it. So hand a self-review to a fresh agent with the diff and this skill. Then
the author verifies each finding that comes back the way step 7 says, and fixes it.

Every change gets steps 1, 2, 5, 7 and 8. Some changes get more checks:

- Spell, talent, aura, dot and proc code under `sim/` also gets steps 3 and 4.
- A change that moves the SIML name table, a `.siml` file or the SIML language gets step 6.
- A UI change also runs the gates in `.github/skills/wowsims-ui/references/verification.md`.

Generator internals are `wowsims-db-pipeline`'s subject. The "You changed → Update" table and the path check for this
skill are in `references/maintenance.md`.

## 1. Inventory

```
git diff origin/master...HEAD --stat                 # what the change touches
git diff origin/master...HEAD -- <path>              # read every hunk, not the stat
gh pr diff <number> -R wowsims/tbc-new               # someone else's PR; -R, since gh may default to another remote
```

List every spell id, rank table and talent the diff registers or changes. List every number literal it adds, and
every export, prop or parameter it adds. Read the PR body and the commit messages as claims to check, not as a summary.

## 2. Every change

- **Production code that only a test uses** (the rule is in `AGENTS.md`). For each new export, prop, parameter,
  branch or `index.ts` re-export, find a caller outside tests. If there is none, change the test instead (a fixture
  in `ui/testing/` or the test file, a stub at the module boundary). A builder in `sim/core/test_utils.go` that the
  tests of several packages share is a settled exception (`wowsims-testing` §What a test asserts).
- **A comment that claims what the code no longer does.** Check each comment that names a read, a row, a file or a
  dependency against the code after the diff. A comment the change made untrue is a finding.
- **Orphans the change made.** A function with no caller, a mask naming a spell nothing registers or an empty
  body the change left behind is an orphan. Remove it in the same change.
- **A live talent never becomes a silent no-op.** A deletion or a silent return that leaves a talent or ability doing
  nothing is a finding. So is an aura registered with no effect, or a cooldown that does nothing.
- **A measurement written inline.** Read each comment, override `Reason` or `Source`, and ruling the change adds. One
  that carries log counts, rates, report codes or "checked in game" is a finding. The numbers move to a `docs/evidence/`
  file and the text cites its `EV-` id (`wowsims-conventions` `## Comments`). A cross-file rule written into a skill's
  rulings index (`.github/skills/<skill>/references/rulings.md`) instead of its own `docs/rulings/` file is a finding
  too. `make skills-check` checks the ids and files, not where a rule was written.
- **One copy of each rule.** Three channels differing only in their tick effect share one builder. A value
  built each iteration that never changes is built at registration.
- **Text.** Read every comment, doc line, test message, commit message and PR text the change adds or rewrites
  against `wowsims-conventions`, its plain-prose pass included.
- **A comment that says more than it may.** Hold each comment the change adds or rewrites to `wowsims-comments`. A
  sentence the code below or a cited `EV-` or `R-` file already states is a finding, and so is one over its size.

## 3. Each spell against the game files

The class files read their ranks from generated tables (`sim/<class>/spell_data_auto_gen.go`, a
`shared.SpellDataTable` for each spell, as in `spellData.Corruption.BySpellID(27216)`). The spell store
(`sim/core/spelldata`) holds every row and the tools that print one:

```
go run ./tools/spelldata <id>                     # header, effects, coefficients, the Wowhead link
sqlite3 tools/database/wowsims.db "select Description_lang, AuraDescription_lang from Spell where ID=<id>"   # the tooltip
sqlite3 tools/database/wowsims.db "select Attributes from SpellMisc where SpellID=<id>"   # every attribute word
```

`go run ./tools/spelldata` prints only the attributes `sim/core/spelldata/attributes.go` reads. The `SpellMisc` query
shows the rest, such as "not usable in combat" (word 0, `0x10000000`). Before judging a number the game files do not
decide, read the subject skill: `wowsims-abilities-auras`, `wowsims-procs` or `wowsims-consumables-items`.

Then make three comparisons for each spell:

1. **Every literal against the game files.** A number the game files state is a finding. The fix reads it from the
   spell's table entry. If the game files do not state a number, the literal stays, with its reason and a `// TODO:` on
   the line. `tools/database/overrides/spelldata.go` holds the store's hand additions: an extra spell (`Extra`), a
   trigger edge (`HandTrigger`) and a proc that owes a rate (`RateOwed`). Each needs a reason, and none holds a value.
2. **Every hand-built piece against the row.** Compare a hand-written `core.SpellConfig`, aura, dot, `OnTick` or proc
   trigger with what the row states: school, cost, cast time, cooldown, duration, period, targets and attributes.
   Where they differ, the tooltip decides which is right, and the decision is written at the call site.
3. **Every effect index against the tooltip.** The tooltip's `$s2` and `$m2` name effect 2. Code that reads
   another effect because its number happens to match is a finding even when nothing moves today.

## 4. Rules the rows cannot show

`wowsims-core-mechanics`, `wowsims-procs` and `wowsims-apl` hold the rules behind these checks.

- **Core's order.** Check whether an `OnCastComplete` handler sees the cast that procced it, proven at runtime. A
  trigger that sets `TriggerImmediately` runs at once. The others run one spell batch window later
  (`sim/core/aura_helpers.go`).
- **What a cast uses, and when.** Check combo points, energy and the miss refund one by one. An avoided Sinister
  Strike gets 80% of its energy back (EV-0028). Check that a one-charge buff goes with the cast it modifies.
- **What scales.** Check a tick against stacks and combo points, and a flat weapon bonus against the weapon percent.
- **How many targets.** Check that an area effect hits every enemy. Check that an "up to" count is the total. An area
  spell's damage cap is a fixed total per spell (EV-0014), but core does not model it yet (a TODO in
  `ApplyPostOutcomeDamageModifiers`, `spell_result.go`). Do not demand it from a spell.
- **What the row forbids.** Check that `ExtraCastCondition` restates no form, stance, weapon, shield or combat
  requirement the row already states, and adds none the row lacks.
- **Hooks.** Check that each hook is attached once, at registration, on every path that needs it.
- **Whose state.** Check that a multi-target effect reads each hit target. Check that a tag counts only this
  caster's auras. Check that a missing map key is not 0.
- **What procs.** Check which hits a new spell lets procs hear. Periodic and channel ticks roll no on-hit procs
  (R-0002). Shield Slam and Shield Bash roll no weapon procs (EV-0004).
- **Versus effects.** Check that a bonus against a creature type goes through the mob type helpers in
  `sim/core/attack_table_helpers.go` (`AddMobTypeBonusStats`, `MultiplyDamageVersus`), so the stats sheet and every
  hit see it.
- **What a preset line sees.** Check that a line reading something the running cast's landing changes carries
  `not(Spell Is Casting(X))` (`wowsims-apl`).

## 5. Tests

- **Logic, not data.** Check each test the change adds or edits against `wowsims-testing` `## What a test asserts`.
- **The class suites run** with no `t.Skip`, and a TBC talent string and gear set.
- **The suite can see the change.** Check its `.results` or a runtime print carries the spell the change touches.
  See `wowsims-testing` `## .results discipline`.
- **The cast counts are possible.** Check them against the fight length and each spell's cooldown.
- **Each moved .results file has its own cause**, in a results commit of its own (`AGENTS.md`). Check that each move
  was isolated.
- **The CompareResults subtests pass.** A failure there is state leaking between iterations
  (`wowsims-testing` `### CompareResults`).

## 6. SIML

`sim/siml/SPEC.md` is the language.

**The name table, `sim/siml/names.json`.** A regeneration only adds names. Any other change to a name is a repin,
which adds a line to `sim/siml/gen/repinned.txt`. The pull request has to say it intends each one. Check it with:

```
go run --tags=with_db ./sim/siml/cmd/simlnames -base "$(git merge-base origin/master HEAD)"   # passes unless a name changed without its record line
git diff "$(git merge-base origin/master HEAD)" -- sim/siml/gen/repinned.txt   # the repins the change makes; read each one
```

**Rotations and gear sets in `.siml` files under `ui/specs`.** Their diff reads as SIML rows. Read each changed row
for what it does, and check that each name means the thing intended. The table gives its id
(`grep -n '"<name>"' sim/siml/names.json`). The repository check,
`go run --tags=with_db ./cmd/wowsimcli siml fmt -check ui/specs`, fails on a spell or aura the file's spec does not
register. It also fails on an enchant that does not fit its slot.

**A change to the protos.** SIML writes every APL kind and setup field from the protos (`SPEC.md` §8). So a new
action, value or field needs no SIML edit, and a change that edits `sim/siml` only to add one is a finding. A proto
change does need two things:

- The `wowsims-siml` skill written again
  (`go run ./cmd/wowsimcli siml llm -o .github/skills/wowsims-siml/SKILL.md`). `TestLLMTextIsCurrent` fails without it.
- Any `.siml` file under `ui/specs` that uses a kind or field the change takes out or renames, moved to the new form.
  The repository check names them.

**The language.** A change to the grammar, the typing or the printer states the rule in `SPEC.md`. It also adds a
corpus case under `sim/siml/testdata/` (`parse/`, `print/`, `format/` or `errors/`), which
`sim/siml/conformance_test.go` runs. A change with no case is a finding. So is a change that gives existing text
another meaning without a new `siml` major version (`SPEC.md` §14). A grammar change also updates the editor's
partial parser, `sim/siml/lang_context.go`. It reads a statement up to the cursor for completion.

```
go test ./sim/siml/...                     # the corpus; no database needed
go test --tags=with_db ./sim/siml/...      # also the tests that need the database (lang_db_test.go)
go test --tags=with_db ./cmd/wowsimcli/... # also the repository check of ui/specs
```

## 7. Verify every finding

A finding is reported only with evidence of at least one of these kinds, named in the finding:

- the row or tooltip line (`go run ./tools/spelldata <id>`, the `Spell` or `SpellMisc` query)
- the code path, as `file:line`
- the numbers in a .results file
- a value printed at runtime from a throwaway test.

Drop a finding with no evidence. Drop one the evidence contradicts too. List the contradicted one under "checked,
not findings" instead. A finding about when something happens (an order, a consumption, a refund) needs the
runtime print. Reading the call order is not enough. Before you post a suggested fix, apply it in a worktree and make
it pass `go vet --tags=with_db ./sim/<class>/` (or the UI gates). Print the number it claims at runtime too
("Checked: `maxEnergy=110` at rank 2"). Check findings and their fixes on the PR head merged with origin/master.
Compare `.results.tmp` at the merge with and without the fixes. This matters because a master database update can
change a row with no textual conflict.

## 8. Report

One entry per finding, most severe first: a wrong number, then missing behaviour, then hand code the game files
already state, then hygiene.

- `file:line`, and the defect in one bold sentence.
- The failure: concrete input and wrong output, with the numbers.
- The fix, as code: a fenced block that drops in (the whole function or the changed block), not a description of one.
  For a spell, it reads the value from the spell's table entry.
- What was checked, and how.

Put every identifier, expression, path and tooltip formula in backticks. A bare `weapon*1.55+80, weapon*3.5`
renders as italics and loses both asterisks. When you post a comment from the shell, take its body from a file
(`gh api ... -F body=@file`). Backticks inside a quoted argument are command substitution. Read the
posted comment back as HTML (`-H "Accept: application/vnd.github.html+json" --jq .body_html`). Check that the
fences closed and no `<em>` stands where an asterisk was meant.

After the findings, add two lists: **checked, not findings** (what was examined and holds), and **hand numbers
that stay**, each with its reason. On a self-review, fix the findings, rerun the gates, and put both lists in
the PR body.

The review ends with the `humanizer` skill. Before anything is posted or pushed, run it over the review text and
the comments to post. Run it over any PR body, commit message or code comment the review added or rewrote too.
When the harness does not know the skill, run `npm run skills:install` first. It installs the skill for the agents
on this machine. The rewrite changes prose only. Findings, numbers, code and paths stay.

## Keeping this skill true

Where this skill and the code disagree, the code is right. Fix the skill in the same change.

When this skill teaches you a ruling, trap or workflow fact, write it down in the same change. `AGENTS.md` says where.
If one file owns the rule, write a comment at the code. Otherwise write it in this skill, or in a `docs/rulings/` file.
A memory file is a pointer to this skill, not a second copy.
