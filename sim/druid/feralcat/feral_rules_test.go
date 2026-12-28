package feralcat

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

func newCat(talents string) (*core.Simulation, *FeralDruid) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassDruid, Race: proto.Race_RaceTauren, Spec: DefaultSpecOptions,
			TalentsString: talents,
			Equipment:     core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p1_realistic_6p").GearSet,
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(*FeralDruid)
}

// Omen of Clarity rolls on hits that land: none of 2981 avoided ones in logs gave it.
func TestOmenOfClarityNeedsAHit(t *testing.T) {
	sim, cat := newCat("--00000001")
	for _, tc := range []struct {
		outcome core.HitOutcome
		want    bool
	}{{core.OutcomeMiss, false}, {core.OutcomeDodge, false}, {core.OutcomeHit, true}} {
		for range 1000 {
			cat.OnSpellHitDealt(sim, cat.AutoAttacks.MHAuto(), &core.SpellResult{Target: cat.CurrentTarget, Outcome: tc.outcome, Damage: 1})
		}
		for end := sim.CurrentTime + core.SpellBatchWindow; sim.CurrentTime <= end; {
			sim.Step()
		}
		if got := cat.ClearcastingAura.IsActive(); got != tc.want {
			t.Errorf("Clearcasting %v after 1000 white swings with outcome %v, want %v", got, tc.outcome, tc.want)
		}
	}
}

// The base damage of rank 7 (27008) is 24 plus 47 per combo point on each of 6 ticks.
func TestRipBaseDamagePerComboPoint(t *testing.T) {
	for i, want := range []float64{426, 708, 990, 1272, 1554} {
		points := int32(i + 1)
		sim, cat := newCat("")
		cat.AddComboPoints(sim, points, cat.NewComboPointMetrics(core.ActionID{SpellID: 1}))
		dot := cat.Rip.Dot(cat.CurrentTarget)
		dot.TakeSnapshot(sim)
		withAP := dot.SnapshotBaseDamage
		ap := cat.Rip.MeleeAttackPower(cat.CurrentTarget)
		if got := (withAP - 0.01*float64(min(points, 4))*ap) * 6; !core.WithinToleranceFloat64(want, got, 0.001) {
			t.Errorf("%d combo points: %v base damage, want %v", points, got, want)
		}
	}
}

// Improved Leader of the Pack heals for 2% of the health with one point, 4% with two.
func TestImprovedLeaderOfThePackHealsPerPoint(t *testing.T) {
	for talents, share := range map[string]float64{"-000000000000000001100": 0.02, "-000000000000000001200": 0.04} {
		sim, cat := newCat(talents)
		cat.RemoveHealth(sim, cat.CurrentHealth()/2)
		before := cat.CurrentHealth()
		cat.GetSpell(core.ActionID{SpellID: 34299}).Cast(sim, &cat.Unit)
		if got, want := cat.CurrentHealth()-before, share*cat.MaxHealth(); !core.WithinToleranceFloat64(want, got, 0.001) {
			t.Errorf("talents %s: healed %v, want %v", talents, got, want)
		}
	}
}

// Natural Perfection raises the crit chance of spells, not of melee attacks.
func TestNaturalPerfectionIsSpellCrit(t *testing.T) {
	_, without := newCat("")
	_, with := newCat("--000000000000000003")
	crit := func(cat *FeralDruid) float64 {
		return cat.Shred.PhysicalCritChance(cat.AttackTables[cat.CurrentTarget.UnitIndex])
	}
	if got, want := crit(with), crit(without); !core.WithinToleranceFloat64(want, got, 1e-9) {
		t.Errorf("Shred crits %v of its hits, want %v", got, want)
	}
	if got := with.GetStat(stats.SpellCritPercent) - without.GetStat(stats.SpellCritPercent); !core.WithinToleranceFloat64(3, got, 1e-9) {
		t.Errorf("%v%% more spell crit, want 3%%", got)
	}
}
