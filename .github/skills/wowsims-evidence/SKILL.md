---
name: wowsims-evidence
description: 'Use when WoWSims TBC work records something measured or ruled: a count from TBC Anniversary Warcraft Logs reports or a combat log, a rate, a threat or damage reading, an "I checked in game", or an owner statement such as "from now on every class does X". Use it when writing or changing a docs/evidence EV- file or a docs/rulings R- file, citing an EV- or R- id in a comment, an override Source or a skill, or when a rate, coefficient or rule in the sim changes because of logs. Use it too when the reports, the game build, the hotfix or what was counted is unclear, when make skills-check names an evidence or ruling id, or when an id is already taken on another branch. How comments are worded is wowsims-conventions; proc rates themselves are wowsims-procs; regenerating the game files data is wowsims-db-pipeline.'
---

# Evidence and rulings

A measured item or claim lives in one `docs/evidence/EV-NNNN-<slug>.md` file, the lowest-numbered that holds it. A
rule no single file owns lives in one `docs/rulings/R-NNNN-<slug>.md` file. Code, override rows and skills cite the id.
The formats, the three `Evidence` states of a ruling and the id rules are in `docs/evidence/README.md` and
`docs/rulings/README.md`. Read them before writing either kind of file.

## Where TBC's measurements come from

Most of TBC's evidence counts public Warcraft Logs reports of TBC Anniversary, from `fresh.warcraftlogs.com`. The raid
zones are 1047, 1048, 1056, 1060 and 1062. A file names the reports by code, with fight ids where it used only some
fights, and names no character. A player is named by class and the number the report gives it ("rogue 10 in
HBvA7kKVNqp62FGc").

- **The game build is not in a report.** For public reports nobody can tell it, so the `Game build` line reads
  `not recorded (TBC Anniversary, public Warcraft Logs reports)`, as the existing files do.
- **The raw pulls stay out of the repository.** Keep the downloaded events in the log store the research tools write
  to, not in the checkout or its `tmp/`. The file's method says how to pull them again: which reports, fights,
  event types and filters.
- **A count from the user's own logs** (a combat log, or a report they uploaded) can state the build and the hotfix.
  Ask for both (§Ask before you write).

## Ask before you write

An evidence file is the record other contributors trust. A field filled with a guess, or with "not recorded" when the
user could have told you, is lost for good. So collect every field below first. If the source does not state a field,
ask the user. Wait for the answer before you write the file, edit a comment, or change a value. "not recorded" is what
you write after the user says they do not know, or for public reports whose build nobody knows.

| Field            | Where it can be read                                                       | Ask when                                                                                                                                                                                                                     |
| ---------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Date             | a report's start time; a local log's file name, in the player's local time | the user names a day ("last night") or gives no log                                                                                                                                                                          |
| Game build       | nowhere in a report                                                        | the logs are the user's own: ask for the full build (2.5.x.y)                                                                                                                                                                |
| Hotfix state     | nowhere in a log                                                           | the logs are the user's own: which hotfix the session ran on, by date and time (UTC), and whether the player relogged after it; a hotfix reaches a running game only after a relog                                           |
| Sources          | a report URL gives the code; the fights come from the user or the count    | a report has no fight ids, or a local log has no class and levels                                                                                                                                                            |
| What was counted | the user's description, or the script that counted                         | the denominator is unclear: landed hits or all swings, main hand only, swings inside the buff's window, extra attacks and haste left out (a weapon's PPM leaves out Windfury, Sword Specialization, Flurry and swing resets) |
| Scope            | the user's words                                                           | the rule could cover more than was measured: other ranks, other classes, other abilities, the off hand ("every melee class", "from now on")                                                                                  |

For the user's own logs, the game build and the hotfix go on the `Game build` line together:
`2.5.x.y, after the <date> <time> UTC hotfix, relogged`.

When the count disagrees with the sim or with an evidence file, ask about the counting method before anything else.
A count outside the buff's window or across two seals explains most surprises.

## What goes where

| The user gives you                                            | Write                                                                                                                     |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| counts from logs or reports                                   | the home EV- file of each item counted, a new one for items no file holds; the site states the rule and cites the id      |
| "checked in game", no counts                                  | an EV- file that says so, with build, hotfix and date asked for                                                           |
| a rule wider than what was measured ("every class", "always") | a ruling: a skill body line or an R- file whose `Evidence` line cites the EV- ids or reads `pending`; ask the scope first |
| a value change in the sim                                     | the EV- file first, then the change with its `.results` in a results commit of its own                                    |

The counts live in the EV- file alone. A comment, an override `Reason` and a ruling state the rule and cite the id. An
override's `Source` (`tools/database/overrides/spelldata.go`) is the id itself.

An owner statement is a ruling: it holds whether or not a log backs it, and the evidence file records only what was
measured. Never change sim code on an owner statement whose scope you had to guess.

## Ids

If no file holds the items or claims yet, make a new file. Give it the next free number across `origin/master` and every
open pull request:
`git ls-tree origin/master docs/evidence/ docs/rulings/` and
`gh pr list -R wowsims/tbc-new --state open --json files --jq '.[].files[].path' | grep -oE '(EV|R)-[0-9]{4}' | sort -u`.
Two branches that take one number fail `make skills-check` once both merge. Renumber the second before it merges. An id
already on master is never renumbered, and an id a branch drops before it merges is not taken again.

If a file already holds an item or claim, count it again in that file, under its id. `docs/evidence/README.md` (§Ids and
§A file) says how the rows, the count section and the header change. Every citation names that id.

## Red flags

These thoughts mean stop and ask first:

| Thought                                                        | Reality                                                                 |
| -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| "The questions are not blocking, I'll write and fill in later" | Nobody fills in later. Ask, wait, then write once.                      |
| "These are the user's logs, the build must be the current one" | Ask for the build, and which hotfix and whether they relogged after it. |
| "'Every melee class' obviously means classes with this talent" | Ask what the rule covers before writing a ruling or changing code.      |
| "The count fits the sim, nothing to ask"                       | The sources, the build and what was counted still belong in the file.   |

## Before committing

`make skills-check` runs `.github/skills/check_evidence.sh`: every cited id has its file, no number is used twice, every
file is cited, and every ruling states its evidence. A new file is invisible to the check until git tracks it
(`git add -N`). The spelldata hover shows an id's file in Go, JSON, TypeScript and Markdown
(`tools/spelldata/printer/lsp_evidence.go`). After you add files, restart the language server.

## Keeping this skill true

Where this skill and the code disagree, the code is right. Fix the skill in the same change. Re-derive the report and
build claims from the existing files' `Sources` and `Game build` lines. Re-derive the check's rules from
`.github/skills/check_evidence.sh`. After an edit run `make skills-check`, then `npm run skills:install`, and commit
the refreshed `skills-lock.json` with the change.
