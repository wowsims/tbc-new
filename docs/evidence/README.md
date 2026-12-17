# Evidence

Each file here holds measurements the code relies on: what was measured, where, and the numbers. Every measured item
or claim has one home, the lowest-numbered file that holds it. Its numbers live there alone. A file that needs them
cites the home's id. An item or claim no file holds yet takes a new file. Code and rulings cite a file by its id. These
files are the record of a measurement. An issue or a research note that tracks the same numbers links the id.

## Ids

- An id is `EV-` and four digits, and the file is `EV-0042-<slug>.md`. A new file takes the next free number, and
  only for items or claims no file holds yet.
- An id is never reused or renumbered.
- A new count of items or claims a file already holds rewrites that file. Their rows and sections take the newest
  numbers in place, under the same id. None of their older numbers stays in that file or in any other. Rewrite a
  corrected reading of a claim in its file the same way. Do not say in any file that another replaces part of it.
- Every file states the game as it is now observed. Newer evidence can overrule a claim, a hotfix's change included.
  Then replace the claim and its counts completely in every file that states them. Do not keep them as history dated up
  to the change. A file whose count ran before the change keeps only its method. Word the method so that it claims
  nothing the game no longer does.
- A file whose every part has moved to other files keeps only its title and a `Replaced by: EV-0057` line under it.
  When its parts went to several homes, the line reads `Replaced by: EV-0057, EV-0060`. The file holds no data. Move
  every citation to the file that holds each part.
- Every citation names the home: a comment, a ruling and another evidence file.
- Cite the id in a comment after the rule it backs, `// A Pyroblast consumes every stack (EV-0005).` A label or topic
  shape works too (`// PPM measurement in EV-0130.`). The counts, logs and method stay here.

## What counts as evidence

A number a larger sample could change while the code stays the same: proc counts, rates, threat readings, hit counts,
"checked in game". A value the code implements stays in the code. These are not evidence and keep their own text:

- a TODO to measure something
- a value read from the game files
- a tooltip value
- an owner decision

## A file

```markdown
# EV-0042: <what was measured, as a title>

- Claim: <the rule the measurement settles, one sentence>
- Sources: <Warcraft Logs report codes with fight ids, or "combat log" with class, levels and date>
- Game build: <the full build and the hotfix the logs ran on: "2.5.5.65295, after the 2026-11-14 02:00 UTC hotfix, relogged">
- Date: <when the logs were taken>
- Pull request: <#N, where the measurement was written up; the commit hash beside it when the reading is in a commit message>

<The method: what was counted, what was left out, and why.>

<The numbers, as a table where there are several.>

<The findings, one bullet each.>
```

Write findings as bullets, one finding to a bullet. Open each with the spell, item or case it covers: "- Exorcism: the
share reads 0.564 [0.483, 0.602] (17 paladins, 406 hits)." A paragraph that walks through several spells or cases in
turn becomes such a list. The method stays prose, its steps written as commands ("Leave out killing blows."). If the
method names conditions that must all hold, list them as bullets.

The header describes the count the file was written with and every item whose section names no count section. A later
count that rewrites some items adds a count section at the end of the file. It puts a `- Count: §<its heading>` line
under each item it rewrote. For an item with only a table row, the row moves into the count section's table. It adds one
header line, `- Later count: <items>, §<its heading>`. The rewritten items' rows leave the file's summary table. The
Claim covers every item. A count that rewrites every item rewrites the header instead, with no count section. A count
section's heading gives the first and last report dates of the whole count. So it is the same in every file the count
rewrites. A count made in a test rather than from reports names its section `Count of the <date> test`. A count section
may give its method as a pointer to another file's section that ran the same count.

```markdown
## Count of the <first> to <last> reports

- Sources: <the count's reports, or where each of its sections lists them>
- Game build: <as above, for this count>
- Date: <when this count's logs were taken>
- Pull request: <#N, where this count was written up>

<The method, or the file and section whose method this count runs again.>
```

A file names logs by report code and fight, and a local log by class, levels, game build and date. It names no
character. Write only what the measurement recorded. Take it from:

- the text of the sites that cite it
- the pull request's body
- the commit messages on its branch

A field none of these records reads "not recorded".

`make skills-check` fails when a cited id has no file, two files share a number, or a file nothing cites lacks a
`Replaced by` line.
