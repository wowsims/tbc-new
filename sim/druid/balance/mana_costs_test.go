package balance

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Logs list these costs, and the druid's mana drops by as much, out of 2370 base mana.
func TestManaCosts(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(moonkin("000000000000000001001"), nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()

	druid := sim.Raid.Parties[0].Players[0].(*BalanceDruid)
	for _, tc := range []struct {
		name    string
		spellID int32
		want    float64
	}{
		{"Force of Nature", 33831, 284},
	} {
		if got := druid.GetSpell(core.ActionID{SpellID: tc.spellID}).Cost.GetCurrentCost(); got != tc.want {
			t.Errorf("%s costs %v mana, want %v", tc.name, got, tc.want)
		}
	}
}
