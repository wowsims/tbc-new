// Regenerates sim/<class>/spell_data_auto_gen.go and the spell store (sim/core/spelldata/spells_auto_gen.go,
// sim/core/dbcenums/forms_auto_gen.go and assets/db_inputs/spell_store_inputs.json) from the client database.
//
// Its own binary, not a mode of gen_db: gen_db imports the sim, so a stale generated file would stop
// the generator that fixes it from compiling.
//
//	go run ./tools/database/gen_spelldata
//	go run ./tools/database/gen_spelldata -classFiles=false   # the store alone
//	go run ./tools/database/gen_spelldata -store=false        # the class files alone
//	go run ./tools/database/gen_spelldata -check              # name the stale store files, write nothing
package main

import (
	"flag"
	"fmt"
	"log"
	"os"

	"github.com/wowsims/tbc/tools/database"
)

var dbPath = flag.String("dbPath", "./tools/database/wowsims.db", "Location of the wowsims.db file produced by tools/db2tool")
var classFiles = flag.Bool("classFiles", true, "Write sim/<class>/spell_data_auto_gen.go")
var store = flag.Bool("store", true, "Write the spell store, the forms and the store's captured inputs")
var check = flag.Bool("check", false, "Name the store files that are not what this generator writes, and write nothing")
var everyClassSpell = flag.Bool("everyClassSpell", false, "Root the store at every class spell the game files have as well, for an export with tools/spelldata -dump, not to commit")

func main() {
	flag.Parse()
	database.DatabasePath = *dbPath
	database.EveryClassSpell = *everyClassSpell

	helper, err := database.NewDBHelper()
	if err != nil {
		log.Fatalf("failed to open %s: %v", *dbPath, err)
	}
	defer helper.Close()

	if *check {
		stale, err := database.CheckSpellStore(helper)
		if err != nil {
			log.Fatalf("failed to generate the spell store: %v", err)
		}
		for _, path := range stale {
			fmt.Fprintln(os.Stderr, path)
		}
		if len(stale) > 0 {
			os.Exit(1)
		}
		return
	}

	if *classFiles {
		if err := database.GenerateSpellDataFiles(helper); err != nil {
			log.Fatalf("failed to generate spell data tables: %v", err)
		}
	}
	if *store {
		if err := database.GenerateSpellStore(helper); err != nil {
			log.Fatalf("failed to generate the spell store: %v", err)
		}
	}
}
