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

// Feral Instinct adds its 5% per point to the 30% of the form's passive (21178).
func TestFeralInstinctAddsToBearFormThreat(t *testing.T) {
	for talents, want := range map[string]float64{"": 1.3, "-001": 1.35, "-002": 1.4, "-003": 1.45} {
		if got := newBear(talents).PseudoStats.ThreatMultiplier; !core.WithinToleranceFloat64(want, got, 1e-9) {
			t.Errorf("talents %q: threat multiplier %v, want %v", talents, got, want)
		}
	}
}

// Logs list 284 mana, 12% of base mana, and the druid's mana drops by as much.
func TestBarkskinCost(t *testing.T) {
	if got := newBear("").Barkskin.Cost.GetCurrentCost(); got != 284 {
		t.Errorf("Barkskin costs %v mana, want 284", got)
	}
}
