package priest

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

func newTestPriest(race proto.Race) (*core.Simulation, *core.Character) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassPriest, Race: race,
			Spec: &proto.Player_DpsPriest{DpsPriest: &proto.DpsPriest{Options: &proto.DpsPriest_Options{
				ClassOptions: &proto.PriestOptions{},
			}}},
			TalentsString: defaultTalents,
			Equipment:     &proto.EquipmentSpec{},
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].GetCharacter()
}

// Shadowform's 15% (15473, A_MOD_DAMAGE_PERCENT_DONE) multiplies the damage that Darkness has raised.
func TestShadowformMultipliesDarkness(t *testing.T) {
	sim, priest := newTestPriest(proto.Race_RaceTroll)
	mindBlast := priest.GetSpell(core.ActionID{SpellID: 25375})
	multiplier := func() float64 {
		return mindBlast.AttackerDamageMultiplier(priest.AttackTables[priest.CurrentTarget.UnitIndex], false)
	}
	before := multiplier()
	priest.GetAura("Shadowform").Activate(sim)
	if got := multiplier() / before; !core.WithinToleranceFloat64(1.15, got, 0.0001) {
		t.Errorf("Shadowform multiplies Mind Blast's damage by %0.4f, want 1.15", got)
	}
}

// Devouring Plague (25467) ticks 8 times in its 24 sec, the first time after 3 sec.
func TestDevouringPlagueTicks(t *testing.T) {
	sim, priest := newTestPriest(proto.Race_RaceUndead)
	plague := priest.GetSpell(core.ActionID{SpellID: 25467})
	dot := plague.Dot(priest.CurrentTarget)
	ticks := func() int32 { return plague.SpellMetrics[priest.CurrentTarget.UnitIndex].Ticks }
	for !dot.IsActive() { // The cast can miss.
		plague.SkipCastAndApplyEffects(sim, priest.CurrentTarget)
	}
	if got := ticks(); got != 0 {
		t.Errorf("%d ticks at the cast, want none", got)
	}
	for sim.CurrentTime < 25*time.Second {
		sim.Step()
	}
	if got := ticks(); got != 8 {
		t.Errorf("%d ticks, want 8", got)
	}
}
