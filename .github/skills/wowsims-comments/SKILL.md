---
name: wowsims-comments
description: 'Use before committing any Go or TypeScript comment a WoWSims TBC change adds or rewrites, and whenever asked to cut, trim or shorten comments or to judge whether one says too much: a comment citing an EV- or R- id or telling of logs with none, the comment over a hand-written item, set or enchant effect, a doc comment on a core helper or a generator, a class ability explainer, a preset comment. Gives what a comment may hold, the size of each kind, the citation shapes, what is left alone, and the proof that a pass touched comments only. Wording is `wowsims-conventions`; what an EV- or R- file holds is `wowsims-evidence`.'
---

# Comment size

This skill says how much of a comment stays. `wowsims-conventions` `## Comments` says what it may hold and how it is
worded. Run this skill before the plain-prose pass.

## The test

A sentence stays only when a reader holding the code below it and the files it cites would miss it. So read the code
and each cited file's Claim line first. A trap stays even when the cited file states it. Traps are code that looks
wrong and is right, an order that matters, and a value a reader would "fix". Every `EV-` or `R-` id a file cites before
the pass, it cites after. A sentence goes when it is:

- the next lines in words, what a callee does or how a caller uses the function
- what the cited file states: which hits roll, the rate, the cases the logs settled, counts, an example item
- what the game files state and the code reads from the spell data, which the editor hover shows
- what the code does not do, unless a reader would add it back, or the approach not taken
- a second example, a restatement of the paragraph above, or item sources and gear comparisons in a preset

A cut says less, never something else: no new fact, no stronger claim, and each id stays on the clause its file
attests. What is left is whole sentences in plain words. Every "it" has its referent in the comment or the line
under it. "The row copy rests no cooldown and carries a higher rate" becomes "The test's copy has no ICD and a higher
rate". Read every cut comment once more for sense. When nothing is left, the comment goes.

## Sizes

| Comment                                  | What stays                                                  |
| ---------------------------------------- | ----------------------------------------------------------- |
| Cites an `EV-` or `R-` id                | One line in one of the shapes below                         |
| Hand-written item, set or enchant effect | Name, link, tooltip, then the id line                       |
| Doc comment on a function or type        | One or two lines: what it is for and the rule it implements |
| Inside a function body                   | One line                                                    |
| Struct field, const, table row           | One trailing line                                           |
| Test                                     | One line: what the case pins and the spell it reads         |

Each trap, and each rule no cited file states, adds one line. A doc comment in `sim/core`, `sim/siml` or `tools/`
keeps one sentence for each mechanic its body implements. Elsewhere only a function that is the one home of several
rules does. A rule a second file needs goes into a `docs/rulings/` file (`wowsims-evidence`).

An id line takes one of these shapes, one clause for each id when ids back different facts. `EV-NNNN` stands for the
id:

- A rate or chance whose only source is a measurement: `// PPM measurement in EV-NNNN.` or
  `// Proc chance measurement in EV-NNNN.` A rate the owner set, or one the game files state, takes neither.
- If the code shows the case, use a topic of two to four words: `// Charge use in EV-NNNN.` The code shows the case
  through a test casting the spell, a map listing the spells or a name saying what the branch is. The topic names what
  that file settles for this code. When unsure between this and the next, point.
- Otherwise one whole sentence that names its subject and gives each verb its object, the id in parentheses, as
  `// Takes no partial resists (EV-0015).` does on a spell's flags in `sim/common/classic/items_weapons.go`.
  `// Heals that roll nothing (EV-NNNN).` has lost the proc it is about.

A pointer may follow a trap sentence in the same comment. A hand-written effect's comment has this shape:

```go
// <the item's name>
// https://www.wowhead.com/tbc/item=<id>/<slug>
//
// <the tooltip line>
//
// PPM measurement in EV-NNNN.
```

## Left alone

- The name, Wowhead link and tooltip over an item or spell.
- A `TODO:`, and table rows commented out until data comes.
- Directives: `//go:build`, `//go:generate`, `//nolint`, oxlint and `@ts-` lines.
- Doc comments on `sim/core/spelldata` methods: the editor hover prints them (`tools/spelldata/printer/eval.go`).
- Comments in `proto/` and in generated files.

## A measurement with no id

A comment that tells of logs, an in-game check or an owner ruling and cites no id is not cut to fit. Search
`docs/evidence/` and `docs/rulings/` for its spell or item id. If a file holds the claim, cite it and cut to the id
line. If none does, leave the comment and report it (`wowsims-evidence`). A count of game files rows is no
measurement.

## Proof

A cutting pass changes no code. Against its base:

- `git diff -U0 <base> | grep -E '^[+-]' | grep -vE '^(\+\+\+|---)' | grep -vE '^[+-][[:space:]]*(//|/\*|\*( |/|$)|$)'`
  lists the changed lines that are not whole comment lines. Each one differs from its pair only after the `//`.
- `git diff -U0 <base> | grep -E '^[+-][[:space:]]*//(go:|nolint)|^[+-].*(@ts-|oxlint)'` prints nothing.
- `git diff <base> -- <file> | grep -E '^-' | grep -oE '\b(EV|R)-[0-9]{4}' | sort -u` prints no id that the same
  command over `^\+` lacks. The exception is an id whose file is a `Replaced by:` stub with its replacement cited.
- `gofmt -l sim tools` prints nothing, `go build ./...` and `go test ./tools/spelldata/printer/` pass, and
  `npx oxfmt . --check` is clean.
