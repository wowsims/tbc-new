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

## Pull request previews

- Every same-repository pull request gets a Cloudflare Pages preview from `build-ui`.
    - `pull_request` runs the workflow as the merge commit holds it. So a stacked pull request whose head and base
      predate a workflow change runs the old one until master is merged into its head.
    - A run started before a secret existed sees it empty.
- A second pull request that carries another's commits and lands as a merge commit closes the original as merged. Then
  `preview_cleanup.yml` deletes its preview. A squash or rebase merge keeps it.
- A fork pull request's `pull_request` run carries no secrets, so `build-ui` uploads the `fork-preview-site` artifact.
  `preview_fork.yml` then deploys it on `workflow_run`, after a reviewer of the `fork-preview` environment approves.
    - `workflow_run` lists no pull requests for a fork. The job finds the open one by head owner and branch and
      requires its head to be the run's commit.
    - `workflow_run` runs the default branch's copy only. A workflow change reaches a fork pull request after it
      lands on master and the pull request gets a new run.
- `preview_cleanup.yml` runs on `pull_request_target`, so a fork's close carries the secrets. Actions policy 37360
  allows that event for the paths it lists. If a workflow's path is missing from it, the run ends as a
  `startup_failure` with no jobs.
