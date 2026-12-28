package hunter

import (
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// A hunter without a pet has no Kill Command for Readiness to look at or to reset.
func TestReadinessWithoutPet(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc,
			Spec: &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{
				ClassOptions: &proto.HunterOptions{PetType: proto.HunterOptions_PetNone},
			}}},
			TalentsString: "--" + strings.Repeat("0", 22) + "1",
			Equipment:     &proto.EquipmentSpec{},
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{RandomSeed: 100},
	}, simsignals.CreateSignals())
	sim.Reset()
	hunter := sim.Raid.Parties[0].Players[0].(*Hunter)

	if hunter.Readiness.CanCast(sim, hunter.CurrentTarget) {
		t.Error("Readiness can be cast with nothing on cooldown")
	}
	hunter.RapidFire.CD.Use(sim)
	if !hunter.Readiness.CanCast(sim, hunter.CurrentTarget) {
		t.Fatal("Readiness cannot be cast with Rapid Fire on cooldown")
	}
	hunter.Readiness.Cast(sim, hunter.CurrentTarget)
	if !hunter.RapidFire.IsReady(sim) {
		t.Error("Readiness left Rapid Fire on cooldown")
	}
}
