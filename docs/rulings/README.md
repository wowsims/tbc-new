# Rulings

Each file here holds one rule the code follows that no single file owns: the rule, the code that follows it, the pull
request that settled it and the evidence behind it (`docs/evidence/`). A rule one spell, aura effect, item or component
owns is a comment at its implementation instead.

## Ids

- An id is `R-` and four digits, and the file is `R-0042-<slug>.md`. Take the next free number.
- An id is never reused or renumbered. When a newer rule replaces one, keep the old file and add a `Replaced by: R-0057`
  line under its title. Then move every citation to the new id.
- A comment at code that follows a ruling may cite its id after the rule, as in `(R-0042)`. It may cite the id as a
  topic instead: `// Creature type caps in R-0058.`

## A file

```markdown
# R-0042: <the rule's gist, as a title>

- Skill: <the subject skill whose index lists it; until the subject skills are ported, the Forever skill it will join>
- Code: <the files and symbols that follow the rule, in backticks>
- Pull request: <#N, where the rule was settled>
- Evidence: <one of the three states below>

<The rule in full, present tense. A step for the developer is a command.>
```

The `Evidence` line takes one of three states:

- `EV-0042, EV-0057`: the measurements behind the rule.
- `pending`: the rule states how the game behaves and no measurement is recorded yet. These are the rulings to measure.
- `not needed: <why>`: the rule needs no measurement. Examples are a sim design choice, a repo process rule, or a value
  the game files or the tooltip state.

`make skills-check` fails when:

- a cited id has no file
- two files share a number
- a file nothing cites lacks a `Replaced by` line
- a ruling's `Evidence` line is not one of these states
