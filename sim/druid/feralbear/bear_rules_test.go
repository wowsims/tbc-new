package feralbear

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

func newBear(talents string) *GuardianDruid {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassDruid, Race: proto.Race_RaceTauren, Spec: DefaultSpecOptions,
			TalentsString: talents,
			Equipment:     &proto.EquipmentSpec{},
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim.Raid.Parties[0].Players[0].(*GuardianDruid)
}

// Logs list 284 mana, 12% of base mana, and the druid's mana drops by as much.
func TestBarkskinCost(t *testing.T) {
	if got := newBear("").Barkskin.Cost.GetCurrentCost(); got != 284 {
		t.Errorf("Barkskin costs %v mana, want 284", got)
	}
}
