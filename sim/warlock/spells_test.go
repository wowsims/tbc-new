package warlock

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

func newTestWarlock(talents string, summon proto.WarlockOptions_Summon) (*core.Simulation, *Warlock) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class:         proto.Class_ClassWarlock,
			Race:          proto.Race_RaceOrc,
			TalentsString: talents,
			Equipment:     core.GetGearSet("../../ui/specs/warlock/dps/gear_sets", "preraid").GearSet,
			Spec: &proto.Player_Warlock{Warlock: &proto.Warlock{
				Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{Summon: summon}},
			}},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(*Warlock)
}

func TestEmpoweredCorruptionWithoutImprovedCorruption(t *testing.T) {
	coefficient := func(talents string) float64 {
		_, warlock := newTestWarlock(talents, proto.WarlockOptions_NoSummon)
		return warlock.Corruption.Dot(warlock.CurrentTarget).BonusCoefficient
	}
	// Empowered Corruption is the 12th Affliction talent. Its 12/24/36% are over all six ticks.
	base := coefficient("")
	for points, want := range map[string]float64{"1": 0.02, "2": 0.04, "3": 0.06} {
		if got := coefficient("00000000000"+points) - base; !core.WithinToleranceFloat64(want, got, 0.0001) {
			t.Errorf("%s points: tick coefficient +%0.4f, want +%0.2f", points, got, want)
		}
	}
}

func TestSearingPainAndShadowburnFields(t *testing.T) {
	// Shadowburn is the 8th Destruction talent.
	_, warlock := newTestWarlock("--00000001", proto.WarlockOptions_NoSummon)
	if warlock.SearingPain == nil || warlock.SearingPain.SpellID != searingPainRank.SpellID {
		t.Errorf("SearingPain holds %v", warlock.SearingPain)
	}
	if warlock.Shadowburn == nil || warlock.Shadowburn.SpellID != shadowBurnRank.SpellID {
		t.Errorf("Shadowburn holds %v", warlock.Shadowburn)
	}
}

func TestBaneShortensSoulFireOnce(t *testing.T) {
	// Bane is the 3rd Destruction talent.
	_, warlock := newTestWarlock("--005", proto.WarlockOptions_NoSummon)
	if got, want := warlock.Soulfire.DefaultCast.CastTime, 4*time.Second; got != want {
		t.Errorf("Soul Fire casts for %s with 5/5 Bane, want %s", got, want)
	}
}

func TestDrainLifeDealsMisses(t *testing.T) {
	sim, warlock := newTestWarlock("", proto.WarlockOptions_NoSummon)
	target := warlock.CurrentTarget
	missed := int32(0)
	listener := warlock.Corruption.Dot(target)
	listener.OnSpellHitTaken = func(_ *core.Aura, _ *core.Simulation, spell *core.Spell, result *core.SpellResult) {
		if spell == warlock.DrainLife && !result.Landed() {
			missed++
		}
	}
	listener.Apply(sim)

	for range 100 {
		warlock.DrainLife.SkipCastAndApplyEffects(sim, target)
	}
	if misses := warlock.DrainLife.SpellMetrics[target.UnitIndex].Misses; misses == 0 || missed != misses {
		t.Errorf("%d of %d misses dealt", missed, misses)
	}
}

// A dot on the target and the same dot cast again now deal the same tick, but for the chance to miss.
func TestExpectedDotTickMatchesTheSnapshot(t *testing.T) {
	// Siphon Life and Unstable Affliction are the 14th and 21st Affliction talents.
	sim, warlock := newTestWarlock("000000000000010000001", proto.WarlockOptions_NoSummon)
	target := warlock.CurrentTarget
	for name, spell := range map[string]*core.Spell{
		"Corruption":          warlock.Corruption,
		"Siphon Life":         warlock.SiphonLife,
		"Immolate":            warlock.Immolate.RelatedDotSpell,
		"Unstable Affliction": warlock.UnstableAffliction,
		"Curse of Agony":      warlock.CurseOfAgony,
		"Curse of Doom":       warlock.CurseOfDoom,
	} {
		spell.Flags |= core.SpellFlagIgnoreResists // Both sides roll their own partial resist.
		spell.Dot(target).Apply(sim)
		snapshot := spell.ExpectedTickDamageFromCurrentSnapshot(sim, target)
		hitChance := 1 - spell.SpellChanceToMiss(warlock.AttackTables[target.UnitIndex])
		if got, want := spell.ExpectedTickDamage(sim, target), snapshot*hitChance; !core.WithinToleranceFloat64(want, got, 0.001) {
			t.Errorf("%s: a new cast expects %0.2f, want %0.2f, the snapshot at %0.0f%% to hit", name, got, want, hitChance*100)
		}
	}
}
