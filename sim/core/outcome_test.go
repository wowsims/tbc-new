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

// A spell with SpellFlagNoActiveDefense skips the dodge, parry and block rolls while the target would
// otherwise avoid every attack that way.
func TestNoActiveDefenseSkipsDodgeParryAndBlock(t *testing.T) {
	attacker := &Unit{Type: PlayerUnit, Level: 70, PseudoStats: stats.NewPseudoStats()}
	attacker.PseudoStats.InFrontOfTarget = true
	defender := &Unit{Type: EnemyUnit, Level: 73, PseudoStats: stats.NewPseudoStats()}

	for _, tc := range []struct {
		name    string
		table   AttackTable
		avoided func(SpellMetrics) int32
		outcome HitOutcome
	}{
		{"dodge", AttackTable{BaseDodgeChance: 1}, func(m SpellMetrics) int32 { return m.Dodges }, OutcomeDodge},
		{"parry", AttackTable{BaseParryChance: 1}, func(m SpellMetrics) int32 { return m.Parries }, OutcomeParry},
		{"block", AttackTable{BaseBlockChance: 1}, func(m SpellMetrics) int32 { return m.Blocks }, OutcomeBlock},
	} {
		table := tc.table
		table.Attacker, table.Defender, table.CritMultiplier = attacker, defender, 1

		for _, flags := range []SpellFlag{SpellFlagNone, SpellFlagNoActiveDefense} {
			sim := &Simulation{rand: NewSplitMix(42)}
			spell := &Spell{Unit: attacker, ProcMask: ProcMaskMeleeMHSpecial, DefenseType: DefenseTypeMelee, Flags: flags, CritMultiplierPct: 1, SpellMetrics: make([]SpellMetrics, 1)}
			result := &SpellResult{Target: defender, Damage: 100}
			spell.OutcomeMeleeWeaponSpecialHitAndCrit(sim, result, &table)

			avoided := tc.avoided(spell.SpellMetrics[0])
			if flags == SpellFlagNone {
				if !result.Outcome.Matches(tc.outcome) || avoided != 1 {
					t.Errorf("%s without the flag: outcome %v with %d counted, want the %s", tc.name, result.Outcome, avoided, tc.name)
				}
			} else if !result.Outcome.Matches(OutcomeHit|OutcomeCrit) || avoided != 0 {
				t.Errorf("%s with the flag: outcome %v with %d counted, want a hit", tc.name, result.Outcome, avoided)
			}
		}
	}
}

// An enemy's flagged attack meets no dodge, parry or block from a player, through the same chances its rolls read.
func TestNoActiveDefenseZeroesAPlayersAvoidance(t *testing.T) {
	attacker := &Unit{Type: EnemyUnit, Level: 73, PseudoStats: stats.NewPseudoStats()}
	defender := &Unit{Type: PlayerUnit, Level: 70, PseudoStats: stats.NewPseudoStats()}
	defender.PseudoStats.BaseDodgeChance = 0.1
	defender.PseudoStats.BaseParryChance = 0.1
	defender.PseudoStats.BaseBlockChance = 0.1
	table := NewAttackTable(attacker, defender)

	// A level 73 enemy adds -0.6% dodge, 4.4% parry and 4.4% block to the player's 10% each.
	for _, tc := range []struct {
		flags               SpellFlag
		dodge, parry, block float64
	}{
		{SpellFlagNone, 0.094, 0.144, 0.144},
		{SpellFlagNoActiveDefense, 0, 0, 0},
	} {
		spell := &Spell{Unit: attacker, ProcMask: ProcMaskMeleeMHAuto, DefenseType: DefenseTypeMelee, Flags: tc.flags}
		for _, got := range []struct {
			name      string
			got, want float64
		}{
			{"dodge", defender.GetTotalDodgeChanceAsDefender(spell, table), tc.dodge},
			{"parry", defender.GetTotalParryChanceAsDefender(spell, table), tc.parry},
			{"block", defender.GetTotalBlockChanceAsDefender(spell, table), tc.block},
		} {
			if math.Abs(got.got-got.want) > 1e-9 {
				t.Errorf("flags %d: %s = %v, want %v", tc.flags, got.name, got.got, got.want)
			}
		}
	}
}

func TestCriticalHeal(t *testing.T) {
	sim := SetupFakeSim()
	healer := sim.Raid.Parties[0].Players[0].GetCharacter()
	heal := healer.RegisterSpell(SpellConfig{
		ActionID:         ActionID{SpellID: 1},
		SpellSchool:      SpellSchoolHoly,
		DefenseType:      DefenseTypeMagic,
		ProcMask:         ProcMaskSpellHealing,
		BonusCritPercent: 100,
		DamageMultiplier: 1,
		ThreatMultiplier: 1,
	})

	result := heal.CalcHealing(sim, &healer.Unit, 1000, heal.OutcomeHealingCrit)
	if !result.DidCrit() || math.Abs(result.Damage-1500) > 1e-9 {
		t.Fatalf("a heal of 1000 with 100%% crit healed %v, crit %v; want a crit for 1500", result.Damage, result.DidCrit())
	}
}
