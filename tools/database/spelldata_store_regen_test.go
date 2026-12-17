package database

import (
	"bytes"
	"database/sql"
	"io"
	"os"
	"testing"

	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/spelldata"
	"github.com/wowsims/tbc/tools/database/dbc"
)

// The committed store is what the generator renders from the committed inputs, with no database: a
// hand edit to spells_auto_gen.go or forms_auto_gen.go, or a generator change committed without a
// regeneration, fails here.
func TestSpellStoreRegeneratesFromItsInputs(t *testing.T) {
	progress = io.Discard
	t.Cleanup(func() { progress = os.Stderr })

	in, err := readStoreInputs("../../" + spellStoreInputsPath)
	if err != nil {
		t.Fatal(err)
	}

	store, err := renderStore(in)
	if err != nil {
		t.Fatal(err)
	}
	forms, err := renderFormsFile(in.Forms)
	if err != nil {
		t.Fatal(err)
	}
	for path, rendered := range map[string][]byte{spellStorePath: store, storeFormsPath: forms} {
		committed, err := os.ReadFile("../../" + path)
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(committed, rendered) {
			t.Errorf("%s is not what the generator renders from %s: regenerate with "+
				"`go run ./tools/database/gen_spelldata -classFiles=false`", path, spellStoreInputsPath)
		}
	}
}

// The store's tooltip range of every damage, heal and periodic effect of every rank a class ladder holds
// is the one DeriveRankAmount gives the class tables at level 70, the rule tools/database calibrated
// against the hand-written tables. Forever checks its store against its own rank tables instead.
//
// Skips when tools/database/wowsims.db is absent, which is why CI is unaffected.
func TestSpellStoreRangesMatchTheClassTables(t *testing.T) {
	DatabasePath = "wowsims.db"
	if _, err := os.Stat(DatabasePath); err != nil {
		t.Skipf("no client database at %s - run `make db` from a local WoW install to enable this gate", DatabasePath)
	}
	helper, err := NewDBHelper()
	if err != nil {
		t.Fatalf("opening %s: %v", DatabasePath, err)
	}
	defer helper.Close()

	compared := 0
	for _, class := range dbc.Classes {
		ladders, _, err := discoverLadders(helper.db, class)
		if err != nil {
			t.Fatal(err)
		}
		for _, ladder := range ladders {
			for _, id := range ladder.Ranks {
				compared += compareStoreRanges(t, helper.db, ladder.Name, id)
			}
		}
	}
	if compared == 0 {
		t.Fatal("no effect was compared")
	}
	t.Logf("%d effects compared", compared)
}

func compareStoreRanges(t *testing.T, db *sql.DB, family string, id int32) int {
	t.Helper()
	row := spelldata.Find(id)
	if row == spelldata.Nil {
		t.Errorf("%s: spell %d is a ladder rank the store does not carry", family, id)
		return 0
	}

	var spellLevel, maxLevel int32
	if err := scanOptional(db, `SELECT SpellLevel, MaxLevel FROM SpellLevels WHERE SpellID = ? AND DifficultyID = 0`,
		id, &spellLevel, &maxLevel); err != nil {
		t.Fatal(err)
	}
	if spellLevel == 0 {
		spellLevel = RankLevel
	}

	compared := 0
	for i := range row.Effects {
		e := &row.Effects[i]
		if e.DieSides < 1 || !(e.StatesADamageAmount() || IsPeriodicAura(dbc.EffectAuraType(e.Aura)) || e.Type == dbcenums.E_HEAL) {
			continue
		}
		min, max := DeriveRankAmount(RankEffect{BasePoints: int32(e.BasePoints), DieSides: e.DieSides, PointsPerLvl: e.PPL},
			spellLevel, maxLevel)
		if e.Min() != min || e.Max() != max {
			t.Errorf("%s spell %d effect %d: the store reads %v to %v, DeriveRankAmount %v to %v",
				family, id, i+1, e.Min(), e.Max(), min, max)
		}
		compared++
	}
	return compared
}
