# Traps outside the gates

Runs and numbers that differ for a known reason.

## Comparing runs

- **Seeds overlap.** Iteration i runs on `RandomSeed + i` (`sim/core/sim.go`), so runs on nearby seeds share most
  iterations. If runs must be independent, space their seeds by at least the iteration count.
- **The CLI drops unknown JSON fields** (`DiscardUnknown` in `cmd/wowsimcli/cmd/sim_request.go`), so a buff under the
  wrong group (`partyBuffs` for a `RaidBuffs` field) vanishes with no error. An enum value name the proto does not
  have goes the same way, and the sim runs without it.
- **UI and CLI tank numbers differ.**
    - A tank fixture may lack `inFrontOfTarget` (no dodge, parry or block).
    - The UI's fallback target in `ui/sim/raid/encounter.ts` carries BlockValue 54. The database targets
      (`sim/encounters/register_all.go`) carry none.

## Windows formatting checks

- With `core.autocrlf=true`, both a checkout and `git archive` can produce CRLF files from LF blobs. To check a
  candidate commit without rewriting unrelated working files, export it with `git -c core.autocrlf=false archive`.
  Copy the changed files into that snapshot with LF endings. Run the formatter there with the repository's
  dependencies available. Keep local generator and editor settings out of the snapshot.
