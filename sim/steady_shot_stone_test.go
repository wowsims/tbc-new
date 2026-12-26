//go:build with_db

package sim

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Steady Shot leaves out the main hand's stone also when a druid later in the party takes Windfury Totem away, so that
// the stone counts after all.
func TestSteadyShotIgnoresTheStoneUnderWindfury(t *testing.T) {
	const mace, bow, weightstone, steadyShotID = 28657, 28772, 28421, 34120
	damage := func(stone int32) (steadyShot, autoShot float64) {
		gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range gear {
			gear[i] = &proto.ItemSpec{}
		}
		gear[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: mace}
		gear[proto.ItemSlot_ItemSlotRanged] = &proto.ItemSpec{Id: bow}
		result := core.RunRaidSim(&proto.RaidSimRequest{
			Raid: &proto.Raid{Parties: []*proto.Party{{
				Players: []*proto.Player{
					{
						Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc,
						Spec:               &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{ClassOptions: &proto.HunterOptions{}}}},
						Equipment:          &proto.EquipmentSpec{Items: gear},
						Consumables:        &proto.ConsumesSpec{MhImbueId: stone},
						DistanceFromTarget: 20,
						Rotation: core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [
							{"action": {"castSpell": {"spellId": {"spellId": 34120}}}}
						]}`),
					},
					{
						Class: proto.Class_ClassDruid, Race: proto.Race_RaceTauren,
						Spec:      &proto.Player_FeralCatDruid{FeralCatDruid: &proto.FeralCatDruid{Options: &proto.FeralCatDruid_Options{ClassOptions: &proto.DruidOptions{}}}},
						Equipment: &proto.EquipmentSpec{}, Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
					},
				},
				Buffs: &proto.PartyBuffs{WindfuryTotem: proto.TristateEffect_TristateEffectRegular},
			}}},
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
		})
		if result.Error != nil {
			t.Fatal(result.Error.Message)
		}
		for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
			total := 0.0
			for _, target := range action.Targets {
				total += target.Damage
			}
			switch {
			case action.Id.GetSpellId() == steadyShotID:
				steadyShot += total
			case action.Id.GetOtherId() == proto.OtherAction_OtherActionShoot:
				autoShot += total
			}
		}
		return steadyShot, autoShot
	}

	steadyShot, autoShot := damage(0)
	steady, auto := damage(weightstone)
	if auto <= autoShot {
		t.Fatalf("the stone does not count: Auto Shot did %v with it and %v without", auto, autoShot)
	}
	if !core.WithinToleranceFloat64(steadyShot, steady, 1e-6) {
		t.Errorf("Steady Shot did %v, want %v as without the stone", steady, steadyShot)
	}
}
