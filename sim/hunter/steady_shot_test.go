package hunter

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// A scope raises Auto Shot and leaves Steady Shot alone.
func TestSteadyShotIgnoresScopes(t *testing.T) {
	const bow = 28772
	damage := func(scope int32) (steadyShot, autoShot float64) {
		gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range gear {
			gear[i] = &proto.ItemSpec{}
		}
		gear[proto.ItemSlot_ItemSlotRanged] = &proto.ItemSpec{Id: bow, Enchant: scope}
		result := core.RunRaidSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: DefaultOptions,
				Equipment:          &proto.EquipmentSpec{Items: gear},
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

	steadyShot, autoShot := damage(0)
	if steadyShot == 0 || autoShot == 0 {
		t.Fatalf("no shots: Steady Shot %v, Auto Shot %v", steadyShot, autoShot)
	}
	for name, scope := range map[string]int32{"Sniper Scope": 664, "Adamantite Scope": 2722, "Khorium Scope": 2723} {
		steady, auto := damage(scope)
		if !core.WithinToleranceFloat64(steadyShot, steady, 1e-6) {
			t.Errorf("%s: Steady Shot did %v, want %v as without a scope", name, steady, steadyShot)
		}
		if auto <= autoShot {
			t.Errorf("%s: Auto Shot did %v, want more than %v", name, auto, autoShot)
		}
	}
}
