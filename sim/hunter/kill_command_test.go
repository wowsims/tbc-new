package hunter

import (
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// The pet's Kill Command is a proc, and Frenzy can proc from procs, so its crits count.
func TestKillCommandCritGivesFrenzy(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc,
			Spec: &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{
				ClassOptions: &proto.HunterOptions{PetType: proto.HunterOptions_Ravager, PetUptime: 1},
			}}},
			TalentsString: strings.Repeat("0", 15) + "5",
			Equipment:     &proto.EquipmentSpec{},
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{RandomSeed: 100},
	}, simsignals.CreateSignals())
	sim.Reset()
	pet := sim.Raid.Parties[0].Players[0].(*Hunter).Pet
	pet.OnSpellHitDealt(sim, pet.KillCommand, &core.SpellResult{Target: pet.CurrentTarget, Outcome: core.OutcomeCrit, Damage: 100})
	for sim.CurrentTime < 100*time.Millisecond {
		sim.Step()
	}
	if !pet.KillCommand.Flags.Matches(core.SpellFlagProc) || !pet.GetAura("Frenzy Effect").IsActive() {
		t.Error("the pet has no Frenzy after a crit of its Kill Command, or that is no proc")
	}
}
