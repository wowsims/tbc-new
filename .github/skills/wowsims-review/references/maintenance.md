# Keeping wowsims-review true

| You changed…                                                                   | Update                                         |
| ------------------------------------------------------------------------------ | ---------------------------------------------- |
| what `go run ./tools/spelldata` prints, or `sim/core/spelldata/attributes.go`  | step 3's commands and the paragraph under them |
| the generated class tables, or `tools/database/overrides/spelldata.go`'s kinds | step 3                                         |
| a rule step 4 cites, or the evidence or ruling id it cites                     | that step 4 bullet                             |
| `simlnames`, the `siml` CLI or `sim/siml/testdata/`                            | step 6                                         |

Then run `sh .github/skills/check_paths.sh .github/skills/wowsims-review`.

After any edit to this skill, run `npm run skills:install` and commit the refreshed `skills-lock.json` with the
change. The agents read the installed copy, and the lockfile records the skill's hash.
