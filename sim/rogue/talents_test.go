package rogue

import (
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

// A rogue at the start of a long fight, who only swings, with the given items.
func newTalentsFight(talents string, gear map[proto.ItemSlot]int32, swap map[proto.ItemSlot]int32) (*core.Simulation, *Rogue) {
	return newPoisonFight(nil, talents, gear, swap)
}

func newPoisonFight(poisons *proto.ConsumesSpec, talents string, gear map[proto.ItemSlot]int32, swap map[proto.ItemSlot]int32) (*core.Simulation, *Rogue) {
	items := func(ids map[proto.ItemSlot]int32) []*proto.ItemSpec {
		specs := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range specs {
			specs[i] = &proto.ItemSpec{Id: ids[proto.ItemSlot(i)]}
		}
		return specs
	}
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, Spec: DefaultOptions, TalentsString: talents,
			Equipment:      &proto.EquipmentSpec{Items: items(gear)},
			Consumables:    poisons,
			EnableItemSwap: swap != nil, ItemSwap: &proto.ItemSwap{Items: items(swap)},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 3600, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	sim.PrePull()
	sim.Step()
	return sim, sim.Raid.Parties[0].Players[0].(*Rogue)
}

// Elusiveness takes 45 seconds a rank off Vanish.
func TestElusivenessShortensVanish(t *testing.T) {
	for rank, want := range []time.Duration{300 * time.Second, 255 * time.Second, 210 * time.Second} {
		_, rogue := newTalentsFight(fmt.Sprintf("--000000000%d", rank), nil, nil)
		if got := rogue.Vanish.CD.Duration; got != want {
			t.Errorf("rank %d: Vanish has a cooldown of %s, want %s", rank, got, want)
		}
	}
}

// A rogue dodges 1% more for every 20 agility.
func TestAgilityGivesDodge(t *testing.T) {
	sim, rogue := newTalentsFight("", nil, nil)
	before := rogue.GetStat(stats.DodgeRating)
	rogue.AddStatsDynamic(sim, stats.Stats{stats.Agility: 100})
	if got := (rogue.GetStat(stats.DodgeRating) - before) / core.DodgeRatingPerDodgePercent; !core.WithinToleranceFloat64(5, got, 1e-9) {
		t.Errorf("100 agility give %.2f%% dodge, want 5%%", got)
	}
}

// Every builder gives 80% of its energy back when the target avoids it.
func TestAvoidedBuilderRefundsEnergy(t *testing.T) {
	const dagger = 28768
	sim, rogue := newTalentsFight(strings.Repeat("0", 20)+"1--000000100000001",
		map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotMainHand: dagger, proto.ItemSlot_ItemSlotOffHand: dagger}, nil)
	target := sim.Encounter.ActiveTargetUnits[0]

	for name, builder := range map[string]*core.Spell{
		"Ambush": rogue.Ambush, "Backstab": rogue.Backstab, "Garrote": rogue.Garrote, "Ghostly Strike": rogue.GhostlyStrike,
		"Hemorrhage": rogue.Hemorrhage, "Mutilate": rogue.Mutilate, "Shiv": rogue.Shiv, "Sinister Strike": rogue.SinisterStrike,
	} {
		metrics, cost := &builder.SpellMetrics[target.UnitIndex], builder.Cost.GetCurrentCost()
		avoided := func() int32 { return metrics.Misses + metrics.Dodges + metrics.Parries }
		for range 500 {
			rogue.GCD.Reset()
			if builder.CD.Timer != nil {
				builder.CD.Reset()
			}
			rogue.StealthAura.Activate(sim)
			rogue.AddEnergy(sim, rogue.MaximumEnergy(), rogue.EnergyRefundMetrics)

			avoidedBefore, want := avoided(), rogue.MaximumEnergy()-cost
			if !builder.Cast(sim, target) {
				t.Fatalf("%s: the cast failed", name)
			}
			if avoided() > avoidedBefore {
				want += 0.8 * cost
			}
			if got := rogue.CurrentEnergy(); !core.WithinToleranceFloat64(want, got, 1e-9) {
				t.Errorf("%s, avoided %t: %.1f energy left, want %.1f", name, avoided() > avoidedBefore, got, want)
				break
			}
		}
		if avoided() == 0 {
			t.Errorf("%s: the target avoided none", name)
		}
	}
}

