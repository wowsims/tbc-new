package dps

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// An Alchemist's Stone names healing and mana potions only, so Mighty Rage Potion keeps its 45 to 75 rage.
func TestAlchemistStoneLeavesRagePotions(t *testing.T) {
	const mightyRagePotion int32 = 13442

	gear := annihilatorTestGear()
	gear.Items[proto.ItemSlot_ItemSlotFinger1] = &proto.ItemSpec{}
	gear.Items[proto.ItemSlot_ItemSlotTrinket1] = &proto.ItemSpec{Id: core.AlchStoneItemIDs[0]}
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:       proto.Class_ClassWarrior,
				Race:        proto.Race_RaceOrc,
				Profession1: proto.Profession_Alchemy,
				Equipment:   gear,
				Consumables: &proto.ConsumesSpec{Potions: []int32{mightyRagePotion}},
				Spec:        DefaultOptions,
				Rotation:    &proto.APLRotation{},
			},
			nil, nil, nil,
		),
		Encounter:  &proto.Encounter{Duration: 180, Targets: []*proto.Target{core.FreshDefaultTargetConfig()}},
		SimOptions: &proto.SimOptions{RandomSeed: 100},
	}, simsignals.CreateSignals())
	sim.Reset()

	warrior := sim.Raid.Parties[0].Players[0].GetCharacter()
	spent := warrior.NewRageMetrics(core.ActionID{SpellID: 1})
	potion := warrior.GetSpell(core.ActionID{ItemID: mightyRagePotion})
	most := 0.0
	for range 500 {
		warrior.SpendRage(sim, warrior.CurrentRage(), spent)
		potion.ApplyEffects(sim, warrior.CurrentTarget, potion)
		most = max(most, warrior.CurrentRage())
	}
	if most < 74 || most > 75 {
		t.Errorf("Mighty Rage Potion gives up to %.1f rage, want 75", most)
	}
}
