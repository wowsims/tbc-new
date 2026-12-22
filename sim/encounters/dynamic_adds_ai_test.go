package encounters

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/warrior/dps"
)

func init() {
	dps.RegisterDpsWarrior()
}

// The Dynamic Adds targets can be picked one by one, or next to targets without an AI.
func TestDynamicAddsTargetMixes(t *testing.T) {
	const boss, add, plain = "Default/Dynamic Boss", "Default/Dynamic Add", "Default/Raid Target"

	for _, paths := range [][]string{{add}, {boss}, {boss, add, plain}} {
		targets := make([]*proto.Target, len(paths))
		for i, path := range paths {
			targets[i] = core.GetPresetTargetWithPath(path).Config
		}

		raid := core.SinglePlayerRaidProto(
			&proto.Player{
				Class:     proto.Class_ClassWarrior,
				Race:      proto.Race_RaceOrc,
				Equipment: &proto.EquipmentSpec{},
				Rotation:  &proto.APLRotation{},
				Spec:      &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}},
			},
			nil, nil, nil,
		)
		raid.Tanks = []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 0}}

		// IsTest is left off so that a panic comes back as the result's error. The fight is long enough for the adds to
		// spawn, despawn and spawn again.
		result := core.RunRaidSim(&proto.RaidSimRequest{
			Raid:       raid,
			Encounter:  &proto.Encounter{Duration: 60, Targets: targets},
			SimOptions: &proto.SimOptions{Iterations: 2, RandomSeed: 101},
		})
		if result.Error != nil {
			t.Errorf("%v: the sim failed: %s", paths, result.Error.Message)
		}
	}
}
