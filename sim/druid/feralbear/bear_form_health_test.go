package feralbear

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Leaving Dire Bear Form keeps the share of health, and books what that takes under the form, not as damage taken.
func TestLeavingBearFormTakesNoDamage(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class:         proto.Class_ClassDruid,
			Race:          proto.Race_RaceTauren,
			TalentsString: DefaultTalents,
			Equipment:     core.GetGearSet("../../../ui/specs/druid/feralbear/gear_sets", "p1").GearSet,
			Spec:          DefaultSpecOptions,
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.FreshDefaultTargetConfig()}},
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	bear := sim.Raid.Parties[0].Players[0].(*GuardianDruid)

	health, rage := bear.CurrentHealth(), bear.CurrentRage()
	bear.BearFormAura.Deactivate(sim)
	taken := health - bear.CurrentHealth()
	if taken <= 0 {
		t.Fatalf("leaving the form took %v health", taken)
	}
	if bear.CurrentRage() != rage {
		t.Errorf("rage went from %v to %v", rage, bear.CurrentRage())
	}
	if events := bear.DamageTakenHealthMetrics.Events; events != 0 {
		t.Errorf("damage taken counted %d health events, want none", events)
	}
}
