# A partially written target (e.g. the two-step wasm gzip recipe killed mid-write) must
# not be treated as up to date on the next run.
.DELETE_ON_ERROR:

OUT_DIR := dist/tbc
# Windows won't launch an extensionless binary -- air just pops a file-association prompt.
BIN_EXT := $(shell go env GOEXE)
ASSETS_INPUT := $(shell find assets/ -type f)
ASSETS := $(patsubst assets/%,$(OUT_DIR)/assets/%,$(ASSETS_INPUT))
# Recursive wildcard function. Needs to be '=' instead of ':=' because of recursion.
rwildcard = $(foreach d,$(wildcard $(1:=/*)),$(call rwildcard,$d,$2) $(filter $(subst *,%,$2),$d))
GOROOT := $(shell go env GOROOT)
UI_SRC := $(shell find ui -name '*.ts' -o -name '*.tsx' -o -name '*.css' -o -name '*.html' -o -name '*.siml')
# The bundle names the commit it is built from (tools/vite/build_info.mts), so a commit or checkout rebuilds it: index
# changes on every commit and checkout, HEAD on a branch switch, and --git-dir names a worktree's own folder.
GIT_DIR := $(shell git rev-parse --git-dir 2>/dev/null)
AUTO_GEN_FILES_TS := ui/sim/player/classes/capabilities_auto_gen.ts ui/sim/bulk/constants_auto_gen.ts ui/sim/wasm/bulk_sim/constants_auto_gen.ts ui/sim/wasm/rounds_constants_auto_gen.ts
AUTO_GEN_FILES_TS += ui/sim/constants/mechanics_auto_gen.ts
AUTO_GEN_FILES_TS_DEPS := sim/core/base_stats.go sim/core/character_constants.go sim/core/bulk/candidates.go sim/core/bulk/ranking.go sim/core/rounds/rule.go tools/database/gen_character_constants_ts.go tools/database/gen_bulksim_constants.ts.go tools/database/gen_rounds_constants_ts.go sim/core/proto/api.pb.go
AUTO_GEN_FILES_TS_DEPS += sim/core/constants.go sim/core/base_stats_auto_gen.go tools/database/gen_mechanics_constants_ts.go

$(OUT_DIR)/.dirstamp: \
  $(OUT_DIR)/lib.wasm.gz \
  $(OUT_DIR)/siml_names.json \
  ui/generated/proto/api.ts \
  $(ASSETS) \
  $(OUT_DIR)/bundle/.dirstamp
	touch $@

$(OUT_DIR)/bundle/.dirstamp: \
  $(UI_SRC) \
  $(AUTO_GEN_FILES_TS) \
  vite.config.mts \
  vite.build-workers.mts \
  tools/vite/spec_pages.mts \
  tools/vite/siml.mts \
  tools/vite/build_info.mts \
  $(if $(GIT_DIR),$(GIT_DIR)/HEAD $(GIT_DIR)/index) \
  node_modules \
  tsconfig.json \
  ui/generated/proto/api.ts \
  sim/siml/names.json \
  sim/siml/forms.json
	node_modules/typescript/bin/tsc --noEmit
	node vite.build-workers.mts
	npx vite build
	touch $@

.PHONY: clean
clean:
	rm -rf ui/generated/proto/*.ts \
	  sim/core/proto/*.pb.go \
	  wowsimtbc$(BIN_EXT) \
	  bin/wowsimcli$(BIN_EXT) \
	  wowsimtbc-windows.exe \
	  wowsimtbc-amd64-darwin \
	  wowsimtbc-arm64-darwin \
	  wowsimtbc-amd64-linux \
	  dist \
	  binary_dist \
	  ui/generated/proto/*.ts \
	  node_modules
	find . -name "*.results.tmp" -type f -delete

ui/generated/proto/api.ts: proto/*.proto node_modules
	mkdir -p ui/generated/proto
	npx protoc --experimental_allow_proto3_optional --ts_opt generate_dependencies --ts_out ui/generated/proto --proto_path proto proto/api.proto
	npx protoc --ts_out ui/generated/proto --proto_path proto proto/test.proto
	npx protoc --ts_out ui/generated/proto --proto_path proto proto/ui.proto

# The SIML name table, generated from what the sim registers and the database. The build reads the committed table;
# make siml-names regenerates it. The generator keeps every name the committed table holds and adds the new ones, so
# commit the table with the change that adds them.
.PHONY: siml-names
siml-names: sim/core/proto/api.pb.go
	go run --tags=with_db ./sim/siml/cmd/simlnames -w

# wowsimcli with the database and the name table, which every siml command runs on.
bin/wowsimcli$(BIN_EXT): sim/core/proto/api.pb.go sim/siml/forms.json sim/siml/llm_head.txt sim/siml/names.json assets/database/db.bin assets/database/leftover_db.bin $(filter-out %_test.go,$(call rwildcard,sim,*.go) $(call rwildcard,cmd/wowsimcli,*.go) $(call rwildcard,tools/spelldata,*.go))
	go build --tags=with_db -o $@ ./cmd/wowsimcli

# Run before committing, and after a change to proto/apl.proto: refresh the SIML name table and the wowsims-siml
# skill, then check that the .siml files under ui/specs read and are canonical. TBC's presets are JSON, so with none
# there is nothing to check. When the skill changes, npm run skills:install records its hash in skills-lock.json,
# which is committed with it.
.PHONY: siml
siml: siml-names
	go run ./cmd/wowsimcli siml llm -o .github/skills/wowsims-siml/SKILL.md
	if find ui/specs -name '*.siml' | grep -q .; then go run --tags=with_db ./cmd/wowsimcli siml fmt -check ui/specs; fi

.PHONY: package.json

package.json:
# Checks if the system is FreeBSD and jq is installed. This is due to the need to switch out the vite package for rollup on FreeBSD.
ifeq ($(shell uname -s), FreeBSD)
	@if ! command -v jq > /dev/null; then \
		echo "jq is not installed. Please install jq to proceed."; \
		exit 1; \
	fi; \
	\
	echo "Checking and updating package.json for FreeBSD..."; \
	\
	if ! grep -q '"overrides"' package.json; then \
		jq '. + { "overrides": { "vite": { "rollup": "npm:@rollup/wasm-node@4.13.0" } } }' package.json > package.json.tmp && mv package.json.tmp package.json && npm install; \
	else \
		jq '.overrides += { "vite": { "rollup": "npm:@rollup/wasm-node@4.13.0" } }' package.json > package.json.tmp && mv package.json.tmp package.json && npm install; \
	fi
endif

package-lock.json:
	npm install

node_modules: package-lock.json
	npm ci

# Generic rule for hosting any class directory
.PHONY: host_%
host_%: $(OUT_DIR) node_modules $(AUTO_GEN_FILES_TS)
	npx http-server $(OUT_DIR)/..

.PHONY: wasm
wasm: $(OUT_DIR)/lib.wasm.gz

# Builds the generic .wasm, with all items included.
# Published gzipped: Cloudflare Pages caps files at 25 MiB.
# The main thread decompresses and compiles it once (see getSharedWasmModule in
# ui/sim/workers/worker_pool.ts) and shares the compiled module with every worker.
WASM_FEATURES := --enable-sign-ext --enable-nontrapping-float-to-int --enable-mutable-globals --enable-bulk-memory
$(OUT_DIR)/lib.wasm.gz: sim/wasm/* sim/core/proto/api.pb.go sim/siml/forms.json $(filter-out sim/core/items/all_items.go, $(call rwildcard,sim,*.go))
	@echo "Starting webassembly compile now..."
	@if GOOS=js GOARCH=wasm go build -ldflags "-w -s" -o ./$(OUT_DIR)/lib.wasm ./sim/wasm/; then \
		printf "\033[1;32mWASM compile successful.\033[0m\n"; \
	else \
		printf "\033[1;31mWASM COMPILE FAILED\033[0m\n"; \
		exit 1; \
	fi
	@if command -v wasm-opt >/dev/null 2>&1; then \
		echo "Optimizing wasm with wasm-opt..."; \
		wasm-opt -O3 $(WASM_FEATURES) $(OUT_DIR)/lib.wasm -o $(OUT_DIR)/lib.wasm.tmp && mv -f $(OUT_DIR)/lib.wasm.tmp $(OUT_DIR)/lib.wasm; \
	else \
		printf "\033[1;33mwasm-opt not found -- skipping optimization (install binaryen to enable).\033[0m\n"; \
	fi
	gzip -9 -f -n $(OUT_DIR)/lib.wasm

# The SIML name table, which the web server reads SIML with: it is built without the with_db tag, so it holds none.
$(OUT_DIR)/siml_names.json: sim/siml/names.json
	mkdir -p $(@D)
	cp $< $@

$(OUT_DIR)/assets/%: assets/%
	mkdir -p $(@D)
	cp $< $@
	rm -rf $(OUT_DIR)/assets/db_inputs


binary_dist/dist.go: sim/web/dist.go.tmpl
	mkdir -p binary_dist/tbc
	touch binary_dist/tbc/embedded
	cp sim/web/dist.go.tmpl binary_dist/dist.go

binary_dist: $(OUT_DIR)/.dirstamp
	rm -rf binary_dist
	mkdir -p binary_dist
	cp -r $(OUT_DIR) binary_dist/
	rm -f binary_dist/tbc/lib.wasm binary_dist/tbc/lib.wasm.gz
	rm -rf binary_dist/tbc/assets/db_inputs
	rm binary_dist/tbc/assets/database/db.bin
	rm binary_dist/tbc/assets/database/leftover_db.bin

# Rebuild the protobuf generated code.
.PHONY: proto
proto: sim/core/proto/api.pb.go ui/generated/proto/api.ts

# Builds the web server with the compiled client.
.PHONY: wowsimtbc
wowsimtbc: binary_dist devserver

.PHONY: devserver
devserver: sim/core/proto/api.pb.go sim/web/*.go binary_dist/dist.go $(OUT_DIR)/siml_names.json
	@echo "Starting server compile now..."
	@if go build -o wowsimtbc$(BIN_EXT) ./sim/web ; then \
		printf "\033[1;32mBuild Completed Successfully\033[0m\n"; \
	else \
		printf "\033[1;31mBUILD FAILED\033[0m\n"; \
		exit 1; \
	fi

.PHONY: air
air:
ifeq ($(WATCH), 1)
	@if ! command -v air; then \
		echo "Missing air dependency. Please run \`make setup\`"; \
		exit 1; \
	fi
endif

rundevserver: air devserver $(AUTO_GEN_FILES_TS)
ifeq ($(WATCH), 1)
	node vite.build-workers.mts & npx vite build -m development --watch &
	ulimit -n 10240 && air -tmp_dir "/tmp" -build.include_ext "go,proto" -build.args_bin "--usefs=true --launch=false" -build.bin "./wowsimtbc$(BIN_EXT)" -build.cmd "make devserver" -build.exclude_dir "assets,dist,node_modules,ui,tools"
else
	./wowsimtbc$(BIN_EXT) --usefs=true --launch=false --host=":3333"
endif

wowsimtbc-windows.exe: wowsimtbc
# go build only considers syso files when invoked without specifying .go files: https://github.com/golang/go/issues/16090
	cp ./assets/favicon_io/icon-windows_amd64.syso ./sim/web/icon-windows_amd64.syso
	cd ./sim/web/ && GOOS=windows GOARCH=amd64 GOAMD64=v2 go build -o wowsimtbc-windows.exe -ldflags="-X 'main.Version=$(VERSION)' -s -w"
	cd ./cmd/wowsimcli && GOOS=windows GOARCH=amd64 GOAMD64=v2 go build -o wowsimcli-windows.exe --tags=with_db -ldflags="-X 'main.Version=$(VERSION)' -s -w"
	rm ./sim/web/icon-windows_amd64.syso
	mv ./sim/web/wowsimtbc-windows.exe ./wowsimtbc-windows.exe
	mv ./cmd/wowsimcli/wowsimcli-windows.exe ./wowsimcli-windows.exe

release: wowsimtbc wowsimtbc-windows.exe
	GOOS=darwin GOARCH=amd64 GOAMD64=v2 go build -o wowsimtbc-amd64-darwin -ldflags="-X 'main.Version=$(VERSION)' -s -w" ./sim/web
	GOOS=darwin GOARCH=arm64 go build -o wowsimtbc-arm64-darwin -ldflags="-X 'main.Version=$(VERSION)' -s -w" ./sim/web
	GOOS=darwin GOARCH=arm64 go build -o wowsimcli-arm64-darwin --tags=with_db -ldflags="-X 'main.Version=$(VERSION)' -s -w" ./cmd/wowsimcli/cli_main.go
	GOOS=linux GOARCH=amd64 GOAMD64=v2 go build -o wowsimtbc-amd64-linux   -ldflags="-X 'main.Version=$(VERSION)' -s -w" ./sim/web
	GOOS=linux GOARCH=amd64 GOAMD64=v2 go build -o wowsimcli-amd64-linux --tags=with_db -ldflags="-X 'main.Version=$(VERSION)' -s -w" ./cmd/wowsimcli/cli_main.go
# Now compress into a zip because the files are getting large.
	zip wowsimtbc-windows.exe.zip wowsimtbc-windows.exe
	zip wowsimtbc-amd64-darwin.zip wowsimtbc-amd64-darwin
	zip wowsimtbc-arm64-darwin.zip wowsimtbc-arm64-darwin
	zip wowsimtbc-amd64-linux.zip wowsimtbc-amd64-linux
	zip wowsimcli-amd64-linux.zip wowsimcli-amd64-linux
	zip wowsimcli-arm64-darwin.zip wowsimcli-arm64-darwin
	zip wowsimcli-windows.exe.zip wowsimcli-windows.exe

sim/core/proto/api.pb.go: proto/*.proto
	@if go version -m "$$(command -v protoc-gen-go)" 2>/dev/null | grep -qE '^[[:space:]]+mod[[:space:]]+github\.com/golang/protobuf[[:space:]]'; then \
		echo "ERROR: your protoc-gen-go is the deprecated github.com/golang/protobuf plugin;"; \
		echo "it generates code that no longer builds against this repo's protobuf version."; \
		echo "Fix:  go install google.golang.org/protobuf/cmd/protoc-gen-go@latest"; \
		echo "then: rm -f sim/core/proto/*.pb.go && retry"; \
		exit 1; \
	fi
# Distro protoc packages (e.g. Ubuntu/WSL's protobuf-compiler) bundle a
# descriptor.proto whose go_package still points at the deprecated
# github.com/golang/protobuf path, which is no longer a dependency. Pin the
# mapping so common.proto's MessageOptions extension resolves to descriptorpb.
	protoc -I=./proto --experimental_allow_proto3_optional \
		--go_opt=Mgoogle/protobuf/descriptor.proto=google.golang.org/protobuf/types/descriptorpb \
		--go_out=./sim/core ./proto/*.proto

$(AUTO_GEN_FILES_TS): $(AUTO_GEN_FILES_TS_DEPS)
	go run ./tools/database/gen_db -gen=go-to-ts

.PHONY: go-to-ts
go-to-ts: $(AUTO_GEN_FILES_TS)

.PHONY: character-constants-ts
character-constants-ts: go-to-ts

# Only useful for building the lib on a host platform that matches the target platform
.PHONY: locallib
locallib: sim/core/proto/api.pb.go
	go build -buildmode=c-shared -o wowsimtbc.so --tags=with_db ./sim/lib/library.go

.PHONY: nixlib
nixlib: sim/core/proto/api.pb.go
	GOOS=linux GOARCH=amd64 GOAMD64=v2 go build -buildmode=c-shared -o wowsimtbc-linux.so --tags=with_db ./sim/lib/library.go

.PHONY: winlib
winlib: sim/core/proto/api.pb.go
	GOOS=windows GOARCH=amd64 GOAMD64=v2 CGO_ENABLED=1 CC=x86_64-w64-mingw32-gcc go build -buildmode=c-shared -o wowsimtbc-windows.dll --tags=with_db ./sim/lib/library.go

.PHONY: simdb
simdb: sim/core/items/all_items.go sim/core/proto/api.pb.go

CLIENTDATA_SETTINGS := $(shell realpath ./tools/database/generator-settings.json)
CLIENTDATAPTR_SETTINGS := $(shell realpath ./tools/database/ptr-generator-settings.json)
CLIENTDATA_OUTPUT   := $(shell realpath ./tools/database/wowsims.db)

# The spell store runs before and after gen_db: gen_db routes every consumable through the store compiled into it, and
# the store's gear roots are the items assets/database/db.json ships.
.PHONY: db
db:
	@echo "Extracting client data"
	go run ./tools/db2tool -s $(CLIENTDATA_SETTINGS) --output $(CLIENTDATA_OUTPUT)
	@echo "Regenerating the spell store"
	go run ./tools/database/gen_spelldata -classFiles=false
	@echo "Running DBC generation tool"
	go run tools/database/gen_db/*.go -outDir=./assets -gen=db
	@echo "Regenerating the spell store"
	go run ./tools/database/gen_spelldata -classFiles=false

.PHONY: ptrdb
ptrdb:
	@echo "Extracting client data"
	go run ./tools/db2tool -s $(CLIENTDATAPTR_SETTINGS) --output $(CLIENTDATA_OUTPUT)
	@echo "Regenerating the spell store"
	go run ./tools/database/gen_spelldata -classFiles=false
	@echo "Running DBC generation tool"
	go run tools/database/gen_db/*.go -outDir=./assets -gen=db
	@echo "Regenerating the spell store"
	go run ./tools/database/gen_spelldata -classFiles=false

# The spell store (sim/core/spelldata/spells_auto_gen.go, sim/core/dbcenums/forms_auto_gen.go and
# assets/db_inputs/spell_store_inputs.json) from tools/database/wowsims.db, without the class tables.
.PHONY: spellstore
spellstore:
	go run ./tools/database/gen_spelldata -classFiles=false

# Names the spell store files that are not what tools/database/gen_spelldata writes from
# tools/database/wowsims.db today, and writes nothing. Exits 1 with the paths when they have drifted.
.PHONY: spelldata-check
spelldata-check:
	go run ./tools/database/gen_spelldata -check

# The spell store's hover extension for VS Code, built from tools/vscode-spelldata into
# .vscode/extensions/wowsims-spelldata.
.PHONY: vscode-spelldata
vscode-spelldata:
	cd tools/vscode-spelldata && npm ci --no-audit --no-fund && npm run build

sim/core/items/all_items.go: $(call rwildcard,tools/database,*.go) $(call rwildcard,sim/core/proto,*.go)
	@test -f tools/database/wowsims.db || { \
		echo "ERROR: tools/database/wowsims.db is missing (gitignored, produced by 'make db')."; \
		echo "Run 'make db' to extract it from a local WoW install."; \
		exit 1; }
	@test -f tools/db2tool/listfile.csv || { \
		echo "tools/db2tool/listfile.csv is missing, downloading it..."; \
		curl -fL -o tools/db2tool/listfile.csv https://github.com/wowdev/wow-listfile/releases/latest/download/community-listfile.csv; }
	go run tools/database/gen_db/*.go -outDir=./assets -gen=db

# Syncs the HiGHS solver artifacts from the pinned npm `highs` package: copies its wasm to
# ui/worker/highs.wasm (which the Go backend go:embeds) and regenerates the minified-name map the
# wazero host looks its imports and exports up through. Run after changing the pinned version in
# package.json, and commit both outputs. TestHiGHSArtifactsMatchPinnedVersion fails if you don't.
.PHONY: update-highs
update-highs: node_modules
	go run ./tools/gen_highs

.PHONY: test
test: $(OUT_DIR)/lib.wasm.gz binary_dist/dist.go
	GOARCH=amd64 go test --tags=with_db ./sim/...

# The gates to run before a commit, cut to what the branch changes against origin/master; FULL=1 cuts nothing.
.PHONY: gates
gates:
	@bash tools/gates.sh

.PHONY: update-tests
update-tests:
	find . -name "*.results" -type f -delete
	find . -name "*.results.tmp" -exec bash -c 'cp "$$1" "$${1%.results.tmp}".results' _ {} \;

.PHONY: skills-check
skills-check:
	@fail=0; for d in .github/skills/*/; do sh .github/skills/check_paths.sh "$$d" || fail=1; done; \
		sh .github/skills/check_evidence.sh || fail=1; exit $$fail

.PHONY: fmt
fmt: tsfmt
	gofmt -w ./sim
	gofmt -w ./tools

.PHONY: tsfmt
tsfmt:
	npx oxfmt ui

# one time setup to install pre-commit hook for gofmt and npm install needed packages
setup:
	cp pre-commit .git/hooks
	chmod +x .git/hooks/pre-commit
	! command -v air && curl -sSfL https://raw.githubusercontent.com/cosmtrek/air/master/install.sh | sh -s -- -b $(shell go env GOPATH)/bin || true
	npm run skills:install

# Host a local server, for dev testing
.PHONY: host
host: air $(OUT_DIR)/.dirstamp node_modules $(AUTO_GEN_FILES_TS)
ifeq ($(WATCH), 1)
	ulimit -n 10240 && air -tmp_dir "/tmp" -build.include_ext "go,ts,js,html" -build.bin "npx" -build.args_bin "http-server $(OUT_DIR)/.." -build.cmd "make" -build.exclude_dir "dist,node_modules,tools"
else
	# Intentionally serve one level up, so the local site has 'tbc' as the first
	# directory just like github pages.
	npx http-server $(OUT_DIR)/..
endif

# GOGC makes the type checker vite starts, a Go program, collect sooner. A first check holds three times the memory of
# one with a .tsbuildinfo, so a checkout without it makes one before. The heap cap halves what vite holds.
# SIM_PORT is the port of the Go host the page sims on.
SIM_PORT ?= 3333
devmode: air devserver $(AUTO_GEN_FILES_TS)
ifeq ($(WATCH), 1)
	@[ "$(TYPECHECK)" = 0 ] || [ -f node_modules/.cache/tsconfig.tsbuildinfo ] || GOGC=25 node_modules/typescript/bin/tsc --noEmit --checkers 2 > /dev/null || true
	node vite.build-workers.mts & GOGC=25 NODE_OPTIONS="--max-old-space-size=512 $(NODE_OPTIONS)" npx vite serve --host &
	air -tmp_dir "/tmp" -build.include_ext "go,proto" -build.args_bin "--usefs=true --launch=false --wasm=false --host=localhost:$(SIM_PORT)" -build.bin "./wowsimtbc$(BIN_EXT)" -build.cmd "make devserver" -build.exclude_dir "assets,dist,node_modules,ui,tools"
else
	./wowsimtbc$(BIN_EXT) --usefs=true --launch=false --host=":$(SIM_PORT)"
endif

# `--watch` goes only when WATCH is set: util.parseArgs rejects `--watch=false` on a boolean option.
webworkers:
	node vite.build-workers.mts $(if $(WATCH),--watch,)

# The SIML extension: its panel bundles the site's APL model with the generated protos and tables and the root
# packages, and wowsimcli writes its grammar. The language server it starts, `wowsimcli siml lsp`, reads the name
# table at run time.
tools/vscode-apl/node_modules: tools/vscode-apl/package-lock.json
	cd tools/vscode-apl && npm ci --no-audit --no-fund
	touch $@

.PHONY: vscode-apl
vscode-apl: ui/generated/proto/api.ts $(AUTO_GEN_FILES_TS) sim/siml/names.json node_modules tools/vscode-apl/node_modules
	cd tools/vscode-apl && npm run build
	go run ./cmd/wowsimcli siml grammar -o .vscode/extensions/wowsims-apl/syntaxes/siml.tmLanguage.json

# The tree-sitter grammar of SIML, which the Zed extension (tools/zed-siml) colours with: regenerates the parser from
# grammar.js. `cd tools/tree-sitter-siml && npm run check` is its check.
tools/tree-sitter-siml/node_modules: tools/tree-sitter-siml/package-lock.json
	cd tools/tree-sitter-siml && npm ci --no-audit --no-fund
	touch $@

.PHONY: tree-sitter-siml
tree-sitter-siml: tools/tree-sitter-siml/node_modules
	cd tools/tree-sitter-siml && npm run generate
