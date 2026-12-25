package encounters

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// The target picker lets a player copy a boss, and each copy debuffs the same tank.
func TestPresetTargetsFoughtWithACopy(t *testing.T) {
	warrior := &proto.Player{
		Name:      "Warrior",
		Race:      proto.Race_RaceOrc,
		Class:     proto.Class_ClassWarrior,
		Equipment: &proto.EquipmentSpec{},
		Spec: &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{
			ClassOptions: &proto.WarriorOptions{},
		}}},
		Rotation: &proto.APLRotation{},
	}
	for _, encounter := range core.PresetEncounters {
		for _, preset := range encounter.Targets {
			t.Run(preset.Path, func(t *testing.T) {
				raid := core.SinglePlayerRaidProto(warrior, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{})
				raid.Tanks = []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 0}}
				result := core.RunRaidSim(&proto.RaidSimRequest{
					Raid:       raid,
					Encounter:  &proto.Encounter{Duration: 180, ExecuteProportion_20: 0.20, Targets: []*proto.Target{preset.Target, preset.Target}},
					SimOptions: &proto.SimOptions{RandomSeed: 1, Iterations: 5},
				})
				if result.Error != nil {
					t.Fatalf("the fight fails: %s", result.Error.Message)
				}
			})
		}
	}
}
