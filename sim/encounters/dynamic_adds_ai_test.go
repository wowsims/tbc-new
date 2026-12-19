package encounters

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/common"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/warrior/dps"
	googleproto "google.golang.org/protobuf/proto"
)

func init() {
	dps.RegisterDpsWarrior()
	common.RegisterAllEffects()
}

// The add's readings follow the boss's schedule at the preset's inputs: spawn after 10 s, despawn 20 s later, respawn
// 10 s after that. The boss stays to the fight's end.
func TestDynamicAddsSchedule(t *testing.T) {
	player := &proto.Player{
		Name:          "Warrior",
		Race:          proto.Race_RaceOrc,
		Class:         proto.Class_ClassWarrior,
		Equipment:     &proto.EquipmentSpec{},
		TalentsString: "3500501130201-05050005505012050115",
		Spec: &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{
			ClassOptions: &proto.WarriorOptions{DefaultStance: proto.WarriorStance_WarriorStanceBerserker},
		}}},
		Rotation: &proto.APLRotation{},
	}
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
		Encounter: &proto.Encounter{
			Duration: 180,
			Targets: []*proto.Target{
				googleproto.Clone(core.GetPresetTargetWithID(dynamicBossID).Config).(*proto.Target),
				googleproto.Clone(core.GetPresetTargetWithID(dynamicAddID).Config).(*proto.Target),
			},
		},
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	boss, add := sim.Encounter.AllTargets[0], sim.Encounter.AllTargets[1]

	check := func(phase string, target *core.Target, wantUp bool, wantUntilActive, wantUntilDies time.Duration) {
		t.Helper()
		if target.IsEnabled() != wantUp {
			t.Fatalf("%s at %s: %s is enabled = %t, want %t", phase, sim.CurrentTime, target.Label, target.IsEnabled(), wantUp)
		}
		if got := target.NextActiveAt(sim) - sim.CurrentTime; got != wantUntilActive {
			t.Errorf("%s at %s: Time Until Target Active(%s) = %s, want %s", phase, sim.CurrentTime, target.Label, got, wantUntilActive)
		}
		if got := target.DiesAt(sim) - sim.CurrentTime; got != wantUntilDies {
			t.Errorf("%s at %s: Time Until Target Dies(%s) = %s, want %s", phase, sim.CurrentTime, target.Label, got, wantUntilDies)
		}
	}
	stepUntilAddIs := func(up bool) {
		for add.IsEnabled() != up && !sim.Step() {
		}
	}

	check("before the first spawn", add, false, 10*time.Second, 30*time.Second)

	stepUntilAddIs(true)
	if sim.CurrentTime != 10*time.Second {
		t.Fatalf("the add spawned at %s, want 10s", sim.CurrentTime)
	}
	check("at the spawn", add, true, 0, 20*time.Second)

	stepUntilAddIs(false)
	if sim.CurrentTime != 30*time.Second {
		t.Fatalf("the add despawned at %s, want 30s", sim.CurrentTime)
	}
	check("down awaiting the respawn", add, false, 10*time.Second, 30*time.Second)
	check("down awaiting the respawn", boss, true, 0, 150*time.Second)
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
