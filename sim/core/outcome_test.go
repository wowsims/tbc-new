package core

import (
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/core/stats"
)

func TestCritChancesSeparateResilienceFromDefense(t *testing.T) {
	tests := []struct {
		name                 string
		rawChance            float64
		reducedCritTaken     float64
		defenseReduction     float64
		resilienceReduction  float64
		wantActual, wantSupp float64
	}{
		{
			name:             "defense immunity",
			rawChance:        0.05,
			reducedCritTaken: 0.05,
			defenseReduction: 0.05,
			wantActual:       0,
			wantSupp:         0,
		},
		{
			name:                "resilience immunity",
			rawChance:           0.05,
			reducedCritTaken:    0.05,
			defenseReduction:    0,
			resilienceReduction: 0.05,
			wantActual:          0,
			wantSupp:            0.05,
		},
		{
			name:                "mixed reduction",
			rawChance:           0.05,
			reducedCritTaken:    0.06,
			defenseReduction:    0.03,
			resilienceReduction: 0.03,
			wantActual:          0,
			wantSupp:            0.02,
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			target := &Unit{PseudoStats: stats.NewPseudoStats()}
			target.PseudoStats.ReducedCritTakenPercent = test.reducedCritTaken
			defenseRating := 0.0
			if test.defenseReduction > 0 {
				defenseRating = test.defenseReduction/(MissDodgeParryBlockCritChancePerDefense/100)*DefenseRatingPerDefenseLevel + 1
			}
			target.AddStats(stats.Stats{stats.DefenseRating: defenseRating})
			target.AddStats(stats.Stats{stats.ResilienceRating: test.resilienceReduction * ResilienceRatingPerCritReductionChance * 100})

			actual := getCritChances(test.rawChance, target)
			if math.Abs(actual.actual-test.wantActual) > 1e-9 || math.Abs(actual.suppressed-test.wantSupp) > 1e-9 {
				t.Fatalf("got actual=%v, suppressed=%v; want actual=%v, suppressed=%v", actual.actual, actual.suppressed, test.wantActual, test.wantSupp)
			}
		})
	}
}

func TestSuppressedCritProc(t *testing.T) {
	unit := &Unit{}
	aura := &Aura{Unit: unit}
	spell := &Spell{ProcMask: ProcMaskMelee}
	result := &SpellResult{Outcome: OutcomeSuppressedCrit}
	procced := false

	aura.AttachProcTriggerCallback(unit, ProcTrigger{
		Callback:           CallbackOnSpellHitTaken,
		ProcMask:           ProcMaskMelee,
		Outcome:            OutcomeCrit,
		TriggerImmediately: true,
		Handler: func(_ *Simulation, _ *Spell, _ *SpellResult) {
			procced = true
		},
	})
	aura.OnSpellHitTaken(aura, nil, spell, result)

	if !procced {
		t.Fatal("resilience-suppressed crit did not trigger a crit proc")
	}
}

func TestSuppressedCritIsNotActualCrit(t *testing.T) {
	result := &SpellResult{Outcome: OutcomeSuppressedCrit}
	if result.DidCrit() {
		t.Fatal("suppressed crit reported as actual crit")
	}
	if !result.DidSuppressedCrit() {
		t.Fatal("suppressed crit was not identified")
	}
	if !result.Landed() {
		t.Fatal("suppressed crit was not treated as landed")
	}
}

// A blocked crit moves one counted crit to the blocked crits and a blocked hit counts as a block. An outcome
// that counts no hits counts neither, so its crits never go below zero.
func TestBlocksCountOnlyWhereHitsCount(t *testing.T) {
	target := &Unit{PseudoStats: stats.NewPseudoStats()}
	table := &AttackTable{BaseBlockChance: 1}

	for _, countHits := range []bool{true, false} {
		for _, crits := range []bool{true, false} {
			spell := &Spell{SpellMetrics: make([]SpellMetrics, 1)}
			result := &SpellResult{Target: target, Damage: 100}
			if crits {
				// The crit roll ahead of the block counts its crit only where hits count.
				result.Outcome = OutcomeCrit
				spell.SpellMetrics[0].Crits = Ternary(countHits, int32(1), 0)
			}
			chance := 0.0
			if !result.applyAttackTableBlock(spell, table, 0, &chance, countHits) {
				t.Fatalf("countHits = %v, crits = %v: a roll of 0 against a 100%% block chance did not block", countHits, crits)
			}

			wantBlockedCrits := Ternary(countHits && crits, int32(1), 0)
			wantBlocks := Ternary(countHits && !crits, int32(1), 0)
			if m := spell.SpellMetrics[0]; m.Crits != 0 || m.BlockedCrits != wantBlockedCrits || m.Blocks != wantBlocks {
				t.Errorf("countHits = %v, crits = %v: crits %d, blocked crits %d, blocks %d, want 0, %d, %d",
					countHits, crits, m.Crits, m.BlockedCrits, m.Blocks, wantBlockedCrits, wantBlocks)
			}
		}
	}
}

// A tick that rolls its own hit counts its miss as a tick miss; a cast's roll keeps it in misses.
func TestTickMissesCountApartFromMisses(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	target := sim.Encounter.AllTargetUnits[0]
	table := fa.AttackTables[target.UnitIndex]
	defer func(chance float64) { table.BaseSpellMissChance = chance }(table.BaseSpellMissChance)
	table.BaseSpellMissChance = 1

	for _, tc := range []struct {
		name                   string
		outcome                OutcomeApplier
		wantMisses, wantTicked int32
	}{
		{"dot tick", fa.Dot.OutcomeTickMagicHit, 0, 1},
		{"tick with crit", fa.Spell.OutcomeTickMagicHitAndCrit, 0, 1},
		{"cast", fa.Spell.OutcomeMagicHit, 1, 0},
	} {
		clear(fa.Spell.SpellMetrics)
		result := &SpellResult{Target: target, Damage: 100}
		tc.outcome(sim, result, table)

		m := fa.Spell.SpellMetrics[target.UnitIndex]
		if result.Outcome != OutcomeMiss || m.Misses != tc.wantMisses || m.TickMisses != tc.wantTicked {
			t.Errorf("%s: outcome %v, misses %d, tick misses %d, want a miss, %d, %d", tc.name, result.Outcome, m.Misses, m.TickMisses, tc.wantMisses, tc.wantTicked)
		}
	}
}