// Four pieces of Gladiator's Vestments give 10 more energy, three do not.
func TestGladiatorsVestmentsEnergy(t *testing.T) {
	gear := map[proto.ItemSlot]int32{
		proto.ItemSlot_ItemSlotHead: 25830, proto.ItemSlot_ItemSlotChest: 25831, proto.ItemSlot_ItemSlotShoulder: 25832,
	}
	if _, rogue := newTalentsFight("", gear, nil); rogue.MaximumEnergy() != 100 {
		t.Errorf("three pieces: %.0f energy, want 100", rogue.MaximumEnergy())
	}
	gear[proto.ItemSlot_ItemSlotLegs] = 25833
	if _, rogue := newTalentsFight("", gear, nil); rogue.MaximumEnergy() != 110 {
		t.Errorf("four pieces: %.0f energy, want 110", rogue.MaximumEnergy())
	}
}

// Five pieces of Nightslayer Armor give 10 more energy, four do not.
func TestNightslayerArmorEnergy(t *testing.T) {
	gear := map[proto.ItemSlot]int32{
		proto.ItemSlot_ItemSlotChest: 16820, proto.ItemSlot_ItemSlotHead: 16821,
		proto.ItemSlot_ItemSlotLegs: 16822, proto.ItemSlot_ItemSlotShoulder: 16823,
	}
	if _, rogue := newTalentsFight("", gear, nil); rogue.MaximumEnergy() != 100 {
		t.Errorf("four pieces: %.0f energy, want 100", rogue.MaximumEnergy())
	}
	gear[proto.ItemSlot_ItemSlotFeet] = 16824
	if _, rogue := newTalentsFight("", gear, nil); rogue.MaximumEnergy() != 110 {
		t.Errorf("five pieces: %.0f energy, want 110", rogue.MaximumEnergy())
	}
}

// The weapon specializations follow the weapon in hand through a swap.
func TestWeaponSpecializationsAfterSwap(t *testing.T) {
	const mace, sword = 28438, 28749
	hands := func(id int32) map[proto.ItemSlot]int32 {
		return map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotMainHand: id, proto.ItemSlot_ItemSlotOffHand: id}
	}
	sim, rogue := newTalentsFight("-000000000000505", hands(sword), hands(mace))
	target := sim.Encounter.ActiveTargetUnits[0]
	extraSwing := rogue.GetSpell(rogue.AutoAttacks.MHConfig().ActionID.WithTag(12281))

	for _, tc := range []struct {
		set           proto.APLActionItemSwap_SwapSet
		weapon        string
		swordProcs    bool
		maceCritBonus float64
	}{
		{proto.APLActionItemSwap_Main, "swords", true, 1},
		{proto.APLActionItemSwap_Swap1, "maces", false, 1.05},
		{proto.APLActionItemSwap_Main, "swords again", true, 1},
	} {
		rogue.ItemSwap.SwapItems(sim, tc.set, false)
		before := extraSwing.SpellMetrics[target.UnitIndex].Casts
		core.StepFor(t, sim, 15*time.Minute)
		if procs := extraSwing.SpellMetrics[target.UnitIndex].Casts - before; (procs > 0) != tc.swordProcs {
			t.Errorf("%s: %d extra swings", tc.weapon, procs)
		}
		for hand, swing := range map[string]*core.Spell{"main hand": rogue.AutoAttacks.MHAuto(), "off hand": rogue.AutoAttacks.OHAuto()} {
			if !core.WithinToleranceFloat64(tc.maceCritBonus, swing.CritMultiplierPct, 1e-9) {
				t.Errorf("%s: the %s crits for %.3f times the damage, want %.3f", tc.weapon, hand, swing.CritMultiplierPct, tc.maceCritBonus)
			}
		}
	}
}

