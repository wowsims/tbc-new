package balance

import (
	"testing"
	"time"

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

// Wrath gives it as it launches: 179 of 181 crits in logs, against 2 as they land.
func TestWrathGivesNaturesGraceAtLaunch(t *testing.T) {
	for critChance, want := range map[float64]bool{-100: false, 100: true} {
		sim := core.NewSim(&proto.RaidSimRequest{
			Raid:       core.SinglePlayerRaidProto(moonkin("0000000000001"), nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
		}, simsignals.CreateSignals())
		sim.Reset()

		druid := sim.Raid.Parties[0].Players[0].(*BalanceDruid)
		druid.DistanceFromTarget = 30
		wrath := druid.Wrath.Spell
		wrath.BonusCritPercent, wrath.BonusHitPercent = critChance, 100
		landed := func() bool { return wrath.SpellMetrics[druid.CurrentTarget.UnitIndex].TotalDamage > 0 }

		wrath.Cast(sim, druid.CurrentTarget)
		for sim.CurrentTime < wrath.DefaultCast.CastTime+100*time.Millisecond {
			sim.Step()
		}
		grace := druid.GetAura("Nature's Grace")
		if got := grace.IsActive(); landed() || got != want {
			t.Errorf("%v%% crit, 0.1 sec after the launch: landed %v, Nature's Grace %v, want %v in flight", critChance, landed(), got, want)
		}
		launch := grace.ExpiresAt()
		for !landed() {
			sim.Step()
		}
		if got := grace.IsActive(); got != want || grace.ExpiresAt() != launch {
			t.Errorf("%v%% crit, landed: Nature's Grace %v until %v, want %v until %v", critChance, got, grace.ExpiresAt(), want, launch)
		}
	}
}
