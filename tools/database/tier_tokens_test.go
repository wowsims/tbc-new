package database

import (
	"maps"
	"os"
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/tools"
	"github.com/wowsims/tbc/tools/database/dbc"
	"github.com/wowsims/tbc/tools/database/overrides"
	googleProto "google.golang.org/protobuf/proto"
)

// A token buys the pieces of its sets in its slot whose classes it covers. Each case adds one fault that stops the run.
func TestTierTokenPieces(t *testing.T) {
	const warrior, paladin, priest, mage = 1 << 0, 1 << 1, 1 << 4, 1 << 7
	chests := map[int32]proto.ItemType{10: proto.ItemType_ItemTypeChest, 11: proto.ItemType_ItemTypeChest}
	classes := map[int32]int32{10: paladin | priest, 11: mage}
	pieces := []tierSetPiece{
		{id: 101, allowableClass: paladin, inventoryType: dbc.INVTYPE_CHEST, itemSet: 900},
		{id: 102, allowableClass: priest, inventoryType: dbc.INVTYPE_ROBE, itemSet: 902},
		{id: 103, allowableClass: mage, inventoryType: dbc.INVTYPE_ROBE, itemSet: 900},
	}

	bought, err := tierTokenPieces(chests, classes, pieces)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(bought[10], []int32{101, 102}) || !slices.Equal(bought[11], []int32{103}) || len(bought) != 2 {
		t.Errorf("pieces = %v, want 10: [101 102], 11: [103]", bought)
	}

	for _, c := range []struct {
		name    string
		tokens  map[int32]proto.ItemType // added to chests
		classes map[int32]int32          // added to classes
		pieces  []tierSetPiece           // added to pieces
	}{
		{name: "a token buying two pieces of one set",
			pieces: []tierSetPiece{{id: 104, allowableClass: paladin, inventoryType: dbc.INVTYPE_CHEST, itemSet: 900}}},
		{name: "a piece no token buys",
			pieces: []tierSetPiece{{id: 106, allowableClass: paladin, inventoryType: dbc.INVTYPE_LEGS, itemSet: 900}}},
		{name: "a piece two tokens buy, token 12 buying warrior piece 107 too",
			tokens:  map[int32]proto.ItemType{12: proto.ItemType_ItemTypeChest},
			classes: map[int32]int32{12: paladin | warrior},
			pieces:  []tierSetPiece{{id: 107, allowableClass: warrior, inventoryType: dbc.INVTYPE_CHEST, itemSet: 900}}},
		{name: "a token that buys no piece",
			tokens:  map[int32]proto.ItemType{13: proto.ItemType_ItemTypeHead},
			classes: map[int32]int32{13: paladin}},
		{name: "a token the game files lack, alone in its slot with the classless piece 108",
			tokens: map[int32]proto.ItemType{14: proto.ItemType_ItemTypeFeet},
			pieces: []tierSetPiece{{id: 108, inventoryType: dbc.INVTYPE_FEET, itemSet: 900}}},
	} {
		tokens, caseClasses := maps.Clone(chests), maps.Clone(classes)
		maps.Copy(tokens, c.tokens)
		maps.Copy(caseClasses, c.classes)
		if _, err := tierTokenPieces(tokens, caseClasses, append(slices.Clone(pieces), c.pieces...)); err == nil {
			t.Errorf("%s: no error", c.name)
		}
	}
}

// A piece keeps its sources and takes its token's drops alone. A token with no drop and a missing piece stop the run.
func TestAddTierTokenDrops(t *testing.T) {
	drop := &proto.UIItemSource{Source: &proto.UIItemSource_Drop{Drop: &proto.DropSource{NpcId: 7, ZoneId: 3}}}
	crafted := &proto.UIItemSource{Source: &proto.UIItemSource_Crafted{Crafted: &proto.CraftedSource{SpellId: 5}}}
	atlas := NewWowDatabase()
	atlas.Items[50] = &proto.UIItem{Id: 50, Sources: []*proto.UIItemSource{drop, crafted}}
	atlas.Items[60] = &proto.UIItem{Id: 60, Sources: []*proto.UIItemSource{crafted}}
	db := NewWowDatabase()
	db.Items[51] = &proto.UIItem{Id: 51, Sources: []*proto.UIItemSource{crafted}}
	db.Items[52] = &proto.UIItem{Id: 52}

	if err := AddTierTokenDrops(db, atlas, map[int32][]int32{50: {51, 52}}); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(db.Items[51].Sources, []*proto.UIItemSource{crafted, drop}) || !slices.Equal(db.Items[52].Sources, []*proto.UIItemSource{drop}) {
		t.Errorf("sources = %v and %v, want the craft with the drop, and the drop", db.Items[51].Sources, db.Items[52].Sources)
	}
	if err := AddTierTokenDrops(db, atlas, map[int32][]int32{60: {51}}); err == nil {
		t.Error("a token with no drop: no error")
	}
	if err := AddTierTokenDrops(db, atlas, map[int32][]int32{50: {53}}); err == nil {
		t.Error("a piece the database lacks: no error")
	}
}

// Skips when tools/database/wowsims.db is absent.
func TestTierTokensBuyEveryTierPiece(t *testing.T) {
	DatabasePath = "wowsims.db"
	if _, err := os.Stat(DatabasePath); err != nil {
		t.Skipf("no game files database at %s", DatabasePath)
	}
	helper, err := NewDBHelper()
	if err != nil {
		t.Fatal(err)
	}
	defer helper.Close()
	tokenPieces, err := LoadTierTokenPieces(helper)
	if err != nil {
		t.Fatal(err)
	}
	pieces := 0
	for _, bought := range tokenPieces {
		pieces += len(bought)
	}
	if len(tokenPieces) != 54 || pieces != 306 {
		t.Errorf("%d tokens buy %d pieces, want 54 and 306", len(tokenPieces), pieces)
	}
}

// Each tier piece in db.json has one source, the drop AtlasLoot lists for a token of its tier and slot.
func TestCommittedTierPiecesDropWithTheirTokens(t *testing.T) {
	db := ReadDatabaseFromJson(tools.ReadFile("../../assets/database/db.json"))
	atlas := ReadDatabaseFromJson(tools.ReadFile("../../assets/db_inputs/atlasloot_db.json"))

	pieces := 0
	for _, tier := range overrides.Tiers {
		for _, item := range db.Items {
			if !slices.Contains(tier.Sets, item.SetId) {
				continue
			}
			pieces++
			fromToken := false
			for token, slot := range tier.Tokens {
				drops := atlas.Items[token].GetSources()
				fromToken = fromToken || slot == item.Type && len(item.Sources) == 1 && len(drops) == 1 && googleProto.Equal(item.Sources[0], drops[0])
			}
			if !fromToken {
				t.Errorf("item %d %s has sources %v, want its token's drop; run gen_db -gen=db", item.Id, item.Name, item.Sources)
			}
		}
	}
	if pieces != 306 {
		t.Errorf("%d tier pieces, want 306", pieces)
	}
}
