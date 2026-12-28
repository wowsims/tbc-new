package balance

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Every spell crit gives Nature's Grace, Moonfire's too: 667 of 675 lone ones in logs.
func TestNaturesGraceFromEverySpellCrit(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(moonkin("0000000000001"), nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()

	druid := sim.Raid.Parties[0].Players[0].(*BalanceDruid)
	grace := druid.GetAura("Nature's Grace")
	for name, spell := range map[string]*core.Spell{
		"Starfire": druid.Starfire[0].Spell,
		"Wrath":    druid.Wrath.Spell,
		"Moonfire": druid.Moonfire.Spell,
	} {
		for outcome, want := range map[core.HitOutcome]bool{core.OutcomeHit: false, core.OutcomeHit | core.OutcomeCrit: true} {
			grace.Deactivate(sim)
			druid.OnSpellHitDealt(sim, spell, &core.SpellResult{Target: druid.CurrentTarget, Outcome: outcome, Damage: 1})
			if got := grace.IsActive(); got != want {
				t.Errorf("%s, outcome %v: Nature's Grace %v, want %v", name, outcome, got, want)
			}
		}
	}
}