// The two combo points of Premeditation are lost after 10 seconds, unless the rogue uses them or adds to them.
func TestPremeditationPointsAreLostWhenUnused(t *testing.T) {
	const sinisterStrike, ghostlyStrike, exposeArmor = 26862, 14278, 26866
	for _, tc := range []struct {
		name  string
		casts []int32
		want  int32
	}{
		{"unused", nil, 0},
		{"used for Expose Armor", []int32{exposeArmor}, 0},
		{"added to with Sinister Strike", []int32{sinisterStrike}, 3},
		{"added to with Ghostly Strike", []int32{ghostlyStrike}, 3},
	} {
		sim, rogue := newTalentsFight("--0000001000000000001", nil, nil)
		target := sim.Encounter.ActiveTargetUnits[0]
		rogue.StealthAura.Activate(sim)
		rogue.Premeditation.Cast(sim, target)
		if rogue.ComboPoints() != 2 {
			t.Fatalf("Premeditation gives %d combo points, want 2", rogue.ComboPoints())
		}
		for _, id := range tc.casts {
			spell := rogue.GetSpell(core.ActionID{SpellID: id})
			for points := rogue.ComboPoints(); rogue.ComboPoints() == points; {
				spell.SkipCastAndApplyEffects(sim, target)
			}
		}
		core.StepFor(t, sim, 11*time.Second)
		if got := rogue.ComboPoints(); got != tc.want {
			t.Errorf("%s: %d combo points after 11 seconds, want %d", tc.name, got, tc.want)
		}
	}
}

// Seal Fate adds a combo point to a crit of every ability that adds one, Ghostly Strike too.
func TestSealFateHearsGhostlyStrike(t *testing.T) {
	const ghostlyStrike = 14278
	sim, rogue := newTalentsFight(strings.Repeat("0", 15)+"5--0000001", nil, nil)
	target := sim.Encounter.ActiveTargetUnits[0]
	rogue.AddStatsDynamic(sim, stats.Stats{stats.PhysicalHitPercent: 100, stats.PhysicalCritPercent: 200, stats.ExpertiseRating: 5000})
	rogue.GetSpell(core.ActionID{SpellID: ghostlyStrike}).SkipCastAndApplyEffects(sim, target)
	core.StepFor(t, sim, time.Second)
	if got := rogue.ComboPoints(); got != 2 {
		t.Errorf("a critical Ghostly Strike gives %d combo points, want 2", got)
	}
}

// The abilities each damage talent raises, from its spell mask in the game files. Backstab's 150% of weapon damage multiplies with them.
func TestDamageTalents(t *testing.T) {
	const dagger, instantPoison, deadlyPoison = 28768, 26891, 27186
	multipliers := func(vilePoisons, findWeakness, opportunity, dirtyDeeds int) map[string]float64 {
		sim, rogue := newPoisonFight(&proto.ConsumesSpec{MhImbueId: instantPoison, OhImbueId: deadlyPoison},
			fmt.Sprintf("000000000%d000000000%d1--0%d00000000000%d", vilePoisons, findWeakness, opportunity, dirtyDeeds),
			map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotMainHand: dagger, proto.ItemSlot_ItemSlotOffHand: dagger}, nil)
		for _, label := range []string{"Find Weakness", "Dirty Deeds"} {
			if aura := rogue.GetAura(label); aura != nil {
				aura.Activate(sim)
			}
		}
		result := map[string]float64{}
		for name, spell := range map[string]*core.Spell{
			"Ambush": rogue.Ambush, "Backstab": rogue.Backstab, "Garrote": rogue.Garrote, "Mutilate's main hand": rogue.MutilateMH, "Mutilate's off hand": rogue.MutilateOH,
			"Sinister Strike": rogue.SinisterStrike, "Envenom": rogue.Envenom, "Eviscerate": rogue.Eviscerate, "Rupture": rogue.Rupture,
			"Instant Poison": rogue.InstantPoison, "Deadly Poison": rogue.DeadlyPoison,
		} {
			result[name] = spell.DamageMultiplier * spell.DamageMultiplierAdditive
		}
		return result
	}
	without := multipliers(0, 0, 0, 0)
	const behind, abilities, poisons = "Ambush, Backstab, Garrote, Mutilate's main hand, Mutilate's off hand", ", Sinister Strike, Envenom, Eviscerate, Rupture", "Instant Poison, Deadly Poison"
	for _, tc := range []struct {
		talent string
		with   map[string]float64
		raised string
		bonus  float64
	}{
		{"Opportunity", multipliers(0, 0, 5, 0), behind, 1.2},
		{"Vile Poisons", multipliers(5, 0, 0, 0), poisons + ", Envenom", 1.2},
		{"Find Weakness", multipliers(0, 5, 0, 0), behind + abilities, 1.1},
		{"Dirty Deeds", multipliers(0, 0, 0, 2), behind + abilities, 1.2},
	} {
		for name := range without {
			want := 1.0
			if slices.Contains(strings.Split(tc.raised, ", "), name) {
				want = tc.bonus
			}
			if got := tc.with[name] / without[name]; !core.WithinToleranceFloat64(want, got, 1e-9) {
				t.Errorf("%s multiplies %s by %.3f, want %.3f", tc.talent, name, got, want)
			}
		}
	}
}

