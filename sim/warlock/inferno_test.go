package warlock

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

// Every talent that reaches a demon or what it gives: Fel Stamina, Unholy Power, Master Demonologist, Soul Link, Demonic Knowledge, Demonic Tactics.
const demonTalents = "-0000000030050000501351"

func newInfernoSim(talents string, options *proto.WarlockOptions, raidBuffs *proto.RaidBuffs) (*core.Simulation, *Warlock, *core.Unit) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassWarlock, Race: proto.Race_RaceOrc, TalentsString: talents, Equipment: &proto.EquipmentSpec{},
			Spec:     &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{ClassOptions: options}}},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, raidBuffs, nil),
		Encounter:  &proto.Encounter{Duration: 700, Targets: []*proto.Target{core.NewDefaultTarget(), core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	sim.PrePull()
	return sim, sim.Raid.Parties[0].Players[0].(*Warlock), sim.Encounter.ActiveTargetUnits[0]
}

// Inferno sends the demon away as its cast ends and with it Master Demonologist, Soul Link and Demonic Knowledge. The Infernal comes a second later
// and stays 5 minutes.
func TestInfernoReplacesTheDemon(t *testing.T) {
	sim, warlock, target := newInfernoSim(demonTalents, &proto.WarlockOptions{Summon: proto.WarlockOptions_Felguard}, nil)
	bonuses := func() (damage, taken, spellDamage float64) {
		return warlock.PseudoStats.DamageDealtMultiplier, warlock.PseudoStats.DamageTakenMultiplier, warlock.GetStat(stats.SpellDamage)
	}
	if damage, taken, spellDamage := bonuses(); !core.WithinToleranceFloat64(1.05*1.05, damage, 1e-9) || !core.WithinToleranceFloat64(0.8, taken, 1e-9) || spellDamage <= 0 {
		t.Fatalf("with the Felguard out: damage x%.4f, damage taken x%.4f, %.1f spell damage", damage, taken, spellDamage)
	}

	warlock.Inferno.SkipCastAndApplyEffects(sim, target)
	if warlock.Felguard.IsEnabled() || warlock.Infernal.IsEnabled() {
		t.Errorf("at the end of the cast the Felguard is out: %t, the Infernal: %t, want neither", warlock.Felguard.IsEnabled(), warlock.Infernal.IsEnabled())
	}
	if damage, taken, spellDamage := bonuses(); !core.WithinToleranceFloat64(1, damage, 1e-9) || !core.WithinToleranceFloat64(1, taken, 1e-9) || !core.WithinToleranceFloat64(0, spellDamage, 1e-9) {
		t.Errorf("without the Felguard: damage x%.4f, damage taken x%.4f, %.1f spell damage, want none of its bonuses", damage, taken, spellDamage)
	}

	core.StepFor(t, sim, time.Second)
	if !warlock.Infernal.IsEnabled() {
		t.Error("the Infernal is not out a second after the cast")
	}
	core.StepFor(t, sim, 5*time.Minute-time.Second)
	if !warlock.Infernal.IsEnabled() {
		t.Error("the Infernal left before its 5 minutes were over")
	}
	core.StepFor(t, sim, 2*time.Second)
	if warlock.Infernal.IsEnabled() {
		t.Error("the Infernal is still out after 5 minutes")
	}
}

// Demonic Sacrifice's effect stays up beside the Infernal (EV-0051), also with points in the talents of the demons that are gone, Improved Firebolt and
// Improved Lash of Pain.
func TestInfernoKeepsDemonicSacrifice(t *testing.T) {
	sim, warlock, target := newInfernoSim("-00000000000001-000022", &proto.WarlockOptions{Summon: proto.WarlockOptions_Succubus, SacrificeSummon: true}, nil)
	warlock.Inferno.SkipCastAndApplyEffects(sim, target)
	core.StepFor(t, sim, 2*time.Second)
	if got := warlock.PseudoStats.SchoolDamageDealtMultiplier[stats.SchoolIndexShadow]; !warlock.Infernal.IsEnabled() || !core.WithinToleranceFloat64(1.15, got, 1e-9) {
		t.Errorf("Infernal out: %t, Shadow damage x%.2f, want it out and 1.15", warlock.Infernal.IsEnabled(), got)
	}
}

// The target of the cast goes before the Infernal is there. It attacks the one that is left.
func TestInfernalAttacksTheTargetThatIsLeft(t *testing.T) {
	sim, warlock, target := newInfernoSim("", &proto.WarlockOptions{}, nil)
	warlock.Inferno.SkipCastAndApplyEffects(sim, target)
	sim.DisableTargetUnit(target, true)
	core.StepFor(t, sim, 2*time.Second)
	if warlock.Infernal.CurrentTarget != sim.Encounter.AllTargetUnits[1] {
		t.Error("the Infernal does not attack the second target")
	}
}

// The readings in EV-0051: a landing hit of 200, a swing of 377 every 2.86 s, 0.37 more for each attack power, a burn of 35 every 2 s, and nothing from the talents or the
// orc's Command.
func TestInfernalDamage(t *testing.T) {
	sim, warlock, target := newInfernoSim(demonTalents, &proto.WarlockOptions{Summon: proto.WarlockOptions_Felguard}, nil)
	infernal := warlock.Infernal
	warlock.Inferno.SkipCastAndApplyEffects(sim, target)
	core.StepFor(t, sim, 1100*time.Millisecond)

	swing := infernal.AutoAttacks.MHAuto()
	average := func() float64 {
		return infernal.AutoAttacks.MH().CalculateAverageWeaponDamage(swing.MeleeAttackPower(target)) * swing.AttackerDamageMultiplier(infernal.AttackTables[target.UnitIndex], false)
	}
	if got := average(); math.Abs(got-377) > 1e-6 {
		t.Errorf("a swing deals %.2f before armor, want 377", got)
	}
	infernal.AddStatDynamic(sim, stats.AttackPower, 165)
	if got := average() - 377; math.Abs(got-61) > 0.5 {
		t.Errorf("165 attack power adds %.2f to a swing, want 61", got)
	}
	if got := infernal.AutoAttacks.MainhandSwingSpeed().Seconds(); math.Abs(got-2.86) > 0.01 {
		t.Errorf("it swings every %.3f s, want 2.86", got)
	}
	if got := infernal.GetStat(stats.Health); got != 6480 {
		t.Errorf("it has %.0f health, want 6480", got)
	}

	landed := infernal.GetSpell(core.ActionID{SpellID: infernalLandingRow.ID}).SpellMetrics[target.UnitIndex]
	if hits := landed.Hits + landed.Misses; hits != 1 || landed.Hits == 1 && landed.TotalDamage > 200 {
		t.Errorf("it landed on the target %d times for %.0f, want once for at most 200", hits, landed.TotalDamage)
	}

	// Two seconds past its end, no burn follows.
	immolation := infernal.GetSpell(core.ActionID{SpellID: 20153})
	core.StepFor(t, sim, 5*time.Minute+2*time.Second)
	m := immolation.SpellMetrics[target.UnitIndex]
	if ticks := m.Hits + m.Misses; ticks < 149 || ticks > 150 || m.Crits+m.ResistedCrits != 0 {
		t.Errorf("Immolation ticked %d times in 5 minutes and crit %d times, want 149 or 150 and none", ticks, m.Crits+m.ResistedCrits)
	}
	if full, want := m.TotalDamage/float64(m.Hits), 35*(1-0.06); math.Abs(full-want) > 1.5 {
		t.Errorf("a landed tick deals %.2f, want about %.2f", full, want)
	}
}

// Bloodlust reaches an Infernal that is out (EV-0051).
func TestBloodlustReachesTheInfernal(t *testing.T) {
	sim, warlock, target := newInfernoSim("", &proto.WarlockOptions{}, &proto.RaidBuffs{Bloodlust: true})
	bloodlust := warlock.GetAurasWithTag(core.BloodlustAuraTag)[0]
	warlock.Inferno.SkipCastAndApplyEffects(sim, target)
	core.StepFor(t, sim, 2*time.Second)
	before := warlock.Infernal.AutoAttacks.MainhandSwingSpeed()
	bloodlust.Activate(sim)
	if got := before.Seconds() / warlock.Infernal.AutoAttacks.MainhandSwingSpeed().Seconds(); !core.WithinToleranceFloat64(1.3, got, 0.001) {
		t.Errorf("Bloodlust speeds its swing up by %.3f, want 1.3", got)
	}
}

// Summoned before the pull, the Infernal has landed on no enemy and swings from the start.
func TestInfernoBeforeThePull(t *testing.T) {
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassWarlock, Race: proto.Race_RaceHuman, Equipment: &proto.EquipmentSpec{},
			Spec: &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{}}}},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL, PrepullActions: []*proto.APLPrepullAction{{
				DoAtValue: &proto.APLValue{Value: &proto.APLValue_Const{Const: &proto.APLValueConst{Val: "-10s"}}},
				Action:    &proto.APLAction{Action: &proto.APLAction_CastSpell{CastSpell: &proto.APLActionCastSpell{SpellId: core.ActionID{SpellID: 1122}.ToProto()}}},
			}}},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 200, RandomSeed: 101},
	})
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}
	pets := result.RaidMetrics.Parties[0].Players[0].Pets
	infernal := pets[slices.IndexFunc(pets, func(pet *proto.UnitMetrics) bool { return pet.Name == "Infernal" })]
	for _, action := range infernal.Actions {
		if action.Id.GetSpellId() == infernalLandingRow.ID && action.Targets[0].Hits+action.Targets[0].Misses != 0 {
			t.Error("it landed on the boss before the pull")
		}
	}
	if infernal.Dps.Avg < 60 || infernal.Dps.Avg > 90 {
		t.Errorf("it deals %.1f DPS, want about 76", infernal.Dps.Avg)
	}
}
