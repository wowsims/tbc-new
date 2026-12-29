package retribution

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

func newRetribution(talents string) (*core.Simulation, *RetributionPaladin) {
	sim, paladins := newRetributions(talents, 1, nil)
	return sim, paladins[0]
}

func newRetributions(talents string, count int, debuffs *proto.Debuffs) (*core.Simulation, []*RetributionPaladin) {
	suite := retributionSuite()
	party := &proto.Party{}
	for range count {
		party.Players = append(party.Players, core.WithSpec(&proto.Player{
			Class:         suite.Class,
			Race:          suite.Race,
			TalentsString: talents,
			Equipment:     suite.GearSet.GearSet,
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, suite.SpecOptions.SpecOptions))
	}
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       &proto.Raid{Parties: []*proto.Party{party}, Debuffs: debuffs},
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()

	paladins := make([]*RetributionPaladin, count)
	for i := range paladins {
		paladins[i] = sim.Raid.Parties[0].Players[i].(*RetributionPaladin)
	}
	return sim, paladins
}

var judgements = map[int32]string{
	judgementOfTheCrusader: "Improved Seal of the Crusader (Self)",
	judgementOfLight:       "Judgement of Light",
	judgementOfWisdom:      "Judgement of Wisdom",
	judgementOfJustice:     "Judgement of Justice",
}

const judgementOfTheCrusader, judgementOfLight, judgementOfWisdom, judgementOfJustice = 27159, 27162, 27164, 31896

func judge(sim *core.Simulation, ret *RetributionPaladin, judgementID int32) *core.Aura {
	ret.GetSpell(core.ActionID{SpellID: judgementID}).Cast(sim, ret.CurrentTarget)
	return ret.CurrentTarget.GetAura(judgements[judgementID])
}

// Seal of Light and Seal of Wisdom proc 15 times per minute: 1263 procs of 3019 landed swings in logs with weapons of
// 1.6 and 1.8 sec, where that gives 40% and 45%.
func TestSealOfLightAndWisdomProcPerMinute(t *testing.T) {
	for name, seal := range map[string]struct{ sealID, procID int32 }{
		"Seal of Light":  {27160, 27161},
		"Seal of Wisdom": {27166, 27167},
	} {
		sim, ret := newRetribution("")
		aura := ret.GetAuraByID(core.ActionID{SpellID: seal.sealID})
		aura.Activate(sim)
		proc := ret.GetSpell(core.ActionID{SpellID: seal.procID})

		const swings = 4000
		for range swings {
			aura.OnSpellHitDealt(aura, sim, ret.AutoAttacks.MHAuto(), &core.SpellResult{Target: ret.CurrentTarget, Outcome: core.OutcomeHit, Damage: 1})
		}
		for end := sim.CurrentTime + core.SpellBatchWindow; sim.CurrentTime <= end; {
			sim.Step()
		}
		casts := int32(0)
		for _, metrics := range proc.SpellMetrics {
			casts += metrics.Casts
		}
		got := float64(casts) / swings
		if want := 15 * ret.AutoAttacks.MH().SwingSpeed / 60; !core.WithinToleranceFloat64(want, got, 0.03) {
			t.Errorf("%s: %v procs per swing, want %v", name, got, want)
		}
	}
}

// Only one judgement per paladin can be active at any one time, say the seals.
func TestOneJudgementPerPaladin(t *testing.T) {
	for first := range judgements {
		for second := range judgements {
			sim, ret := newRetribution("")
			old := judge(sim, ret, first)
			current := judge(sim, ret, second)
			if !current.IsActive() || old.IsActive() != (first == second) {
				t.Errorf("%s, then %s: up are %v and %v", judgements[first], judgements[second], old.IsActive(), current.IsActive())
			}
		}
	}
}

func TestJudgementsOfOthersStay(t *testing.T) {
	for name, raid := range map[string]struct {
		debuffs *proto.Debuffs
		own     int32
	}{
		"Judgement of Light":                       {&proto.Debuffs{JudgementOfLight: true}, judgementOfLight},
		"Judgement of Wisdom":                      {&proto.Debuffs{JudgementOfWisdom: true}, judgementOfWisdom},
		"Improved Seal of the Crusader (External)": {&proto.Debuffs{ImprovedSealOfTheCrusader: proto.TristateEffect_TristateEffectImproved}, judgementOfTheCrusader},
	} {
		sim, paladins := newRetributions("", 1, raid.debuffs)
		judge(sim, paladins[0], raid.own)
		judge(sim, paladins[0], judgementOfJustice)
		if !paladins[0].CurrentTarget.GetAura(name).IsActive() {
			t.Errorf("the raid's %s ended with the paladin's own", name)
		}
	}

	// The second paladin takes the debuff over, so it does not end with the first one's next judgement.
	sim, paladins := newRetributions("", 2, nil)
	judge(sim, paladins[0], judgementOfWisdom)
	wisdom := judge(sim, paladins[1], judgementOfWisdom)
	judge(sim, paladins[0], judgementOfLight)
	if !wisdom.IsActive() {
		t.Error("the second paladin's Judgement of Wisdom ended with the first one's judgement")
	}
}

// The stronger Judgement of the Crusader counts alone, and the raid's takes over again as the paladin's own one ends.
func TestRaidJudgementOfTheCrusaderTakesOverAgain(t *testing.T) {
	const improved = "--0003"
	sim, paladins := newRetributions(improved, 1, &proto.Debuffs{ImprovedSealOfTheCrusader: proto.TristateEffect_TristateEffectImproved})
	ret := paladins[0]
	check := func(when string, holyDamage float64) {
		t.Helper()
		target := &ret.CurrentTarget.PseudoStats
		if got := target.SchoolBonusSpellDamage[stats.SchoolIndexHoly]; !core.WithinToleranceFloat64(holyDamage, got, 0.001) {
			t.Errorf("%s: %v more Holy damage taken, want %v", when, got, holyDamage)
		}
		if got := target.BaseReducedCritTakenPercent; !core.WithinToleranceFloat64(-3, got, 0.001) {
			t.Errorf("%s: crit taken reduced by %v%%, want -3%%", when, got)
		}
	}
	for range 2 {
		check("the raid's alone", 219)
		judge(sim, ret, judgementOfTheCrusader)
		check("with the paladin's own", 219*1.15) // Two pieces of Justicar Battlegear.
		judge(sim, ret, judgementOfWisdom)
		check("after the paladin's own", 219)
		judge(sim, ret, judgementOfTheCrusader)
		sim.Cleanup()
		sim.Reset()
	}
}

// The paladin's own white swings that land refresh the judgement: 2416 of 2592 in logs, and none of 695 avoided ones.
func TestWhiteSwingsRefreshTheOwnJudgement(t *testing.T) {
	for judgementID, name := range judgements {
		sim, paladins := newRetributions("", 2, nil)
		judgement := judge(sim, paladins[0], judgementID)
		swing := func(ret *RetributionPaladin, outcome core.HitOutcome) bool {
			judgement.UpdateExpires(sim.CurrentTime + time.Second)
			ret.OnSpellHitDealt(sim, ret.AutoAttacks.MHAuto(), &core.SpellResult{Target: ret.CurrentTarget, Outcome: outcome, Damage: 1})
			return judgement.RemainingDuration(sim) == judgement.Duration
		}
		if !swing(paladins[0], core.OutcomeHit) {
			t.Errorf("%s: the paladin's white hit did not refresh it", name)
		}
		if swing(paladins[0], core.OutcomeMiss) {
			t.Errorf("%s: a miss refreshed it", name)
		}
		if swing(paladins[1], core.OutcomeHit) {
			t.Errorf("%s: another paladin's white hit refreshed it", name)
		}
	}
}

// Being hit by somebody else does not refresh a judgement.
func TestOthersDoNotRefreshJudgementOfJustice(t *testing.T) {
	sim, ret := newRetribution("")
	judgement := judge(sim, ret, judgementOfJustice)
	judgement.UpdateExpires(sim.CurrentTime + time.Second)
	ret.CurrentTarget.OnSpellHitTaken(sim, &core.Spell{ProcMask: core.ProcMaskMeleeMHAuto}, &core.SpellResult{Target: ret.CurrentTarget, Outcome: core.OutcomeHit, Damage: 1})
	if judgement.RemainingDuration(sim) == judgement.Duration {
		t.Error("a white hit of somebody else refreshed the judgement")
	}
}

// Seal of the Crusader speeds up attacks by 40% and lowers each swing so that the damage per second stays the same, its attack
// power left out.
func TestSealOfTheCrusaderSwing(t *testing.T) {
	sim, ret := newRetribution("")
	swing := ret.AutoAttacks.MHAuto()
	multiplier := func() float64 {
		return swing.AttackerDamageMultiplier(ret.AttackTables[ret.CurrentTarget.UnitIndex], false)
	}
	damage, haste := multiplier(), ret.TotalMeleeHasteMultiplier()
	ret.GetSpell(core.ActionID{SpellID: 27158}).RelatedSelfBuff.Activate(sim)
	perSwing, swings := multiplier()/damage, ret.TotalMeleeHasteMultiplier()/haste
	if !core.WithinToleranceFloat64(1/1.4, perSwing, 0.001) || !core.WithinToleranceFloat64(1, perSwing*swings, 0.001) {
		t.Errorf("a swing deals %0.3f of its damage and comes %0.3f times as often, want 0.714 and 1.4", perSwing, swings)
	}
}
