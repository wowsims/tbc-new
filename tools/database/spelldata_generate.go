package database

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/tools/database/dbc"
)

// The spell store's generator, TBC's take on Forever's gen_spelldata store half (8d9d574f44,
// tools/database/gen_spell_store.go and spelldata_write.go). Forever's generator also writes its
// class files from the store, keeps one spell data group per class with build and hotfix stamps,
// prices trait talents from curves and applies hand-kept overrides. TBC's class files stay on
// gen_spell_data.go, its talents state a spell per rank, and its override lists start empty, so this
// file reads the database, finds the roots, and writes the store, the forms and the captured inputs.

const (
	spellStorePath = "sim/core/spelldata/spells_auto_gen.go"
	storeFormsPath = "sim/core/dbcenums/forms_auto_gen.go"
	storeDBJSON    = "assets/database/db.json"
)

var progress io.Writer = os.Stderr

// Writes the store, the forms and the captured inputs from the game files database. Nothing is
// written unless both generated files build.
func GenerateSpellStore(helper *DBHelper) error {
	files, in, err := renderSpellStore(helper.db)
	if err != nil {
		return err
	}
	if err := buildStoreAgainst(files); err != nil {
		return err
	}
	for path, out := range files {
		if err := os.WriteFile(path, out, 0644); err != nil {
			return err
		}
	}
	return writeStoreInputs(in)
}

// The generated files and the captured inputs that differ from what the database gives today, and
// nothing written.
func CheckSpellStore(helper *DBHelper) ([]string, error) {
	files, in, err := renderSpellStore(helper.db)
	if err != nil {
		return nil, err
	}
	var stale []string
	for _, path := range slices.Sorted(func(yield func(string) bool) {
		for path := range files {
			if !yield(path) {
				return
			}
		}
	}) {
		committed, err := os.ReadFile(path)
		if err != nil || !bytes.Equal(committed, files[path]) {
			stale = append(stale, path)
		}
	}
	current, err := storeInputsAreCurrent(in)
	if err != nil {
		return nil, err
	}
	if !current {
		stale = append(stale, spellStoreInputsPath)
	}
	return stale, nil
}

func renderSpellStore(db *sql.DB) (map[string][]byte, *storeInputs, error) {
	in, err := loadStoreInputs(db)
	if err != nil {
		return nil, nil, err
	}
	store, err := renderStore(in)
	if err != nil {
		return nil, nil, err
	}
	forms, err := renderFormsFile(in.Forms)
	if err != nil {
		return nil, nil, err
	}
	return map[string][]byte{spellStorePath: store, storeFormsPath: forms}, in, nil
}

// The rows the store is built from, read from the database: the roots, every spell they reach, and
// the forms.
func loadStoreInputs(db *sql.DB) (*storeInputs, error) {
	tables, err := loadSpellTables(db)
	if err != nil {
		return nil, err
	}

	class, err := classRoots(db)
	if err != nil {
		return nil, err
	}
	gear, err := gearRoots(db)
	if err != nil {
		return nil, err
	}
	gear = namedIDs(tables, gear)

	roots := namedIDs(tables, class, gear)
	siblings, err := siblingSpells(db, roots)
	if err != nil {
		return nil, err
	}
	for _, id := range slices.Clone(roots) {
		roots = append(roots, siblings[id]...)
	}
	roots = namedIDs(tables, roots)

	rendered, err := withExtraIDs(tables, roots)
	if err != nil {
		return nil, err
	}
	ids := reachableSpells(tables, rendered)

	forms, err := loadShapeshiftForms(db)
	if err != nil {
		return nil, err
	}

	in := captureStoreInputs(tables, roots, ids)
	in.ItemRoots = gear
	in.Forms = forms
	return in, nil
}

// The rendered store, from captured inputs alone: the database run and the regeneration test both
// come through here.
func renderStore(in *storeInputs) ([]byte, error) {
	tables := in.tables()

	roots, err := withExtraIDs(tables, in.Roots)
	if err != nil {
		return nil, err
	}
	ids := reachableSpells(tables, roots)
	inStore := map[int32]bool{}
	for _, id := range ids {
		inStore[id] = true
	}

	effects := 0
	for _, id := range ids {
		effects += len(tables.Effects[id])
	}
	fmt.Fprintf(progress, "spelldata: %d roots, %d reachable spells, %d effects\n", len(roots), len(ids), effects)

	rows := make([]storeSpell, len(ids))
	for i, id := range ids {
		rows[i] = tables.row(id)
		applyTooltipHints(tables, &rows[i])
		if err := applyEnchantChance(tables, &rows[i]); err != nil {
			return nil, err
		}
		if err := applyRateOwed(&rows[i]); err != nil {
			return nil, err
		}
	}
	hand, err := storeHandTriggers(tables, inStore)
	if err != nil {
		return nil, err
	}
	return renderStoreFile(rows, hand, &storeEnumNamer{})
}

