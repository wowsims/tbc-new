package priest

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Misery lasts as long as the Dot that applies it, which it looks at a batch window after the hit. A Mind Flay
// interrupted within that window leaves no Dot.
func TestMiseryAfterInterruptedMindFlay(t *testing.T) {
	const mindFlay = 25387
	for _, interrupted := range []bool{false, true} {
		sim := core.NewSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassPriest, Race: proto.Race_RaceTroll,
				Spec: &proto.Player_DpsPriest{DpsPriest: &proto.DpsPriest{Options: &proto.DpsPriest_Options{
					ClassOptions: &proto.PriestOptions{},
				}}},
				TalentsString: defaultTalents,
				Equipment:     &proto.EquipmentSpec{},
				Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
			}, nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{RandomSeed: 100},
		}, simsignals.CreateSignals())
		sim.Reset()
		priest := sim.Raid.Parties[0].Players[0].GetCharacter()

		priest.GetSpell(core.ActionID{SpellID: mindFlay}).Cast(sim, priest.CurrentTarget)
		if !priest.IsChanneling() {
			t.Fatal("Mind Flay missed")
		}
		if interrupted {
			priest.Interrupt(sim)
		}
		for sim.CurrentTime < time.Second {
			sim.Step()
		}
		if got := priest.CurrentTarget.HasActiveAura("Misery"); got == interrupted {
			t.Errorf("interrupted %v: Misery active %v", interrupted, got)
		}
	}
}
