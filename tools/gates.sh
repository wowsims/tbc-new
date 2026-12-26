#!/usr/bin/env bash
# The gates before a commit, one at a time, cut to what the branch changes against origin/master (`make gates`). A file
# that no rule below places runs every gate. CI runs every test in full on every push.
#
#   Go     the test packages that depend on a changed package, from `go list`, or that read a changed file; -short takes
#          a sample of the suites' three-block reruns (comparesResults in sim/core/test_suite.go)
#   vitest the test files that import a changed file, and those that read the tree from disk
#
# FULL=1 runs everything.
set -uo pipefail
[ "${BASH_VERSINFO[0]}" -ge 4 ] || { echo "make gates needs bash 4 or newer; this one is $BASH_VERSION"; exit 1; }
cd "$(dirname "$0")/.." || exit 1

export GOMAXPROCS=4
# Without it a build is cached under the checkout's path, so every worktree compiles the sim again.
export GOFLAGS="${GOFLAGS:-} -trimpath"
module=github.com/wowsims/tbc
logs=$(mktemp -d)

# One run at a time on this machine, whatever the checkout: two together starve each other until tests time out.
if command -v flock > /dev/null; then
	lock=/tmp/wowsims-gates-$(id -u).lock
	exec 9> "$lock"
	flock -n 9 || { echo "Waiting up to 30 minutes for the gates of another checkout: fuser $lock names the process"; flock -w 1800 9; } || exit 1
fi

