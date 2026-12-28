package hunter

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// A scope or a weapon stone raises Auto Shot and leaves Steady Shot alone, also when an item swap builds the bow anew.
func TestSteadyShotIgnoresScopesAndStones(t *testing.T) {
	const axe, bow = 28308, 28772
	damage := func(scope, stone int32, itemSwap bool) (steadyShot, autoShot float64) {
		gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range gear {
			gear[i] = &proto.ItemSpec{}
		}
		gear[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: axe}
		gear[proto.ItemSlot_ItemSlotRanged] = &proto.ItemSpec{Id: bow, Enchant: scope}
		result := core.RunRaidSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: DefaultOptions,
				Equipment:          &proto.EquipmentSpec{Items: gear},
				EnableItemSwap:     itemSwap,
				ItemSwap:           &proto.ItemSwap{Items: gear},
				Consumables:        &proto.ConsumesSpec{MhImbueId: stone},
				DistanceFromTarget: 20,
				Rotation: core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [
					{"action": {"castSpell": {"spellId": {"spellId": 34120}}}}
				]}`),
			}, nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 30, Targets: []*proto.Target{core.NewDefaultTarget()}},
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
			case action.Id.GetSpellId() == 34120:
				steadyShot += total
			case action.Id.GetOtherId() == proto.OtherAction_OtherActionShoot:
				autoShot += total
			}
		}
		return steadyShot, autoShot
	}

	for _, itemSwap := range []bool{false, true} {
		steadyShot, autoShot := damage(0, 0, itemSwap)
		if steadyShot == 0 || autoShot == 0 {
			t.Fatalf("no shots: Steady Shot %v, Auto Shot %v", steadyShot, autoShot)
		}
		for _, tc := range []struct {
			name         string
			scope, stone int32
		}{
			{"Sniper Scope", 664, 0},
			{"Adamantite Scope", 2722, 0},
			{"Khorium Scope", 2723, 0},
			{"Adamantite Weightstone", 0, 34340},
		} {
			steady, auto := damage(tc.scope, tc.stone, itemSwap)
			if !core.WithinToleranceFloat64(steadyShot, steady, 1e-6) {
				t.Errorf("%s, item swap %v: Steady Shot did %v, want %v as without it", tc.name, itemSwap, steady, steadyShot)
			}
			if auto <= autoShot {
				t.Errorf("%s, item swap %v: Auto Shot did %v, want more than %v", tc.name, itemSwap, auto, autoShot)
			}
		}
	}
}
