package database

import (
	"fmt"
	"slices"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/tools/database/dbc"
	googleProto "google.golang.org/protobuf/proto"
)

// What says where an enchant comes from, by the id of an item that puts it on or teaches it. AllTheThings holds the
// trainers by spell too.
type ItemSourceInputs struct {
	Crafted      map[int][]*proto.CraftedSource
	Rep          map[int][]*proto.RepSource
	Atlas        *WowDatabase
	Questie      *WowDatabase
	AllTheThings *WowDatabase
}

// Sets each enchant's sources, without repeats, and its level. The sources are those of its own item and its recipes,
// then the trainers of the spells that put it on. An enchant none of them gives a source takes none. The level is the
// highest item level of those items.
func AddEnchantSources(enchants map[EnchantDBKey]*proto.UIEnchant, rows []dbc.Enchant, itemLevels map[int32]int32, inputs ItemSourceInputs) {
	rowByKey := make(map[EnchantDBKey]*dbc.Enchant, len(rows))
	for i := range rows {
		row := &rows[i]
		rowByKey[EnchantDBKey{EffectID: int32(row.EffectId), ItemID: int32(row.ItemId), SpellID: int32(row.SpellId), EffectName: row.Name}] = row
	}
	for key, enchant := range enchants {
		row := rowByKey[key]
		if row == nil {
			continue
		}
		var found []*proto.UIItemSource
		for _, itemID := range slices.Compact(append([]int32{enchant.ItemId}, row.RecipeItemIds...)) {
			found = append(found, inputs.itemSources(itemID)...)
			enchant.Lvl = max(enchant.Lvl, itemLevels[itemID])
		}
		for _, spellID := range row.ApplySpellIds {
			found = append(found, inputs.AllTheThings.Enchants[trainersKey(spellID)].GetSources()...)
		}
		var sources []*proto.UIItemSource
		for _, source := range found {
			if !slices.ContainsFunc(sources, func(seen *proto.UIItemSource) bool { return googleProto.Equal(seen, source) }) {
				sources = append(sources, source)
			}
		}
		enchant.Sources = sources
	}
}

// The key of the allthethings_db.json enchant that holds the trainers of spellID.
func trainersKey(spellID int32) EnchantDBKey {
	return EnchantToDBKey(&proto.UIEnchant{SpellId: spellID})
}

// One item's sources in the order an item in the database lists them.
func (inputs ItemSourceInputs) itemSources(itemID int32) []*proto.UIItemSource {
	var sources []*proto.UIItemSource
	for _, crafted := range inputs.Crafted[int(itemID)] {
		sources = append(sources, &proto.UIItemSource{Source: &proto.UIItemSource_Crafted{Crafted: crafted}})
	}
	for _, rep := range inputs.Rep[int(itemID)] {
		sources = append(sources, &proto.UIItemSource{Source: &proto.UIItemSource_Rep{Rep: rep}})
	}
	sources = append(sources, atlasLootSourcesBeside(sources, inputs.Atlas.Items[itemID].GetSources())...)
	sources = append(sources, inputs.Questie.Items[itemID].GetSources()...)
	if len(sources) == 0 {
		return inputs.AllTheThings.Items[itemID].GetSources()
	}
	return sources
}

// AtlasLoot's sources for an item that already holds existing from the game files, less the ones they repeat: the
// crafting spell both state, and a rep source of the faction the game files name.
func atlasLootSourcesBeside(existing, atlasLoot []*proto.UIItemSource) []*proto.UIItemSource {
	return core.FilterSlice(atlasLoot, func(source *proto.UIItemSource) bool {
		return !slices.ContainsFunc(existing, func(held *proto.UIItemSource) bool {
			if held.GetRep() != nil && source.GetRep() != nil {
				return held.GetRep().RepFactionId == source.GetRep().RepFactionId
			}
			return googleProto.Equal(held, source)
		})
	})
}

// The item level of every item an enchant spell is on.
func LoadEnchantItemLevels(dbHelper *DBHelper) (map[int32]int32, error) {
	rows, err := dbHelper.db.Query(`
		SELECT DISTINCT isp.ID, isp.ItemLevel FROM ItemSparse isp
			JOIN ItemEffect ie ON ie.ParentItemID = isp.ID
			JOIN SpellEffect se ON se.SpellID = ie.SpellID AND se.Effect = 53`)
	if err != nil {
		return nil, fmt.Errorf("querying enchant item levels: %w", err)
	}
	defer rows.Close()
	levels := map[int32]int32{}
	for rows.Next() {
		var id, level int32
		if err := rows.Scan(&id, &level); err != nil {
			return nil, fmt.Errorf("scanning enchant item levels: %w", err)
		}
		levels[id] = level
	}
	return levels, rows.Err()
}