failed=()
run() { # run NAME COMMAND...
	local name=$1 log=$logs/${1//[^a-z]/-}.log start=$SECONDS
	shift
	if nice -n 10 "$@" > "$log" 2>&1 9>&-; then
		printf 'ok    %-28s %4ds\n' "$name" $((SECONDS - start))
	else
		printf 'FAIL  %-28s %4ds  %s\n' "$name" $((SECONDS - start)) "$log"
		grep -vE '^ok |no test files' "$log" | tail -40
		failed+=("$name")
	fi
}

# What changed: committed, staged, unstaged and untracked, a rename as both its names.
base=$(git merge-base HEAD origin/master) || exit 1
mapfile -t changed < <({ git diff --name-only --no-renames "$base"; git ls-files --others --exclude-standard; } | sort -u)
full=${FULL:-}
packages=() # Go packages that changed: the tests of every package that depends on one run.
readers=()  # Go packages whose own tests alone read a changed file.
ci_only=()  # Files only a check of CI reads.
ui=         # "all" runs every vitest file, "related" those that import a changed one.
spelldata=
[ -n "$full" ] || [ ${#changed[@]} -gt 0 ] || echo "Nothing changed against origin/master"

go_package() { # The Go package a file belongs to: its folder, or the nearest one above that holds Go files.
	local dir=$1
	while dir=$(dirname "$dir") && [ "$dir" != . ]; do
		compgen -G "$dir/*.go" > /dev/null || continue
		case $1 in
			*_test.go | *.results | */testdata/*) readers+=("$dir") ;;
			*) packages+=("$dir") ;;
		esac
		return
	done
}
go_tests_with() { # The packages of the Go test files that hold a match, from git grep's arguments.
	readers+=($(git grep -l "$@" -- '*_test.go' | xargs -r -n1 dirname | sort -u))
}

# A test that reads a file of another folder names it, but for those that list a folder, which the rules below place.
[ ${#changed[@]} -gt 0 ] && go_tests_with -F -f <(printf '%s\n' "${changed[@]##*/}")

# The Go files that name an APL kind, which a UI test looks for, here or before the change: a deleted file and one that
# lost its last kind are in $base alone.
apl_kinds() { git grep -lE 'proto\.APL(Action|Value)_' "$@" -- 'sim/*.go' ':!*_test.go'; }
apl_go=$({ apl_kinds; apl_kinds "$base" | sed 's/^[^:]*://'; } | sort -u | tr '\n' ' ')

# The Go files the TypeScript constants are generated from, those a UI test reads, and what answers vite's .siml imports.
ui_go=" $(sed -n 's/^AUTO_GEN_FILES_TS_DEPS [:+]= //p' makefile | tr '\n' ' ')${apl_go}sim/core/buffs.go sim/core/spelldata/spells_auto_gen.go sim/core/stats/stats.go sim/encounters/dynamic_adds_ai.go cmd/wowsimcli/cmd/siml_serve.go "

for file in "${changed[@]}"; do
	[[ $ui_go == *" $file "* ]] && ui=all
	case $file in *_auto_gen.*) readers+=(tools/database) spelldata=1 ;; esac
	case $file in
		docs/evidence/* | docs/rulings/*) readers+=(tools/spelldata/printer) ;;
		*.md | docs/* | .github/* | .claude/* | skills-lock.json) ;;
		ui/specs/*/*.siml | ui/specs/*/*.json)
			class=${file#ui/specs/}
			go_tests_with -E "ui/specs(/${class%%/*}/|/\*|[^/])"
			ui=${ui:-related}
			# A .siml file also reads the files its use lines name, which vite does not list as imports.
			[[ $file == *.siml ]] && ui=all
			;;
		ui/sim/talents/*) readers+=(sim/siml/gen tools/database) ui=${ui:-related} ;;
		ui/*.go | ui/worker/highs.wasm) go_package "$file" ;;
		ui/styles/*) ui=all ;; # Tests read these as text, past the import graph.
		ui/*) ui=${ui:-related} ;;
		proto/*) packages+=(sim/core/proto) ui=all ;;
		assets/database/*) packages+=(assets/database) readers+=(tools/database) ui=all ;;
		assets/db_inputs/*) readers+=(tools/database) spelldata=1 ;;
		assets/* | schemas/* | .storybook/* | .oxlintrc.json | tools/vite/*) ui=all ;;
		sim/siml/testdata/*) readers+=(sim/siml cmd/wowsimcli/cmd) ui=all ;;
		sim/siml/*) go_package "$file"; ui=all ;;
		sim/wasm/* | *_js.go) go_package "$file"; ci_only+=("$file") ;;
		tools/database/*) go_package "$file"; spelldata=1 ;;
		tools/vscode-* | tools/tree-sitter-siml/* | tools/zed-siml/* | .vscode/*) ci_only+=("$file") ;;
		sim/* | cmd/* | tools/*/*) go_package "$file" ;;
		*) full=1 ;;
	esac
done

# The test packages of the patterns that a change reaches, under the given build tags.
affected() { # affected TAGS PATTERN...
	local tags=$1
	shift
	if [ -n "$full" ]; then
		go list -tags="$tags" "$@"
		return
	fi
	go list -tags="$tags" -test -f '{{.ImportPath}} {{join .Deps " "}}' "$@" |
		awk -v packages="${packages[*]}" -v readers="${readers[*]}" -v module="$module/" '
			BEGIN {
				n = split(packages, names, " "); for (i = 1; i <= n; i++) changed[module names[i]]
				n = split(readers, names, " "); for (i = 1; i <= n; i++) reads[module names[i]]
			}
			$1 ~ /\.test$/ {
				package = substr($1, 1, length($1) - 5)
				hit = package in changed || package in reads
				for (i = 2; i <= NF && !hit; i++) hit = $i in changed
				if (hit) print package
			}'
}
go_tests() { # go_tests NAME TAGS PATTERN...
	local name=$1 tags=$2 short=-short tests
	shift 2
	[ -n "$full" ] && short=
	if ! tests=$(affected "$tags" "$@"); then
		echo "FAIL  $name: go list cannot read the packages"
		failed+=("$name")
	elif [ -n "$tests" ]; then
		run "$name ($(wc -l <<< "$tests"))" env GOARCH=amd64 go test $short -vet=off -ldflags='-s -w' -tags="$tags" $tests
	fi
}

