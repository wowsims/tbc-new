package core

import (
	"maps"
	"slices"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

const versusMaceID, versusPlainMaceID int32 = 990950, 990951

// A two-hander with 81 attack power against Undead, as Seal of the Dawn states it, and a plain one.
func addVersusTestMaces() {
	mace := func(id int32, mobTypeStats []*proto.MobTypeStats) *proto.SimItem {
		return &proto.SimItem{
			Id:          id,
			Name:        "Test Versus Mace",
			Type:        proto.ItemType_ItemTypeWeapon,
			WeaponType:  proto.WeaponType_WeaponTypeMace,
			HandType:    proto.HandType_HandTypeTwoHand,
			WeaponSpeed: 3.5,
			ScalingOptions: map[int32]*proto.ScalingItemProperties{0: {WeaponDamageMin: 100, WeaponDamageMax: 150,
				MobTypeStats: mobTypeStats}},
		}
	}
	addToDatabase(&proto.SimDatabase{Items: []*proto.SimItem{
		mace(versusMaceID, []*proto.MobTypeStats{{
			MobTypes: []proto.MobType{proto.MobType_MobTypeUndead},
			Stats:    map[int32]float64{int32(stats.AttackPower): 81},
		}}),
		mace(versusPlainMaceID, nil),
	}})
}

func versusTestMainHand(id int32) []*proto.ItemSpec {
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotMainHand+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: id}
	return items
}

// A Troll warrior with the versus mace, Elixir of Demonslaying and the plain mace in the swap set.
func versusTestRaid() *proto.Raid {
	addVersusTestMaces()
	return SinglePlayerRaidProto(&proto.Player{
		Name:           "Versus Tester",
		Class:          proto.Class_ClassWarrior,
		Race:           proto.Race_RaceTroll,
		Buffs:          &proto.IndividualBuffs{},
		Spec:           &proto.Player_DpsWarrior{},
		Equipment:      &proto.EquipmentSpec{Items: versusTestMainHand(versusMaceID)},
		Consumables:    &proto.ConsumesSpec{BattleElixirId: 9224},
		EnableItemSwap: true,
		ItemSwap:       &proto.ItemSwap{Items: versusTestMainHand(versusPlainMaceID)},
		Rotation:       &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
	}, &proto.PartyBuffs{}, nil, nil)
}

func versusTestEncounter(mobType proto.MobType) *proto.Encounter {
	return &proto.Encounter{Targets: []*proto.Target{{Name: "target", Level: 73, MobType: mobType}}, Duration: 180}
}

// The sheet lists the bonuses against every mob type, the target's or not, each as the attack table
// against a target of that type holds it once the sim resets, and names each source.
func TestSheetListsBonusesAgainstEveryMobType(t *testing.T) {
	raid := versusTestRaid()
	playerStats := ComputeStats(&proto.ComputeStatsRequest{Raid: raid, Encounter: versusTestEncounter(proto.MobType_MobTypeMechanical)}).RaidStats.Parties[0].Players[0]

	elixir := stats.Stats{stats.AttackPower: 265, stats.RangedAttackPower: 265}
	want := map[proto.MobType]struct {
		stats  stats.Stats
		mult   float64
		source ActionID
	}{
		proto.MobType_MobTypeUndead: {stats.Stats{stats.AttackPower: 81}, 1, ActionID{ItemID: versusMaceID}},
		proto.MobType_MobTypeDemon:  {elixir, 1, ActionID{SpellID: 11406}},
		proto.MobType_MobTypeBeast:  {stats.Stats{}, 1.05, ActionID{SpellID: 20557}},
	}
	if len(playerStats.MobTypeBonuses) != len(want) {
		t.Fatalf("the sheet lists bonuses %v, want one entry each against Undead, Demons and Beasts", playerStats.MobTypeBonuses)
	}
	for _, bonus := range playerStats.MobTypeBonuses {
		w, ok := want[bonus.MobType]
		if !ok {
			t.Errorf("the sheet lists a bonus against %v", bonus.MobType)
			continue
		}
		if got := stats.FromProtoMap(bonus.Stats); got != w.stats || bonus.DamageMultiplier != w.mult || bonus.CritDamageMultiplier != w.mult {
			t.Errorf("the sheet lists %v x%v (crit x%v) against %v, want %v x%v", got, bonus.DamageMultiplier, bonus.CritDamageMultiplier, bonus.MobType, w.stats, w.mult)
		}
		if len(bonus.Sources) != 1 || ProtoToActionID(bonus.Sources[0].ActionId) != w.source {
			t.Errorf("the sheet credits %v against %v, want %v alone", bonus.Sources, bonus.MobType, w.source)
		}

		sim := NewSim(&proto.RaidSimRequest{SimOptions: &proto.SimOptions{RandomSeed: 1}, Raid: raid, Encounter: versusTestEncounter(bonus.MobType)}, simsignals.CreateSignals())
		sim.Reset()
		character := sim.Raid.Parties[0].Players[0].GetCharacter()
		table := character.AttackTables[character.CurrentTarget.UnitIndex]
		if table.VersusStats != w.stats || table.DamageDealtMultiplier != w.mult || table.CritMultiplier != w.mult {
			t.Errorf("against %v the attack table holds %v x%v (crit x%v), the sheet %v x%v", bonus.MobType, table.VersusStats, table.DamageDealtMultiplier, table.CritMultiplier, w.stats, w.mult)
		}
	}
}

