---
name: wowsims-dependencies
description: 'Upgrade the toolchain and the libraries of WoWSims TBC: Node, Go, npm packages and Go modules. Use it for a version bump of any size, a framework or major upgrade, a Go or Node release, a package held back, a setup problem after a version change, and before touching package.json, package-lock.json, go.mod, .nvmrc or a version in a workflow.'
---

# Upgrading dependencies

A package can change what ships without a type error or a failing unit test, so a green unit run proves little. Upgrade one
group at a time and compare the build against `master`, not against what the tests happen to cover.

## Where a version lives

A toolchain bump changes all of these in one commit:

- **Node**: `.nvmrc`, `engines` and `volta` in `package.json`, `node-version` in `.github/workflows/`, `NODE_VERSION`
  in `Dockerfile`, `docs/installation.md`, `AGENTS.md`.
- **Go**: `go` and `toolchain` in `go.mod`, `go-version` in `.github/workflows/`, the `golang` images in `Dockerfile`,
  `docs/installation.md`, `AGENTS.md`.

Take the newest Node LTS from `https://nodejs.org/dist/index.json`, the entries with a codename in `lts`, and the
newest Go from `https://go.dev/dl/?mode=json`.

`tools/vscode-apl` and `tools/vscode-spelldata` run on VS Code's own Node and carry a committed build
(`.vscode/extensions/`), so they move with the VS Code version.

## Order

1. **See what is behind.** `npm outdated`, and `go list -m -u all` for the modules.
2. **Go toolchain and modules.** `make sim/core/proto/api.pb.go binary_dist/dist.go`, then `go get -u ./...` and
   `go mod tidy`. `go get -u` also raises `modernc.org/libc`. `modernc.org/sqlite` needs it at the exact version its
   own `go.mod` names (its package doc, "Fragile modernc.org/libc dependency"). So set it back to that version with
   `go get modernc.org/libc@<version>`. To print the version, run
   `go mod graph | grep '^modernc.org/sqlite@.* modernc.org/libc@'`. A new Go runs a stricter `go vet` inside
   `go test`, so a test package can stop building. Every class suite has to match its `.results` unchanged. A changed
   result is a behaviour change to explain.
3. **Node.** The worker build runs on Node's own type stripping. What that asks of the files it loads is at the top of
   `vite.build-workers.mts`. Vitest 5 turns `clearMocks` on, and `vitest.config.mts` turns it off again, with the
   reason beside it.
   After a Go release, run `go fix -diff -tags with_db ./sim/... ./cmd/... ./tools/...`. It lists what the Go
   modernizers would rewrite. Run `GOOS=js GOARCH=wasm go fix -diff ./sim/wasm/...` for the wasm entry point, which
   only that target builds. Apply the fixes with `-embedlit=false`, since `embedlit` turns
   `ActionID: core.ActionID{SpellID: X}` into `SpellID: X`. A rebase or a merge of `master` carries code `go fix`
   never saw, so repeat both runs after one.
4. **Patch and minor npm packages**, then each major on its own. Bump the packages in `dependencies` apart from those in
   `devDependencies`, so a failure names its group. Check a major is imported at all, since an unused package is
   removed. Read its deprecation notice, since `@types/*` of a package that ships its own types is a stub.
5. **Generated code.** Rerun `make ui/generated/proto/api.ts go-to-ts`. A diff under `ui/generated/` is a change to the
   shipped code.

## Proof

The gates in `AGENTS.md` and `wowsims-testing` run first, with `make skills-check`. When one fails, run it on a
checkout of `master` too. A checkout can fail tests there for reasons of its own, such as CRLF line ends on Windows.
Only a failure `master` does not have belongs to the upgrade.

An upgrade that touches a package the page ships also needs a browser comparison of two builds, `master` against the
branch. Build `dist` (`make dist/tbc/.dirstamp`) in a checkout of each and drive both with Playwright, installed outside
the repository:

- **Every tab of every spec page**, shot from both builds with animations off. Retake a shot that differs, to tell an
  unstable one from a changed one. Every changed shot needs an explanation. Antialiasing moves a few dozen pixels by a
  level or two.
- **A sim per spec**, twice on `master` and once on the branch. A sim seeds itself at random, so the branch's result is
  read against the gap between the two `master` runs. Wait for the sim to finish: a number shown while it runs is
  partial.

## Held back

| Package                   | Held at | What a newer version does                                                                            |
| ------------------------- | ------- | ---------------------------------------------------------------------------------------------------- |
| `@protobuf-ts/*`          | 2.9.x   | 2.11 builds a message on `this.messagePrototype`, so a `create` passed as a callback throws.         |
| `@tanstack/react-virtual` | 3.14.10 | 3.14.24 renders no rows in a virtual list under happy-dom (`ui/ui-kit/VirtualList`).                 |
| `highs`                   | 1.15.2  | A new version needs a new `ui/worker/highs.wasm`, so it goes through `make update-highs` on its own. |

A package leaves this table in a change of its own, with its code adapted and the proof above repeated.
