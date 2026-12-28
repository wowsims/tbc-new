package retribution

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Judgement of Light (27162) lacks Can Proc From Procs: a white hit heals, the hit Seal of Blood adds to it does not.
func TestJudgementOfLightIgnoresProcs(t *testing.T) {
	suite := retributionSuite()
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(core.WithSpec(&proto.Player{
			Class:         suite.Class,
			Race:          suite.Race,
			TalentsString: suite.Talents,
			Equipment:     suite.GearSet.GearSet,
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, suite.SpecOptions.SpecOptions), nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()

	ret := sim.Raid.Parties[0].Players[0].(*RetributionPaladin)
	ret.CurrentTarget.GetAura("Judgement of Light").Activate(sim)
	heals := func(spell *core.Spell) bool {
		ret.RemoveHealth(sim, ret.CurrentHealth()/2)
		before := ret.CurrentHealth()
		for range 20 {
			ret.CurrentTarget.OnSpellHitTaken(sim, spell, &core.SpellResult{Target: ret.CurrentTarget, Outcome: core.OutcomeHit, Damage: 1})
		}
		return ret.CurrentHealth() > before
	}
	if !heals(ret.AutoAttacks.MHAuto()) {
		t.Error("20 white hits did not heal")
	}
	if heals(ret.GetSpell(core.ActionID{SpellID: 31893})) {
		t.Error("the hits of Seal of Blood healed")
	}
}
