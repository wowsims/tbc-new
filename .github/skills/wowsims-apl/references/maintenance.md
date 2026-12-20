# Keeping wowsims-apl true

Re-derive a claim before repeating it:

- the files: `ls sim/core/apl_values_*.go sim/core/apl_actions_*.go`
- the validations: `grep -n 'ValidationMessage' sim/core/apl.go sim/core/apl_helpers.go sim/core/apl_actions_casting.go`
- the silent drops: `grep -n -A2 'default:' sim/core/apl_value.go sim/core/apl_action.go`, then
  `grep -n 'could not be resolved' sim/core/apl_action.go sim/core/apl.go sim/core/apl_values_operators.go`
- the constant folds: `grep -n 'func (rot \*APLRotation) newValue[A-Za-z]*IsKnown' sim/core/apl_values_*.go`
- the kind picker's lists: `grep -n 'IsCastable\|aplAuras' sim/core/unit.go`
- the major cooldowns: `grep -n -A6 'func (spell \*Spell) majorCooldownWaits' sim/core/apl_actions_casting.go`,
  `grep -n removeFromMajorCooldowns sim/core/apl.go`
- the preset loader: `grep -n -A11 'func GetAplRotation' sim/core/test_utils.go`
- the layouts: `ls -d ui/specs/*/*/apls ui/specs/*/*/builds`
- the cast-end pick: `grep -n -B4 'func (unit \*Unit) pickAtCastEnd' sim/core/gcd.go`,
  `grep -n -B4 'func (unit \*Unit) readLanding' sim/core/apl_values_aura.go`
- the reaction ranges: `grep -n 'reaction_time\|channel_clip_delay' proto/api.proto`,
  `grep -n -A6 'func suiteReactionTimes\|func suiteChannelClipDelays' sim/core/test_generators.go`
- the execute bands: `grep -n -A10 'message APLValueIsExecutePhase' proto/apl.proto`

| You changed…                                                           | Update                                                                 |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| the value or action switch, a constructor's nil path, `valueKinds`     | "Values and actions"                                                   |
| a lookup's warning, condition resolution, a warning in `apl.go`        | "What fails silently"                                                  |
| the preset loader, the preset layout                                   | "Presets"                                                              |
| `pickAtCastEnd`, `readLanding`, `Spell Is Casting`                     | "Timing"                                                               |
| `majorCooldownWaits`, `DoNextAction`, `looksThroughGCD`, the reactions | "Timing"                                                               |
| `shouldInterruptChannel`, `firstActionRecasts`, `withChannelEnded`     | "Timing"                                                               |
| `proto/apl.proto` or the `.vscode/settings.json` schema mapping        | `tools/APL.md`, then `make siml` and `siml llm` ("Values and actions") |

Then run the shared path check, `sh .github/skills/check_paths.sh .github/skills/wowsims-apl`.

After any edit to this skill, run `npm run skills:install` and commit the refreshed `skills-lock.json` with the change.
The agents read the installed copy, and the lockfile records the skill's hash.