// A swap takes the stats against a mob type off with the item, and a swap back puts them on again.
func TestItemSwapTradesTheItemsVersusStats(t *testing.T) {
	sim := NewSim(&proto.RaidSimRequest{SimOptions: &proto.SimOptions{RandomSeed: 1}, Raid: versusTestRaid(),
		Encounter: versusTestEncounter(proto.MobType_MobTypeUndead)}, simsignals.CreateSignals())
	sim.Reset()
	character := sim.Raid.Parties[0].Players[0].GetCharacter()
	table := character.AttackTables[character.CurrentTarget.UnitIndex]

	for _, c := range []struct {
		swapSet proto.APLActionItemSwap_SwapSet
		want    float64
	}{
		{proto.APLActionItemSwap_Main, 81},
		{proto.APLActionItemSwap_Swap1, 0},
		{proto.APLActionItemSwap_Main, 81},
	} {
		character.ItemSwap.SwapItems(sim, c.swapSet, false)
		if got := table.VersusStats[stats.AttackPower]; got != c.want {
			t.Errorf("after swapping to %v the attack power against Undead is %v, want %v", c.swapSet, got, c.want)
		}
	}
}

// Each source's share against a mob type is its own entry, named by its ActionID, in the order the sources
// were added. A share taken back off is left out, and a share that keeps one of its stats lists that one.
func TestSheetListsEachSourceOfAMobTypeBonus(t *testing.T) {
	sim := SetupFakeRageSim()
	character := sim.Raid.Parties[0].Players[0].GetCharacter()
	item, spell, removedItem, removedSpell := ActionID{ItemID: 990928}, ActionID{SpellID: 990929}, ActionID{ItemID: 990930}, ActionID{SpellID: 990931}
	demon := proto.MobType_MobTypeDemon
	character.AddMobTypeBonusStats(item, stats.Stats{stats.AttackPower: 10, stats.SpellDamage: 5}, demon)
	character.AddMobTypeBonusStats(removedItem, stats.Stats{stats.AttackPower: 7}, demon)
	character.MultiplyDamageVersus(spell, 1.1, demon)
	character.MultiplyCritDamageVersus(removedSpell, 1.2, demon)
	character.AddMobTypeBonusStats(removedItem, stats.Stats{stats.AttackPower: -7}, demon)
	character.MultiplyCritDamageVersus(removedSpell, 1/1.2, demon)
	character.AddMobTypeBonusStats(item, stats.Stats{stats.SpellDamage: -5}, demon)

	var sources []*proto.MobTypeBonusSource
	for _, bonus := range character.mobTypeBonusesProto() {
		if bonus.MobType == demon {
			sources = bonus.Sources
		}
	}
	if len(sources) != 2 {
		t.Fatalf("the sheet credits %v against Demons, want the item's and the spell's shares alone", sources)
	}
	if got := ProtoToActionID(sources[0].ActionId); got != item || stats.FromProtoMap(sources[0].Stats) != (stats.Stats{stats.AttackPower: 10}) ||
		sources[0].DamageMultiplier != 1 || sources[0].CritDamageMultiplier != 1 {
		t.Errorf("the first share is %v, want %v with 10 attack power alone", sources[0], item)
	}
	if got := ProtoToActionID(sources[1].ActionId); got != spell || len(sources[1].Stats) != 0 ||
		!WithinToleranceFloat64(sources[1].DamageMultiplier, 1.1, 1e-9) || sources[1].CritDamageMultiplier != 1 {
		t.Errorf("the second share is %v, want %v with a 1.1 damage multiplier alone", sources[1], spell)
	}
}

