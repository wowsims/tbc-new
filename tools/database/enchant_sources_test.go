package database

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/tools"
	"github.com/wowsims/tbc/tools/database/dbc"
	googleProto "google.golang.org/protobuf/proto"
)

func trainerSource(npc int32, name string, zone int32, side proto.Faction, spell int32) *proto.UIItemSource {
	return &proto.UIItemSource{Source: &proto.UIItemSource_Trainer{Trainer: &proto.TrainerSource{NpcId: npc, NpcName: name, ZoneId: zone, Faction: side, SpellId: spell}}}
}

func TestAddEnchantSources(t *testing.T) {
	crafted := &proto.CraftedSource{Profession: proto.Profession_Leatherworking, SpellId: 2152}
	rep := &proto.RepSource{RepFactionId: proto.RepFaction_RepFactionLowerCity, RepLevel: proto.RepLevel_RepLevelHonored}
	atlasRep := &proto.UIItemSource{Source: &proto.UIItemSource_Rep{Rep: &proto.RepSource{RepFactionId: proto.RepFaction_RepFactionLowerCity}}}
	drop := dropSource(1, "", 2017, proto.DungeonDifficulty_DifficultyNormal)
	quest := questSource(5, "A Quest", 0, 0)
	world := dropSource(0, worldDropName, 0, 0)
	johan := trainerSource(18753, "Johan Barnes", 3483, proto.Faction_Alliance, 27899)

	inputs := ItemSourceInputs{
		Crafted:      map[int][]*proto.CraftedSource{10: {crafted}},
		Rep:          map[int][]*proto.RepSource{50: {rep}},
		Atlas:        NewWowDatabase(),
		Questie:      NewWowDatabase(),
		AllTheThings: NewWowDatabase(),
	}
	craftedSource := &proto.UIItemSource{Source: &proto.UIItemSource_Crafted{Crafted: crafted}}
	for _, held := range []struct {
		db      *WowDatabase
		item    int32
		sources []*proto.UIItemSource
	}{
		{inputs.Atlas, 10, []*proto.UIItemSource{craftedSource}},
		{inputs.Atlas, 50, []*proto.UIItemSource{atlasRep}},
		{inputs.Questie, 20, []*proto.UIItemSource{quest}},
		{inputs.AllTheThings, 20, []*proto.UIItemSource{world}},
		{inputs.AllTheThings, 60, []*proto.UIItemSource{drop}},
		{inputs.AllTheThings, 61, []*proto.UIItemSource{drop, world}},
	} {
		held.db.Items[held.item] = &proto.UIItem{Id: held.item, Sources: held.sources}
	}
	inputs.AllTheThings.Enchants[trainersKey(27899)] = &proto.UIEnchant{SpellId: 27899, Sources: []*proto.UIItemSource{johan}}
	levels := map[int32]int32{10: 65, 60: 70, 61: 75}

	for _, test := range []struct {
		name    string
		itemID  int32
		recipes []int32
		applied []int32
		want    []*proto.UIItemSource
		level   int32
	}{
		{name: "its own item, whose craft two sources state", itemID: 10, want: []*proto.UIItemSource{craftedSource}, level: 65},
		{name: "a formula", itemID: 60, recipes: []int32{60}, want: []*proto.UIItemSource{drop}, level: 70},
		{name: "a second formula adds what the first lacks and its level", itemID: 60, recipes: []int32{60, 61}, want: []*proto.UIItemSource{drop, world}, level: 75},
		{name: "the trainers of a spell that puts it on", applied: []int32{27899}, want: []*proto.UIItemSource{johan}},
		{name: "items before trainers", itemID: 10, applied: []int32{27899}, want: []*proto.UIItemSource{craftedSource, johan}, level: 65},
		{name: "the game files' rep stands in for AtlasLoot's", itemID: 50, want: []*proto.UIItemSource{{Source: &proto.UIItemSource_Rep{Rep: rep}}}},
		{name: "AllTheThings fills only an item with no source", itemID: 20, want: []*proto.UIItemSource{quest}},
		{name: "no source anywhere", itemID: 99, applied: []int32{1}},
	} {
		t.Run(test.name, func(t *testing.T) {
			row := dbc.Enchant{EffectId: 1, ItemId: int(test.itemID), Name: test.name, RecipeItemIds: test.recipes, ApplySpellIds: test.applied}
			enchant := &proto.UIEnchant{EffectId: 1, ItemId: test.itemID, Name: test.name}
			AddEnchantSources(map[EnchantDBKey]*proto.UIEnchant{EnchantToDBKey(enchant): enchant}, []dbc.Enchant{row}, levels, inputs)

			if want := (&proto.UIEnchant{EffectId: 1, ItemId: test.itemID, Name: test.name, Sources: test.want, Lvl: test.level}); !googleProto.Equal(enchant, want) {
				t.Errorf("got %v, want %v", enchant, want)
			}
		})
	}
}

// The gear picker names a source by its row in db.json, and an enchant nothing gives a source shows an empty cell.
func TestCommittedEnchantSources(t *testing.T) {
	db := ReadDatabaseFromJson(tools.ReadFile("../../assets/database/db.json"))
	// No formula teaches the spell of Enchant Weapon - Major Spirit, and AllTheThings lists the formula of Enchant Chest -
	// Exceptional Mana as never implemented.
	unsourced := map[int32]bool{1898: true, 2660: true}
	for _, enchant := range db.Enchants {
		if (len(enchant.Sources) == 0) != unsourced[enchant.EffectId] {
			t.Errorf("%s (%d) has %d sources", enchant.Name, enchant.EffectId, len(enchant.Sources))
		}
		for _, source := range enchant.Sources {
			if zone := max(source.GetTrainer().GetZoneId(), source.GetDrop().GetZoneId(), source.GetSoldBy().GetZoneId()); zone != 0 && db.Zones[zone].GetName() == "" {
				t.Errorf("%s (%d): db.json has no name for zone %d", enchant.Name, enchant.EffectId, zone)
			}
			if npc := source.GetDrop().GetNpcId(); npc != 0 && db.Npcs[npc].GetName() == "" {
				t.Errorf("%s (%d): db.json has no name for NPC %d", enchant.Name, enchant.EffectId, npc)
			}
		}
	}
}
