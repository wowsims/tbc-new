package retribution

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

func newRetribution(talents string) (*core.Simulation, *RetributionPaladin) {
	suite := retributionSuite()
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(core.WithSpec(&proto.Player{
			Class:         suite.Class,
			Race:          suite.Race,
			TalentsString: talents,
			Equipment:     suite.GearSet.GearSet,
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, suite.SpecOptions.SpecOptions), nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(*RetributionPaladin)
}

// Seal of Light and Seal of Wisdom proc 15 times per minute: 1263 procs of 3019 landed swings in logs with weapons of
// 1.6 and 1.8 sec, where that gives 40% and 45%.
func TestSealOfLightAndWisdomProcPerMinute(t *testing.T) {
	for name, seal := range map[string]struct{ sealID, procID int32 }{
		"Seal of Light":  {27160, 27161},
		"Seal of Wisdom": {27166, 27167},
	} {
		sim, ret := newRetribution("")
		aura := ret.GetAuraByID(core.ActionID{SpellID: seal.sealID})
		aura.Activate(sim)
		proc := ret.GetSpell(core.ActionID{SpellID: seal.procID})

		const swings = 4000
		for range swings {
			aura.OnSpellHitDealt(aura, sim, ret.AutoAttacks.MHAuto(), &core.SpellResult{Target: ret.CurrentTarget, Outcome: core.OutcomeHit, Damage: 1})
		}
		for end := sim.CurrentTime + core.SpellBatchWindow; sim.CurrentTime <= end; {
			sim.Step()
		}
		casts := int32(0)
		for _, metrics := range proc.SpellMetrics {
			casts += metrics.Casts
		}
		got := float64(casts) / swings
		if want := 15 * ret.AutoAttacks.MH().SwingSpeed / 60; !core.WithinToleranceFloat64(want, got, 0.03) {
			t.Errorf("%s: %v procs per swing, want %v", name, got, want)
		}
	}
}