// Sinister Calling adds its percentage to the share of weapon damage Backstab and Hemorrhage do.
func TestSinisterCallingWeaponDamage(t *testing.T) {
	for rank := range 6 {
		_, rogue := newTalentsFight(fmt.Sprintf("--00000000000000100000%d", rank), nil, nil)
		bonus := 0.01 * float64(rank)
		for name, tc := range map[string]struct {
			spell *core.Spell
			want  float64
		}{"Backstab": {rogue.Backstab, 1.5 + bonus}, "Hemorrhage": {rogue.Hemorrhage, 1.1 + bonus}} {
			if got := tc.spell.DamageMultiplier * tc.spell.DamageMultiplierAdditive; !core.WithinToleranceFloat64(tc.want, got, 1e-9) {
				t.Errorf("rank %d: %s does %.3f of the weapon damage, want %.3f", rank, name, got, tc.want)
			}
		}
	}
}

// Dual Wield Specialization raises the damage of the off-hand weapon, so it multiplies with the talents that raise an ability.
func TestDualWieldSpecialization(t *testing.T) {
	const dagger = 28768
	_, rogue := newTalentsFight("000000000000000000001-000000000005000000000001-05",
		map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotMainHand: dagger, proto.ItemSlot_ItemSlotOffHand: dagger}, nil)
	for name, tc := range map[string]struct {
		spell *core.Spell
		want  float64
	}{
		"a white off-hand hit":              {rogue.AutoAttacks.OHAuto(), 1.5},
		"Shiv, Surprise Attacks":            {rogue.Shiv, 1.5 * 1.1},
		"Mutilate's off hand, Opportunity":  {rogue.MutilateOH, 1.5 * 1.2},
		"Mutilate's main hand, Opportunity": {rogue.MutilateMH, 1.2},
	} {
		if got := tc.spell.DamageMultiplier * tc.spell.DamageMultiplierAdditive; !core.WithinToleranceFloat64(tc.want, got, 1e-9) {
			t.Errorf("%s: does %.3f times its damage, want %.3f", name, got, tc.want)
		}
	}
}

// Mutilate does 50% more damage to a poisoned target, on top of the talents. This held before the talent multiplied, and guards that it still does.
func TestMutilateOnPoisonedTarget(t *testing.T) {
	const dagger, deadlyPoison = 28768, 27186
	sim, rogue := newPoisonFight(&proto.ConsumesSpec{OhImbueId: deadlyPoison}, "000000000000000000001-000000000005",
		map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotMainHand: dagger, proto.ItemSlot_ItemSlotOffHand: dagger}, nil)
	target := sim.Encounter.ActiveTargetUnits[0]
	poison := rogue.DeadlyPoison.Dot(target)
	damage := func(poisoned bool) float64 {
		metrics := &rogue.MutilateOH.SpellMetrics[target.UnitIndex]
		before := metrics.TotalDamage
		for range 10000 {
			if poison.Deactivate(sim); poisoned {
				poison.Apply(sim)
			}
			rogue.MutilateOH.SkipCastAndApplyEffects(sim, target)
		}
		return metrics.TotalDamage - before
	}
	if got := damage(true) / damage(false); !core.WithinToleranceFloat64(1.5, got, 0.03) {
		t.Errorf("Mutilate's off hand does %.3f times the damage to a poisoned target, want 1.5", got)
	}
}

