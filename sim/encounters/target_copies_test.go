package encounters

import (
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func fightWithACopy(target *proto.Target) *proto.RaidSimResult {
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
	raid := core.SinglePlayerRaidProto(warrior, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{})
	raid.Tanks = []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 0}}
	return core.RunRaidSim(&proto.RaidSimRequest{
		Raid:       raid,
		Encounter:  &proto.Encounter{Duration: 180, ExecuteProportion_20: 0.20, Targets: []*proto.Target{target, target}},
		SimOptions: &proto.SimOptions{RandomSeed: 1, Iterations: 20},
	})
}

// The target picker lets a player copy a boss, and each copy debuffs the same tank.
func TestPresetTargetsFoughtWithACopy(t *testing.T) {
	for _, encounter := range core.PresetEncounters {
		for _, preset := range encounter.Targets {
			t.Run(preset.Path, func(t *testing.T) {
				if result := fightWithACopy(preset.Target); result.Error != nil {
					t.Fatalf("the fight fails: %s", result.Error.Message)
				}
			})
		}
	}
}

// Each Hydross stacks marks that raise its own damage.
func TestACopyOfHydrossHasItsOwnMarks(t *testing.T) {
	for _, encounter := range core.PresetEncounters {
		if encounter.Path != "Serpent Shrine Cavern/Hydross the Unstable 25" {
			continue
		}
		targets := fightWithACopy(encounter.Targets[0].Target).EncounterMetrics.Targets
		if first, second := targets[0].Dps.Avg, targets[1].Dps.Avg; math.Abs(first-second) > 0.1*first {
			t.Errorf("Hydross deals %.0f DPS and the copy %.0f, want about the same", first, second)
		}
		return
	}
	t.Error("no Hydross among the preset encounters")
}
