package protection

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Every application of Holy Vengeance deals the full 150 damage over 15 sec plus its spell power
// share, so a tick at N stacks is N times a tick at one stack.
func TestHolyVengeanceTickScalesWithStacks(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:         proto.Class_ClassPaladin,
				Race:          proto.Race_RaceBloodElf,
				TalentsString: DefaultProtectionTalents,
				Equipment:     core.GetGearSet("../../../ui/specs/paladin/protection/gear_sets", "p2").GearSet,
				Spec:          DefaultOptions,
			},
			nil, nil, nil,
		),
		Encounter: &proto.Encounter{
			Duration: 180,
			Targets:  []*proto.Target{core.NewDefaultTarget()},
		},
		SimOptions: &proto.SimOptions{RandomSeed: 100},
	}, simsignals.CreateSignals())
	sim.Reset()

	paladin := sim.Raid.Parties[0].Players[0].GetCharacter()
	dot := paladin.GetSpell(core.ActionID{SpellID: 31803}).Dot(sim.GetTargetUnitByIndex(0))

	dot.Apply(sim)
	dot.SetStacks(sim, 1)
	dot.TakeSnapshot(sim)
	oneStack := dot.SnapshotBaseDamage
	if oneStack <= 30 {
		t.Fatalf("one stack snapshots %0.3f, want more than the 30 base (the gear set has spell power)", oneStack)
	}

	for _, stacks := range []int32{2, 5} {
		dot.SetStacks(sim, stacks)
		dot.TakeSnapshot(sim)
		if want := oneStack * float64(stacks); !core.WithinToleranceFloat64(want, dot.SnapshotBaseDamage, 0.001) {
			t.Fatalf("%d stacks snapshot %0.3f, want %0.3f (%d x one stack)", stacks, dot.SnapshotBaseDamage, want, stacks)
		}
	}
}

// An application that lands is dealt like one that misses, so auras hear it and the log shows it.
func TestHolyVengeanceDealsLandedApplications(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:         proto.Class_ClassPaladin,
				Race:          proto.Race_RaceBloodElf,
				TalentsString: DefaultProtectionTalents,
				Equipment:     core.GetGearSet("../../../ui/specs/paladin/protection/gear_sets", "p2").GearSet,
				Spec:          DefaultOptions,
			},
			nil, nil, nil,
		),
		Encounter: &proto.Encounter{
			Duration: 180,
			Targets:  []*proto.Target{core.NewDefaultTarget()},
		},
		SimOptions: &proto.SimOptions{RandomSeed: 100},
	}, simsignals.CreateSignals())
	sim.Reset()

	target := sim.GetTargetUnitByIndex(0)
	spell := sim.Raid.Parties[0].Players[0].GetCharacter().GetSpell(core.ActionID{SpellID: 31803})
	dot := spell.Dot(target)
	landed := int32(0)
	dot.OnSpellHitTaken = func(_ *core.Aura, _ *core.Simulation, dealt *core.Spell, result *core.SpellResult) {
		if dealt == spell && result.Landed() {
			landed++
		}
	}

	for range 10 {
		spell.SkipCastAndApplyEffects(sim, target)
	}
	if hits := spell.SpellMetrics[target.UnitIndex].Hits; hits == 0 || landed != hits {
		t.Errorf("%d of %d landed applications dealt", landed, hits)
	}
}
