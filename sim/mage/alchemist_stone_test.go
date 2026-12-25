package mage

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Spell 17619: "Increases the effect that healing and mana potions have on the wearer by 40%." In the logs a Super Mana
// Potion gives most players 1800 to 3000 mana and a few up to 4184, which is that range and 40% more.
func TestAlchemistStonesRaiseManaPotions(t *testing.T) {
	const superManaPotion int32 = 22832

	// The most one potion gives over many uses.
	mostMana := func(trinket int32, profession proto.Profession) float64 {
		gear := core.GetGearSet("../../ui/specs/mage/dps/gear_sets", "p1Arcane").GearSet
		gear.Items[proto.ItemSlot_ItemSlotTrinket1] = &proto.ItemSpec{Id: trinket}
		sim := core.NewSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(
				&proto.Player{
					Class:       proto.Class_ClassMage,
					Race:        proto.Race_RaceTroll,
					Profession1: profession,
					Equipment:   gear,
					Consumables: &proto.ConsumesSpec{Potions: []int32{superManaPotion}},
					Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{
						ClassOptions: &proto.MageOptions{DefaultMageArmor: proto.MageArmor_MageArmorMageArmor},
					}}},
				},
				nil, nil, nil,
			),
			Encounter:  &proto.Encounter{Duration: 180, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{RandomSeed: 100},
		}, simsignals.CreateSignals())
		sim.Reset()

		mage := sim.Raid.Parties[0].Players[0].GetCharacter()
		spent := mage.NewManaMetrics(core.ActionID{SpellID: 1})
		potion := mage.GetSpell(core.ActionID{ItemID: superManaPotion})
		most := 0.0
		for range 500 {
			mage.SpendMana(sim, mage.CurrentMana(), spent)
			potion.ApplyEffects(sim, mage.CurrentTarget, potion)
			most = max(most, mage.CurrentMana())
		}
		return most
	}
	check := func(name string, trinket int32, profession proto.Profession, want float64) {
		if got := mostMana(trinket, profession); got < 0.98*want || got > want {
			t.Errorf("with %s a Super Mana Potion gives up to %.0f mana, want %.0f", name, got, want)
		}
	}

	for _, stone := range core.AlchStoneItemIDs {
		check(core.GetItemByID(stone).Name, stone, proto.Profession_Alchemy, 4200)
	}
	check("Icon of the Silver Crescent", 29370, proto.Profession_Alchemy, 3000)
	check("a stone but no Alchemy", core.AlchStoneItemIDs[0], proto.Profession_Enchanting, 3000)
}
