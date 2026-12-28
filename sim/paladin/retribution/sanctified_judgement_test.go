package retribution

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Sanctified Judgement returns 80% of the mana cost of the seal that was judged, also when another seal is
// already up as the judgement lands.
func TestSanctifiedJudgementReturnsTheJudgedSeal(t *testing.T) {
	const command, blood = 27170, 31892

	for _, c := range []struct {
		name          string
		first, second int32
		judgeFirst    bool // Judge before the second seal goes up, instead of within the twist.
	}{
		{"judged within a twist", command, blood, false},
		{"next seal right after the judgement", blood, command, true},
	} {
		t.Run(c.name, func(t *testing.T) {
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
			cast := func(spellID int32) *core.Spell {
				t.Helper()
				spell := ret.GetSpell(core.ActionID{SpellID: spellID})
				if !spell.Cast(sim, ret.CurrentTarget) {
					t.Fatalf("%s did not cast at %s", spell.ActionID, sim.CurrentTime)
				}
				return spell
			}
			stepTo := func(end time.Duration) {
				for sim.CurrentTime < end {
					sim.Step()
				}
			}

			judged := cast(c.first)
			stepTo(core.GCDDefault)

			before := ret.CurrentMana()
			var spent float64
			if c.judgeFirst {
				spent += cast(20271).CurCast.Cost
				spent += cast(c.second).CurCast.Cost
			} else {
				spent += cast(c.second).CurCast.Cost
				spent += cast(20271).CurCast.Cost
			}
			stepTo(sim.CurrentTime + core.SpellBatchWindow)

			if got, want := ret.CurrentMana()-before+spent, 0.8*judged.CurCast.Cost; !core.WithinToleranceFloat64(want, got, 0.001) {
				t.Errorf("returned %0.2f mana, want %0.2f, 80%% of the judged seal's %0.0f", got, want, judged.CurCast.Cost)
			}
		})
	}
}