// Cold Blood makes the next ability its spell mask names crit, both hits of Mutilate, and stays up for the others.
func TestColdBlood(t *testing.T) {
	const dagger = 28768
	sim, rogue := newTalentsFight("000000000000100000001--000000100000001",
		map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotMainHand: dagger, proto.ItemSlot_ItemSlotOffHand: dagger}, nil)
	target := sim.Encounter.ActiveTargetUnits[0]
	coldBlood := rogue.GetAura("Cold Blood")

	for name, tc := range map[string]struct {
		cast *core.Spell
		hits []*core.Spell
	}{
		"Mutilate":        {rogue.Mutilate, []*core.Spell{rogue.MutilateMH, rogue.MutilateOH}},
		"Sinister Strike": {rogue.SinisterStrike, []*core.Spell{rogue.SinisterStrike}},
		"Hemorrhage":      {rogue.Hemorrhage, []*core.Spell{rogue.Hemorrhage}},
		"Garrote":         {rogue.Garrote, nil},
		"Rupture":         {rogue.Rupture, nil},
		"Expose Armor":    {rogue.ExposeArmor, nil},
	} {
		landed := func() (total int32) {
			m := tc.cast.SpellMetrics[target.UnitIndex]
			return m.Casts - m.Misses - m.Dodges - m.Parries
		}
		for range 50 {
			rogue.AddComboPoints(sim, 5, rogue.Backstab.ComboPointMetrics())
			coldBlood.Activate(sim)
			before := landed()
			tc.cast.SkipCastAndApplyEffects(sim, target)
			if landed() > before && coldBlood.IsActive() != (tc.hits == nil) {
				t.Errorf("%s: Cold Blood is up %t after the hit", name, coldBlood.IsActive())
				break
			}
		}
		for _, hit := range tc.hits {
			if m := hit.SpellMetrics[target.UnitIndex]; m.Crits < 9*m.Hits || m.Crits == 0 { // The boss takes 4.8% off the crit chance.
				t.Errorf("%s with Cold Blood: %d normal hits and %d crits of %s", name, m.Hits, m.Crits, hit.ActionID)
			}
		}
	}
}

// Like Backstab, Mutilate needs the rogue behind the target.
func TestMutilateFromBehind(t *testing.T) {
	const dagger = 28768
	sim, rogue := newTalentsFight("000000000000000000001",
		map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotMainHand: dagger, proto.ItemSlot_ItemSlotOffHand: dagger}, nil)
	for _, inFront := range []bool{false, true} {
		rogue.PseudoStats.InFrontOfTarget = inFront
		for _, spell := range []*core.Spell{rogue.Mutilate, rogue.Backstab} {
			if got := spell.CanCast(sim, sim.Encounter.ActiveTargetUnits[0]); got == inFront {
				t.Errorf("%s, in front of the target %t: castable %t", spell.ActionID, inFront, got)
			}
		}
	}
}

// Shadowstep halves the threat of the next ability.
func TestShadowstepThreat(t *testing.T) {
	sim, rogue := newTalentsFight("--0000000000000000000001", nil, nil)
	target := sim.Encounter.ActiveTargetUnits[0]
	metrics := &rogue.SinisterStrike.SpellMetrics[target.UnitIndex]
	threatPerDamage := func(shadowstep bool) float64 {
		damage, threat := metrics.TotalDamage, metrics.TotalThreat
		for range 50 {
			if shadowstep {
				rogue.Shadowstep.SkipCastAndApplyEffects(sim, target)
			}
			rogue.SinisterStrike.SkipCastAndApplyEffects(sim, target)
		}
		return (metrics.TotalThreat - threat) / (metrics.TotalDamage - damage)
	}
	if got := threatPerDamage(true) / threatPerDamage(false); !core.WithinToleranceFloat64(0.5, got, 1e-9) {
		t.Errorf("Shadowstep multiplies threat by %.3f, want 0.5", got)
	}
}

// A rogue with Blade Flurry up on the first of two targets.
func newBladeFlurryFight() (*core.Simulation, *Rogue, []*core.Unit) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, Spec: DefaultOptions, TalentsString: "-00000000000001",
			Equipment: &proto.EquipmentSpec{}, Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget(), core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	rogue := sim.Raid.Parties[0].Players[0].(*Rogue)
	rogue.BladeFlurryAura.Activate(sim)
	return sim, rogue, sim.Encounter.ActiveTargetUnits
}