if [ -n "$full${packages[*]}${readers[*]}" ]; then
	run 'go sources' make sim/core/proto/api.pb.go binary_dist/dist.go
	run 'go vet' go vet -tags=with_db ./sim/... ./cmd/... ./tools/...
	go_tests 'go test' with_db ./sim/... ./cmd/... ./tools/spelldata/...
	go_tests 'go test, no database' '' ./sim/siml/... ./tools/database/... ./tools/tooltip/... ./tools/db2tool/... ./tools/lsplaunch/...
	# It compares the protos with origin/master through buf, which the test cache does not see.
	if [ -n "$full" ] || [[ " ${packages[*]} " == *" sim/core/proto "* ]]; then
		run 'proto versioning' go test -count=1 -tags=with_db -run '^TestProtoVersioning$' ./sim/core/
	fi
	# A name that means something else than on origin/master, which the tests of the table do not see.
	if [ -n "$full" ] || [[ " ${changed[*]} " == *" sim/siml/names.json "* ]]; then
		run 'siml names' go run ./sim/siml/cmd/simlnames -base "$base"
	fi
	[ -n "$full$spelldata" ] && [ -s tools/database/wowsims.db ] && run 'spelldata-check' make spelldata-check
fi

# A hash of everything the UI gates can read: the tree without the Go sim, but for the files of it named above, and what
# is generated.
ui_inputs() {
	local files
	files=$({
		git ls-files -z --cached --others --exclude-standard -- . ':!sim' ':!cmd' ':!docs' ':!.github' ':!*.md'
		git ls-files -z --cached --others --exclude-standard -- sim/siml $ui_go
		find ui/generated -type f -print0
	} | xargs -0 ls -d 2> /dev/null | sort -u)
	{ node -v; echo "$files"; git hash-object --stdin-paths <<< "$files"; } | git hash-object --stdin
}
green=node_modules/.cache/gates-ui.green # What ui_inputs gave at the last green run here, as go test caches a pass.

if [ -n "$full$ui" ]; then
	run 'ui sources' make ui/generated/proto/api.ts go-to-ts bin/wowsimcli
	inputs=$(ui_inputs)
	if [ -z "$full" ] && [ -n "$inputs" ] && [ "$inputs" = "$(cat "$green" 2> /dev/null)" ]; then
		echo "ok    ui gates                      (cached)"
	else
		reds=${#failed[@]}
		# For the first check of a checkout, which has no .tsbuildinfo yet: 1.8 GB instead of 2.5.
		run 'type-check' env GOGC=25 npm run type-check -- --checkers 2
		run 'lint' npm run lint
		run 'locales' npm run test:locales
		if [ -n "$full" ] || [ "$ui" = all ]; then
			run 'vitest' npm run test:unit
		else
			mapfile -t files < <(
				ls -d -- "${changed[@]}" 2> /dev/null | grep -E '^ui/.*\.(ts|tsx|css|json)$' # Without the deleted ones.
				git grep -lE "node:fs|testing/(tailwind/|repo_file|sim/real_database)" -- 'ui/*.test.ts' 'ui/*.test.tsx'
			)
			run 'vitest, affected' npx vitest related --run "${files[@]}"
		fi
		run 'storybook' env NODE_OPTIONS=--max-old-space-size=1024 npm run storybook:build
		[ ${#failed[@]} -eq "$reds" ] && echo "$inputs" > "$green"
	fi
fi

run 'format' npm run fmt
run 'skills' make skills-check

[ ${#ci_only[@]} -gt 0 ] && echo "Checked by CI alone: ${ci_only[*]}"
if [ ${#failed[@]} -gt 0 ]; then
	echo "RED: ${failed[*]}"
	exit 1
fi
rm -rf "$logs"
echo "GREEN${full:+, every gate in full}"
