package hunter

import (
	"math"
	"slices"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

// Aspect of the Viper restores its mana in one lump every 5 s from its application, the whole 5 s amount at the
// mana of the lump's own instant (EV-0031).
func TestAspectOfTheViperLumpsEveryFiveSeconds(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: DefaultOptions,
			Equipment: &proto.EquipmentSpec{}}, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
		Encounter:  core.MakeSingleTargetEncounter(0),
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	hunter := sim.Raid.Parties[0].Players[0].(HunterAgent).GetHunter()
	metrics := hunter.AspectOfTheViper.Cost.ResourceCostImpl.(*core.ManaCost).ResourceMetrics

	hunter.MultiplyManaRegenSpeed(sim, 0) // No regen ticks, so the mana moves only with the lumps.
	hunter.SpendMana(sim, hunter.MaxMana()*0.6, hunter.NewManaMetrics(core.ActionID{SpellID: 910900}))
	hunter.AspectOfTheViperAura.Activate(sim)
	appliedAt := sim.CurrentTime

	var lumpsAt []time.Duration
	for sim.CurrentTime <= appliedAt+21*time.Second {
		events, manaBefore := metrics.Events, hunter.CurrentMana()
		if sim.Step() {
			break
		}
		if metrics.Events == events {
			continue
		}
		lumpsAt = append(lumpsAt, sim.CurrentTime-appliedAt)
		scaling := 22.0/35.0*(0.9-math.Max(0.2, math.Min(0.9, manaBefore/hunter.MaxMana()))) + 0.11
		want := hunter.GetStat(stats.Intellect)*scaling + 0.35*70
		if got := hunter.CurrentMana() - manaBefore; math.Abs(got-want) > 1e-6 {
			t.Errorf("the lump at %v restored %v mana, want %v", sim.CurrentTime-appliedAt, got, want)
		}
	}
	if want := []time.Duration{5 * time.Second, 10 * time.Second, 15 * time.Second, 20 * time.Second}; !slices.Equal(lumpsAt, want) {
		t.Errorf("Viper's lumps came %v after its application, want %v", lumpsAt, want)
	}
}