// Blade Flurry (13877) lacks Can Proc From Procs: it copies a white hit, not the hit of a proc.
func TestBladeFlurryIgnoresProcs(t *testing.T) {
	sim, rogue, targets := newBladeFlurryFight()
	copies := &rogue.GetSpell(core.ActionID{SpellID: 22482}).SpellMetrics[targets[1].UnitIndex].Hits

	swing := rogue.AutoAttacks.MHAuto()
	for _, tc := range []struct {
		name  string
		flags core.SpellFlag
		want  int32
	}{
		{"a white hit", core.SpellFlagNone, 1},
		{"the hit of a proc", core.SpellFlagProc, 0},
	} {
		before := *copies
		swing.Flags |= tc.flags
		rogue.OnSpellHitDealt(sim, swing, &core.SpellResult{Target: targets[0], Outcome: core.OutcomeHit, Damage: 100})
		if got := *copies - before; got != tc.want {
			t.Errorf("%s: %d copies, want %d", tc.name, got, tc.want)
		}
	}
}

// Blade Flurry's copy pays the second target's armor in place of the first's, also of an Envenom, which paid none. It takes the second's percent damage
// taken, but no flat one (EV-0050).
func TestBladeFlurryCopyDamage(t *testing.T) {
	for _, tc := range []struct {
		name string
		set  func(second *core.Unit)
		want float64
	}{
		{"nothing more", func(_ *core.Unit) {}, 1},
		{"4% more damage taken", func(second *core.Unit) {
			second.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexPhysical] *= 1.04
		}, 1.04},
		{"42 more damage taken", func(second *core.Unit) { second.PseudoStats.BonusPhysicalDamageTaken += 42 }, 1},
	} {
		sim, rogue, targets := newBladeFlurryFight()
		first, second := targets[0], targets[1]
		first.AddStatDynamic(sim, stats.Armor, -3000)
		tc.set(second)
		copied := rogue.GetSpell(core.ActionID{SpellID: 22482})
		armor := func(target *core.Unit) float64 {
			return rogue.AttackTables[target.UnitIndex].GetArmorDamageModifier(copied)
		}
		want := 100 / armor(first) * armor(second) * tc.want
		for name, hit := range map[string]*core.Spell{"white hit": rogue.AutoAttacks.MHAuto(), "Envenom": rogue.Envenom} {
			metrics := &copied.SpellMetrics[second.UnitIndex]
			before := metrics.TotalDamage
			rogue.OnSpellHitDealt(sim, hit, &core.SpellResult{Target: first, Outcome: core.OutcomeHit, Damage: 100})
			if dealt := metrics.TotalDamage - before; !core.WithinToleranceFloat64(want, dealt, 1e-9) {
				t.Errorf("second target with %s: %s copied for %.3f, want %.3f", tc.name, name, dealt, want)
			}
			if metrics.Casts != 0 || copied.SpellMetrics[first.UnitIndex].Casts != 0 {
				t.Errorf("%s: the copy counts as %d casts on its target and %d on the first, want 0", name, metrics.Casts, copied.SpellMetrics[first.UnitIndex].Casts)
			}
		}
	}
}

// Shadowstep raises the damage of the next ability by 20%, but not that of Shiv.
func TestShadowstepDamage(t *testing.T) {
	sim, rogue := newTalentsFight("--0000000000000000000001", nil, nil)
	for name, tc := range map[string]struct {
		spell *core.Spell
		want  float64
	}{"Sinister Strike": {rogue.SinisterStrike, 1.2}, "Garrote": {rogue.Garrote, 1.2}, "Shiv": {rogue.Shiv, 1}} {
		before := tc.spell.DamageMultiplierAdditive
		rogue.ShadowstepAura.Activate(sim)
		if got := tc.spell.DamageMultiplierAdditive / before; !core.WithinToleranceFloat64(tc.want, got, 1e-9) {
			t.Errorf("Shadowstep multiplies the damage of %s by %.2f, want %.2f", name, got, tc.want)
		}
		rogue.ShadowstepAura.Deactivate(sim)
	}
}

// Unused, Premeditation takes back only the points it added.
func TestPremeditationTakesBackWhatItAdded(t *testing.T) {
	for points := range int32(6) {
		sim, rogue := newTalentsFight("--0000000000000000001", nil, nil)
		rogue.StealthAura.Activate(sim)
		rogue.AddComboPoints(sim, points, rogue.Backstab.ComboPointMetrics())
		rogue.Premeditation.Cast(sim, sim.Encounter.ActiveTargetUnits[0])
		if got, want := rogue.ComboPoints(), min(points+2, 5); got != want {
			t.Fatalf("%d combo points after Premeditation at %d, want %d", got, points, want)
		}
		core.StepFor(t, sim, 11*time.Second)
		if got := rogue.ComboPoints(); got != points {
			t.Errorf("%d combo points 11 seconds after Premeditation at %d, want %d", got, points, points)
		}
	}
}

