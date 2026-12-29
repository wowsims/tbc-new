package balance

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// The results list under Innervate what it adds to the mana regeneration, and under regeneration the rest. As
// regeneration it makes no threat.
func TestInnervateReportsItsMana(t *testing.T) {
	const intensity = "--000003" // 30% of the Spirit regeneration while casting.
	run := func(innervate bool) (gained, reported, threat float64) {
		player := moonkin(intensity)
		player.Equipment = core.GetGearSet("../../../ui/specs/druid/balance/gear_sets", "p1_a").GearSet
		sim := core.NewSim(&proto.RaidSimRequest{
			Raid:       core.SinglePlayerRaidProto(player, nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
		}, simsignals.CreateSignals())
		sim.Reset()

		druid := sim.Raid.Parties[0].Players[0].(*BalanceDruid)
		stepTo := func(end time.Duration) {
			for sim.CurrentTime < end {
				sim.Step()
			}
		}
		stepTo(time.Second)
		druid.PseudoStats.FiveSecondRuleRefreshTime = 11 * time.Second // Casting for the first half.
		druid.SpendMana(sim, druid.CurrentMana(), druid.NewManaMetrics(core.ActionID{SpellID: 1}))
		if innervate {
			druid.GetAuraByID(core.ActionID{SpellID: 29166}).Activate(sim)
		}
		stepTo(22 * time.Second)
		gained = druid.CurrentMana()
		sim.Cleanup()
		metrics := druid.GetMetricsProto()
		for _, resource := range metrics.Resources {
			if resource.Id.GetSpellId() == 29166 {
				reported += resource.ActualGain
			}
		}
		return gained, reported, metrics.Threat.Avg
	}

	base, _, baseThreat := run(false)
	gained, reported, threat := run(true)
	if want := gained - base; want < 1000 || !core.WithinToleranceFloat64(want, reported, 0.01) {
		t.Errorf("Innervate reports %.1f mana, want the %.1f it gave", reported, want)
	}
	if threat != baseThreat {
		t.Errorf("Innervate made %.1f threat, want none", threat-baseThreat)
	}
}