// The spells the class files are built from: every rank of every ladder gen_spell_data.go discovers,
// and every spell of a class, pet or racial skill line (SkillLine.CategoryID 7 and 9), which reaches
// the ranks a ladder leaves out as ambiguous and the talents.
func classRoots(db *sql.DB) ([]int32, error) {
	var roots []int32
	for _, class := range dbc.Classes {
		ladders, _, err := discoverLadders(db, class)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", dbc.ClassNameFromDBC(class), err)
		}
		for _, ladder := range ladders {
			for _, id := range ladder.Ranks {
				roots = append(roots, id)
			}
		}
	}
	err := eachRow(db, `
		SELECT DISTINCT a.Spell FROM SkillLineAbility a
		JOIN SkillLine l ON l.ID = a.SkillLine
		WHERE l.CategoryID IN (7, 9) AND a.Spell > 0
		UNION `+everyClassSpellQuery(), func(rows *sql.Rows) error {
		var id int32
		if err := rows.Scan(&id); err != nil {
			return err
		}
		roots = append(roots, id)
		return nil
	})
	return roots, err
}

// What assets/database/db.json ships, by id: the store roots at the spells of the gear the sim can
// equip, not at every item the game files hold.
type shippedDatabase struct {
	Items    []struct{ ID int32 }
	Gems     []struct{ ID int32 }
	Enchants []struct {
		EffectID int32
		SpellID  int32
	}
}

// Every spell the shipped items and gems and the catalogue's consumables cast, the spells of the shipped
// enchants, the gems' enchants and the consumables' temporary enchants, and the set bonuses of the sets
// a shipped item belongs to. The item tables (ItemEffect, ItemSet, ItemSparse's gem properties) are read
// for the shipped ids alone, so an item a newer client adds does not move the roots until db.json ships
// it. The consumables come from the game files instead: gen_db routes each through the store before
// db.json can ship it.
func gearRoots(db *sql.DB) ([]int32, error) {
	raw, err := os.ReadFile(storeDBJSON)
	if err != nil {
		return nil, err
	}
	var shipped shippedDatabase
	if err := json.Unmarshal(raw, &shipped); err != nil {
		return nil, fmt.Errorf("decoding %s: %w", storeDBJSON, err)
	}

	var items, gems, enchants []string
	var roots []int32
	for _, list := range [][]struct{ ID int32 }{shipped.Items, shipped.Gems} {
		for _, item := range list {
			items = append(items, strconv.Itoa(int(item.ID)))
		}
	}
	for _, gem := range shipped.Gems {
		gems = append(gems, strconv.Itoa(int(gem.ID)))
	}
	for _, enchant := range shipped.Enchants {
		enchants = append(enchants, strconv.Itoa(int(enchant.EffectID)))
		roots = append(roots, enchant.SpellID)
	}
	itemList, gemList, enchantList := strings.Join(items, ","), strings.Join(gems, ","), strings.Join(enchants, ",")

	for _, source := range []struct {
		name  string
		query string
	}{
		{"item effects", `SELECT DISTINCT SpellID FROM ItemEffect WHERE SpellID > 0 AND ParentItemID IN (` + itemList + `)`},
		{"consumable effects", consumableSpellQuery()},
		{"enchant effects", enchantSlotsCTE + fmt.Sprintf(`
			SELECT DISTINCT SpellID FROM slots WHERE Effect IN (%d, %d) AND SpellID > 0 AND (ID IN (%s)
				OR ID IN (SELECT g.Enchant_ID FROM GemProperties g JOIN ItemSparse s ON s.Gem_properties = g.ID WHERE s.ID IN (%s))
				OR ID IN (SELECT EffectMiscValue_0 FROM SpellEffect WHERE Effect = %d AND SpellID IN (%s)))`,
			dbc.ITEM_ENCHANTMENT_COMBAT_SPELL, dbc.ITEM_ENCHANTMENT_EQUIP_SPELL, enchantList, gemList,
			dbcenums.E_ENCHANT_ITEM_TEMPORARY, consumableSpellQuery())},
		{"set bonuses", `
			SELECT DISTINCT ss.SpellID FROM ItemSetSpell ss
			WHERE ss.SpellID > 0 AND ss.ItemSetID IN (
				SELECT s.ID FROM ItemSet s, json_each(s.ItemID) item WHERE item.value IN (` + itemList + `))`},
	} {
		if err := eachRow(db, source.query, func(rows *sql.Rows) error {
			var id int32
			if err := rows.Scan(&id); err != nil {
				return err
			}
			roots = append(roots, id)
			return nil
		}); err != nil {
			return nil, fmt.Errorf("%s: %w", source.name, err)
		}
	}
	return roots, nil
}