// Four pieces of Slayer's Armor raise the two hits of Mutilate by 6%.
func TestSlayersArmorMutilate(t *testing.T) {
	gear := map[proto.ItemSlot]int32{
		proto.ItemSlot_ItemSlotHands: 31026, proto.ItemSlot_ItemSlotHead: 31027, proto.ItemSlot_ItemSlotChest: 31028, proto.ItemSlot_ItemSlotLegs: 31029,
	}
	_, rogue := newTalentsFight("000000000000000000001", gear, nil)
	for name, spell := range map[string]*core.Spell{"main hand": rogue.MutilateMH, "off hand": rogue.MutilateOH, "Sinister Strike": rogue.SinisterStrike} {
		if got := spell.DamageMultiplier * spell.DamageMultiplierAdditive; !core.WithinToleranceFloat64(1.06, got, 1e-9) {
			t.Errorf("%s: does %.3f times its damage, want 1.06", name, got)
		}
	}
}

// A Blood Elf rogue gets 10 energy for each charge of Mana Tap, and both racials end Stealth.
func TestBloodElfRogueRacials(t *testing.T) {
	target := core.NewDefaultTarget()
	target.UnitClass = proto.Class_ClassPaladin
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassRogue, Race: proto.Race_RaceBloodElf, Spec: DefaultOptions,
			Equipment: &proto.EquipmentSpec{}, Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 3600, Targets: []*proto.Target{target}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	sim.PrePull()
	sim.Step()
	rogue := sim.Raid.Parties[0].Players[0].(*Rogue)

	cast := func(spellID int32) {
		spell := rogue.GetSpell(core.ActionID{SpellID: spellID})
		if spell == nil {
			t.Fatalf("a Blood Elf rogue has no spell %d", spellID)
		}
		rogue.GCD.Reset()
		spell.CD.Reset()
		rogue.StealthAura.Activate(sim)
		if !spell.Cast(sim, rogue.CurrentTarget) {
			t.Fatalf("spell %d cannot be cast", spellID)
		}
		if rogue.IsStealthed() {
			t.Errorf("spell %d keeps Stealth", spellID)
		}
	}

	rogue.SpendEnergy(sim, rogue.CurrentEnergy(), rogue.EnergyRefundMetrics)
	cast(25046)
	if got := rogue.CurrentEnergy(); got != 0 {
		t.Errorf("Arcane Torrent gives %.0f energy without a charge, want 0", got)
	}
	manaTapAura := rogue.GetSpell(core.ActionID{SpellID: 28734}).RelatedSelfBuff
	for manaTapAura.GetStacks() < 3 {
		cast(28734)
	}
	cast(25046)
	if got := rogue.CurrentEnergy(); got != 30 {
		t.Errorf("Arcane Torrent gives %.0f energy with three charges, want 30", got)
	}
}

// Shiv is in the spell mask of Shadowstep's threat buff (44373) and not in that of the damage buff (36563), so it uses up the
// threat buff alone. Expose Armor is in neither.
func TestShadowstepUsedUp(t *testing.T) {
	sim, rogue := newTalentsFight("--0000000000000000000001", nil, nil)
	target := sim.Encounter.ActiveTargetUnits[0]
	threat := rogue.GetAura("Shadowstep - Threat")
	for name, tc := range map[string]struct {
		spell          *core.Spell
		damage, threat bool
	}{"Sinister Strike": {rogue.SinisterStrike, false, false}, "Shiv": {rogue.Shiv, true, false}, "Expose Armor": {rogue.ExposeArmor, true, true}} {
		rogue.Shadowstep.SkipCastAndApplyEffects(sim, target)
		rogue.OnSpellHitDealt(sim, tc.spell, &core.SpellResult{Target: target, Outcome: core.OutcomeHit, Damage: 100})
		if rogue.ShadowstepAura.IsActive() != tc.damage || threat.IsActive() != tc.threat {
			t.Errorf("after %s: damage buff %v and threat buff %v, want %v and %v", name, rogue.ShadowstepAura.IsActive(), threat.IsActive(), tc.damage, tc.threat)
		}
	}
}