// An expiring buff lists each of its versus stats, also two against one mob type.
// A permanent or build-phase buff lists none.
func TestSheetListsAnExpiringBuffsVersusStats(t *testing.T) {
	undead := []proto.MobType{proto.MobType_MobTypeUndead}
	_, fw, _ := setupFakeRageRotationWith(func(character *Character) {
		buff := func(label string, duration time.Duration, phase CharacterBuildPhase, id int32) {
			aura := character.RegisterAura(Aura{Label: label, ActionID: ActionID{SpellID: id}, Duration: duration, BuildPhase: phase})
			aura.AttachMobTypeBonusStats(ActionID{SpellID: id}, stats.Stats{stats.AttackPower: 30}, undead...)
			aura.AttachMobTypeBonusStats(ActionID{SpellID: id}, stats.Stats{stats.RangedAttackPower: 30}, undead...)
		}
		buff("Test Versus Proc", 10*time.Second, CharacterBuildPhaseNone, 990940)
		buff("Test Versus Equip", NeverExpires, CharacterBuildPhaseNone, 990941)
		buff("Test Versus Elixir", time.Hour, CharacterBuildPhaseConsumes, 990942)
	})

	var listed []map[int32]float64
	for _, effect := range fw.versusEffectsProto() {
		if effect.Kind == proto.VersusEffectKind_VersusEffectKindStats {
			if source := ProtoToActionID(effect.Source); source != (ActionID{SpellID: 990940}) || !slices.Equal(effect.MobTypes, undead) {
				t.Errorf("the sheet lists stats of %v against %v, want only the expiring buff's against Undead", source, effect.MobTypes)
			}
			listed = append(listed, effect.Stats)
		}
	}
	want := []map[int32]float64{{int32(stats.AttackPower): 30}, {int32(stats.RangedAttackPower): 30}}
	if !slices.EqualFunc(listed, want, maps.Equal) {
		t.Errorf("the sheet lists %v, want %v", listed, want)
	}
}

// An item source is listed under the worn item's name and dropped when the item is not worn; the
// effects an unworn swap item or set bonus registers stay off the sheet.
func TestSheetListsOnlyTheWornItemsVersusEffects(t *testing.T) {
	sim := NewSim(&proto.RaidSimRequest{SimOptions: &proto.SimOptions{RandomSeed: 1}, Raid: versusTestRaid(),
		Encounter: versusTestEncounter(proto.MobType_MobTypeUndead)}, simsignals.CreateSignals())
	character := sim.Raid.Parties[0].Players[0].GetCharacter()
	undead := VersusBonus{Multiplier: 2, MobTypes: []proto.MobType{proto.MobType_MobTypeUndead}}
	character.RegisterVersus(ActionID{ItemID: versusMaceID}, proto.VersusEffectKind_VersusEffectKindDamage, undead)
	character.RegisterVersus(ActionID{ItemID: versusPlainMaceID}, proto.VersusEffectKind_VersusEffectKindDamage, undead)
	character.registerSwapOnly(func() {
		character.RegisterVersus(ActionID{SpellID: 990960}, proto.VersusEffectKind_VersusEffectKindDamage, undead)
	})

	effects := character.versusEffectsProto()
	if len(effects) != 1 || effects[0].ItemId != versusMaceID || effects[0].ItemName != "Test Versus Mace" || effects[0].Multiplier != 2 {
		t.Errorf("the sheet lists %v, want the worn mace's x2 alone", effects)
	}
}

// Blessed Wizard Oil on the main hand gives 60 spell damage against Undead, named by its spell 28898.
func TestBlessedWizardOilGivesSpellDamageAgainstUndead(t *testing.T) {
	raid := versusTestRaid()
	raid.Parties[0].Players[0].Consumables = &proto.ConsumesSpec{MhImbueId: 28898}
	playerStats := ComputeStats(&proto.ComputeStatsRequest{Raid: raid, Encounter: versusTestEncounter(proto.MobType_MobTypeMechanical)}).RaidStats.Parties[0].Players[0]

	for _, bonus := range playerStats.MobTypeBonuses {
		if bonus.MobType != proto.MobType_MobTypeUndead {
			continue
		}
		for _, source := range bonus.Sources {
			if ProtoToActionID(source.ActionId) == (ActionID{SpellID: 28898}) {
				if got := stats.FromProtoMap(source.Stats); got != (stats.Stats{stats.SpellDamage: 60}) {
					t.Errorf("the oil's share against Undead is %v, want 60 spell damage", got)
				}
				return
			}
		}
	}
	t.Errorf("the sheet lists %v, want the oil's share against Undead", playerStats.MobTypeBonuses)
}