// The spells the consumable catalogue casts, by the predicate LoadAndWriteConsumables selects with.
func consumableSpellQuery() string {
	return `
		SELECT DISTINCT ie.SpellID FROM ItemEffect ie JOIN Item i ON i.ID = ie.ParentItemID JOIN ItemSparse s ON s.ID = i.ID
		WHERE ie.SpellID > 0 AND ((` + ConsumableItemFilter() + `) OR i.ID IN (` + joinIDs(catalogueConsumableIDs()) + `))`
}

// The auras through which an enchant's equip spell answers a hit: the proc triggers, the retaliation
// of a damage shield, and the dummy a server-side proc hangs off. Forever's dbc.EnchantProcAuras.
var enchantProcAuras = []dbcenums.EffectAuraType{
	dbcenums.A_PROC_TRIGGER_SPELL, dbcenums.A_PROC_TRIGGER_SPELL_WITH_VALUE, dbcenums.A_PROC_TRIGGER_SPELL_COPY,
	dbcenums.A_PROC_TRIGGER_DAMAGE, dbcenums.A_DAMAGE_SHIELD, dbcenums.A_DUMMY,
}

// A $<spellID><token> in a description: "$12880d" on Enrage, "$12976s1" on Last Stand.
var descriptionSpellRef = regexp.MustCompile(`\$(?:/\d+;)?(\d{4,7})[a-z]`)

func joinIDs(ids []int32) string {
	parts := make([]string, len(ids))
	for i, id := range ids {
		parts[i] = strconv.Itoa(int(id))
	}
	return strings.Join(parts, ", ")
}

// The value an effect states, as the store's Effect.BaseValue reads it: the base points plus the
// roll's mean.
func (e storeEffect) value() float64 {
	if e.DieSides <= 0 {
		return e.BasePoints
	}
	return e.BasePoints + float64(e.DieSides+1)/2
}

// Renders the enum values the store's rows state. A value the game files carry but dbcenums has not
// named keeps its number, marked, rather than failing the build.
type storeEnumNamer struct{}

func (n *storeEnumNamer) storeEffect(value dbcenums.SpellEffectType) string {
	return storeEnumName(dbcenums.Named(value))
}

func (n *storeEnumNamer) storeAura(value dbcenums.EffectAuraType) string {
	return storeEnumName(dbcenums.Named(value))
}

func storeEnumName(name string, named bool) string {
	if !named {
		number := strings.TrimSuffix(name[strings.LastIndex(name, "(")+1:], ")")
		return number + " /* unnamed */"
	}
	return "dbcenums." + name
}

// Builds the store and dbcenums packages with the rendered files in place of the committed ones, so
// a file that does not compile is never written: tools/database imports the store, so a broken one
// would stop the generator that fixes it.
func buildStoreAgainst(files map[string][]byte) error {
	staging, err := os.MkdirTemp("", "spellstore")
	if err != nil {
		return err
	}
	defer os.RemoveAll(staging)

	overlay := map[string]map[string]string{"Replace": {}}
	for path, out := range files {
		abs, err := filepath.Abs(path)
		if err != nil {
			return err
		}
		staged := filepath.Join(staging, filepath.Base(path))
		if err := os.WriteFile(staged, out, 0644); err != nil {
			return err
		}
		overlay["Replace"][abs] = staged
	}
	overlayJSON, err := json.Marshal(overlay)
	if err != nil {
		return err
	}
	overlayPath := filepath.Join(staging, "overlay.json")
	if err := os.WriteFile(overlayPath, overlayJSON, 0644); err != nil {
		return err
	}

	cmd := exec.Command("go", "build", "-overlay", overlayPath, "./sim/core/spelldata/", "./sim/core/dbcenums/")
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("the generated store does not build, so nothing is written:\n%s", out)
	}
	return nil
}
