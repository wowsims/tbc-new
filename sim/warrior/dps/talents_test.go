package dps

import (
	"fmt"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
	"github.com/wowsims/tbc/sim/warrior"
	googleProto "google.golang.org/protobuf/proto"
)

// A warrior at the start of a long fight, who only swings, with a weapon in hand and another in the swap set.
func newTalentsFight(talents string, weapon, swapWeapon int32) (*core.Simulation, *DpsWarrior) {
	return newTalentsFightOn(1, talents, weapon, swapWeapon)
}

func newTalentsFightOn(targets int, talents string, weapon, swapWeapon int32) (*core.Simulation, *DpsWarrior) {
	mainHand := func(id int32) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotMainHand].Id = id
		return items
	}
	encounterTargets := make([]*proto.Target, targets)
	for i := range encounterTargets {
		encounterTargets[i] = core.NewDefaultTarget()
	}
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, Spec: DefaultOptions, TalentsString: talents,
			Equipment:      &proto.EquipmentSpec{Items: mainHand(weapon)},
			EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: mainHand(swapWeapon)},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 3600, Targets: encounterTargets},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	sim.PrePull()
	sim.Step()
	return sim, sim.Raid.Parties[0].Players[0].(*DpsWarrior)
}

// Improved Mortal Strike takes 0.2 seconds a rank off the cooldown.
func TestImprovedMortalStrikeCooldown(t *testing.T) {
	for rank := range 6 {
		_, warrior := newTalentsFight(fmt.Sprintf("000000000000000000010%d", rank), 28438, 28749)
		if got, want := warrior.MortalStrike.CD.Duration, 6*time.Second-time.Duration(rank)*200*time.Millisecond; got != want {
			t.Errorf("rank %d: Mortal Strike has a cooldown of %s, want %s", rank, got, want)
		}
	}
}

// Mace and Sword Specialization follow the weapon in hand through a swap.
func TestWeaponSpecializationsAfterSwap(t *testing.T) {
	const mace, sword = 28438, 28749
	sim, warrior := newTalentsFight("000000000000055", mace, sword)
	target := sim.Encounter.ActiveTargetUnits[0]
	maceProc := warrior.GetSpell(core.ActionID{SpellID: 5530})
	extraSwing := warrior.GetSpell(warrior.AutoAttacks.MHConfig().ActionID.WithTag(12281))

	for _, tc := range []struct {
		set    proto.APLActionItemSwap_SwapSet
		weapon string
		isMace bool
	}{
		{proto.APLActionItemSwap_Main, "mace", true},
		{proto.APLActionItemSwap_Swap1, "sword", false},
		{proto.APLActionItemSwap_Main, "mace again", true},
	} {
		warrior.ItemSwap.SwapItems(sim, tc.set, false)
		maceBefore, swordBefore := maceProc.SpellMetrics[target.UnitIndex].Casts, extraSwing.SpellMetrics[target.UnitIndex].Casts
		core.StepFor(t, sim, 15*time.Minute)
		maceProcs, swordProcs := maceProc.SpellMetrics[target.UnitIndex].Casts-maceBefore, extraSwing.SpellMetrics[target.UnitIndex].Casts-swordBefore
		if (maceProcs > 0) != tc.isMace || (swordProcs > 0) == tc.isMace {
			t.Errorf("%s: %d Mace Specialization procs and %d extra swings", tc.weapon, maceProcs, swordProcs)
		}
	}
}

// Unbridled Wrath keeps its procs a minute through a swap to a slower weapon.
func TestUnbridledWrathAfterSwap(t *testing.T) {
	const dragonmaw, stormherald = 28438, 28442
	sim, warrior := newTalentsFight("-0005", dragonmaw, stormherald)
	for _, set := range []proto.APLActionItemSwap_SwapSet{proto.APLActionItemSwap_Main, proto.APLActionItemSwap_Swap1, proto.APLActionItemSwap_Main} {
		warrior.ItemSwap.SwapItems(sim, set, false)
		speed := warrior.AutoAttacks.MH().SwingSpeed
		if got, want := warrior.GetAura("Unbridled Wrath").Dpm.Chance(core.ProcMaskMeleeMHAuto, sim), 15*speed/60; !core.WithinToleranceFloat64(want, got, 1e-9) {
			t.Errorf("%s, a swing every %.1f s: %.1f%% chance, want %.1f%%", set, speed, got*100, want*100)
		}
	}
}

// Two-Handed Weapon Specialization raises all physical damage done with a two-hander in hand, white hits and bleeds too.
func TestTwoHandedWeaponSpecialization(t *testing.T) {
	const sword, twoHandedSword = 28749, 28429
	sim, warrior := newTalentsFight("00000000350000000001", twoHandedSword, sword)
	spells := map[string]*core.Spell{
		"white hit": warrior.AutoAttacks.MHAuto(), "Mortal Strike": warrior.MortalStrike, "Rend": warrior.Rend,
		"Deep Wounds": warrior.DeepWounds, "Whirlwind": warrior.GetSpell(core.ActionID{SpellID: 1680, Tag: 1}),
	}
	for _, tc := range []struct {
		set  proto.APLActionItemSwap_SwapSet
		want float64
	}{
		{proto.APLActionItemSwap_Main, 1.05},
		{proto.APLActionItemSwap_Swap1, 1},
	} {
		warrior.ItemSwap.SwapItems(sim, tc.set, false)
		for name, spell := range spells {
			if got := spell.DamageMultiplier * spell.DamageMultiplierAdditive; !core.WithinToleranceFloat64(tc.want, got, 1e-9) {
				t.Errorf("%s: %s does %.3f times its damage, want %.3f", tc.set, name, got, tc.want)
			}
		}
	}
}

// Improved Charge adds 3 rage a rank to the 15 of Charge, four pieces of Bold Armor add 5, in every iteration.
func TestChargeRage(t *testing.T) {
	const charge = 11578
	boldArmor := map[proto.ItemSlot]int32{
		proto.ItemSlot_ItemSlotHead: 28350, proto.ItemSlot_ItemSlotShoulder: 27803, proto.ItemSlot_ItemSlotChest: 28205, proto.ItemSlot_ItemSlotHands: 27475,
	}
	options := googleProto.Clone(DefaultOptions.DpsWarrior).(*proto.DpsWarrior)
	options.Options.ClassOptions.DefaultStance = proto.WarriorStance_WarriorStanceBattle

	for _, tc := range []struct {
		talents string
		gear    map[proto.ItemSlot]int32
		want    float64
	}{
		{"", nil, 15},
		{"0001", nil, 18},
		{"0002", nil, 21},
		{"0002", boldArmor, 26},
	} {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for slot := range items {
			items[slot] = &proto.ItemSpec{Id: tc.gear[proto.ItemSlot(slot)]}
		}
		result := core.RunRaidSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, Spec: &proto.Player_DpsWarrior{DpsWarrior: options}, TalentsString: tc.talents,
				Equipment: &proto.EquipmentSpec{Items: items}, DistanceFromTarget: 20,
				Rotation: core.APLRotationFromJsonString(`{"type": "TypeAPL", "prepullActions": [
					{"action": {"castSpell": {"spellId": {"spellId": 11578}}}, "doAtValue": {"const": {"val": "-1s"}}}
				]}`),
			}, nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 10, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 3, RandomSeed: 101},
		})
		if result.Error != nil {
			t.Fatal(result.Error.Message)
		}
		gain := 0.0
		for _, resource := range result.RaidMetrics.Parties[0].Players[0].Resources {
			if resource.Id.GetSpellId() == charge {
				gain += resource.Gain / 3
			}
		}
		if !core.WithinToleranceFloat64(tc.want, gain, 1e-6) {
			t.Errorf("talents %q, %d pieces of Bold Armor: Charge gives %.1f rage, want %.1f", tc.talents, len(tc.gear), gain, tc.want)
		}
	}
}

// Overpower's window opens when the current target dodges, and lasts until another one does. It does not move to a new target.
func TestOverpowerTarget(t *testing.T) {
	sim, war := newTalentsFightOn(2, "", 28438, 28438)
	war.Stance = warrior.BattleStance
	overpower := war.GetSpell(core.ActionID{SpellID: 11585})
	targets := sim.Encounter.ActiveTargetUnits
	dodge := func(target *core.Unit) {
		war.OnSpellHitDealt(sim, war.AutoAttacks.MHAuto(), &core.SpellResult{Target: target, Outcome: core.OutcomeDodge})
	}
	check := func(when string, first, second, aura bool) {
		war.AddRage(sim, 100, war.RageRefundMetrics)
		if got := [3]bool{overpower.CanCast(sim, targets[0]), overpower.CanCast(sim, targets[1]), war.HasActiveAura("Overpower Aura")}; got != [3]bool{first, second, aura} {
			t.Errorf("%s: castable on target 1, on target 2, aura up: %v, want %v", when, got, [3]bool{first, second, aura})
		}
	}
	dodge(targets[1])
	check("target 2 dodged", false, false, false)
	dodge(targets[0])
	check("target 1 dodged", true, false, true)
	war.CurrentTarget = targets[1]
	if overpower.CanCast(sim, war.CurrentTarget) {
		t.Error("castable on target 2 after a change of target")
	}
	war.CurrentTarget = targets[0]
	dodge(targets[1])
	check("target 2 dodged after target 1", false, false, false)
}

// The stances each ability works in, and Overpower's window after a dodge.
func TestAbilityConditions(t *testing.T) {
	const talents = "-0000000000001" // Sweeping Strikes
	sim, war := newTalentsFightOn(2, talents, 28438, 28438)
	target := sim.Encounter.ActiveTargetUnits[0]
	castable := func(mask int64) bool {
		for _, spell := range war.Spellbook {
			if spell.Matches(mask) {
				war.AddRage(sim, 100, war.RageRefundMetrics)
				return spell.CanCast(sim, target)
			}
		}
		t.Fatalf("no spell with mask %d", mask)
		return false
	}
	battle, defensive, berserker := warrior.BattleStance, warrior.DefensiveStance, warrior.BerserkerStance
	for _, tc := range []struct {
		name    string
		mask    int64
		dodged  bool
		stances warrior.Stance
	}{
		{"Hamstring", warrior.SpellMaskHamstring, false, battle | berserker},
		{"Thunder Clap", warrior.SpellMaskThunderClap, false, battle | defensive},
		{"Sweeping Strikes", warrior.SpellMaskSweepingStrikes, false, battle | berserker},
		{"Overpower without a dodge", warrior.SpellMaskOverpower, false, 0},
		{"Overpower after a dodge", warrior.SpellMaskOverpower, true, battle},
	} {
		if tc.dodged {
			war.OnSpellHitDealt(sim, war.AutoAttacks.MHAuto(), &core.SpellResult{Target: target, Outcome: core.OutcomeDodge})
		}
		for _, stance := range []warrior.Stance{battle, defensive, berserker} {
			war.Stance = stance
			if got, want := castable(tc.mask), tc.stances&stance != 0; got != want {
				t.Errorf("%s in stance %d: castable %t, want %t", tc.name, stance, got, want)
			}
		}
	}
}

// Sweeping Strikes gives Whirlwind an extra hit on a second target, not on a lone one. Thunder Clap is no melee attack: it gets none.
func TestSweepingStrikesExtraHit(t *testing.T) {
	whirlwind, thunderClap := core.ActionID{SpellID: 1680, Tag: 1}, core.ActionID{SpellID: 25264}
	for _, tc := range []struct {
		ability core.ActionID
		targets int
		want    bool
	}{{whirlwind, 1, false}, {whirlwind, 2, true}, {thunderClap, 2, false}} {
		sim, war := newTalentsFightOn(tc.targets, "-0000000000001", 28429, 28429)
		war.SweepingStrikesAura.Activate(sim)
		war.SweepingStrikesAura.SetStacks(sim, 10)
		ability := war.GetSpell(tc.ability)
		for range 20 {
			ability.SkipCastAndApplyEffects(sim, sim.Encounter.ActiveTargetUnits[0])
		}
		if hits := war.SweepingStrikesNormalizedAttack.SpellMetrics; (hits[0].Hits+hits[len(hits)-1].Hits > 0) != tc.want {
			t.Errorf("%s, %d targets: %d extra hits", tc.ability, tc.targets, hits[0].Hits)
		}
		if used := war.SweepingStrikesAura.GetStacks() < 10; used != tc.want {
			t.Errorf("%s, %d targets: %d of 10 charges are left", tc.ability, tc.targets, war.SweepingStrikesAura.GetStacks())
		}
	}
}

// The copied hit of Sweeping Strikes pays the second target's armor in place of the first's and takes the second's percent damage taken, but no flat one
// (EV-0050).
func TestSweepingStrikesCopyDamage(t *testing.T) {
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
		sim, war := newTalentsFightOn(2, "-0000000000001", 28429, 28429)
		first, second := sim.Encounter.ActiveTargetUnits[0], sim.Encounter.ActiveTargetUnits[1]
		tc.set(second)
		copied := war.GetSpell(war.SweepingStrikesNormalizedAttack.ActionID.WithTag(0))
		war.SweepingStrikesAura.Activate(sim)
		war.SweepingStrikesAura.SetStacks(sim, 10)
		war.OnSpellHitDealt(sim, war.AutoAttacks.MHAuto(), &core.SpellResult{
			Target: first, Outcome: core.OutcomeHit, Damage: 100, PostOutcomeDamage: 100, ArmorAndResistanceMultiplier: 0.5,
		})
		armor := war.AttackTables[second.UnitIndex].GetArmorDamageModifier(copied)
		if dealt, want := copied.SpellMetrics[second.UnitIndex].TotalDamage, 200*armor*tc.want; armor >= 1 || !core.WithinToleranceFloat64(want, dealt, 1e-9) {
			t.Errorf("second target with %s: a copy of %.3f, want %.3f", tc.name, dealt, want)
		}
	}
}

// The second target's health decides which hit of Sweeping Strikes an Execute brings: above 20% the weapon strike, at or below it the copy (EV-0052).
// Every target reaches 20% at one time, so both cases read a copy of the first target from before it.
func TestSweepingStrikesOnExecuteFollowsTheSecondTargetsHealth(t *testing.T) {
	for _, tc := range []struct {
		name            string
		inExecute       bool
		strikes, copies int32
	}{{"above 20%", false, 1, 0}, {"at 20%", true, 0, 1}} {
		sim, war := newTalentsFightOn(2, "-0000000000001", 28429, 28429)
		first, second := *sim.Encounter.ActiveTargetUnits[0], sim.Encounter.ActiveTargetUnits[1]
		if tc.inExecute {
			core.StepFor(t, sim, time.Duration((1-sim.Encounter.ExecuteProportion_20)*float64(sim.Duration))-sim.CurrentTime)
		}
		if first.IsExecutePhase20() || second.IsExecutePhase20() != tc.inExecute {
			t.Fatalf("%s: the first target is at or below 20%%: %v, the second: %v", tc.name, first.IsExecutePhase20(), second.IsExecutePhase20())
		}
		strike, copied := war.SweepingStrikesNormalizedAttack, war.GetSpell(war.SweepingStrikesNormalizedAttack.ActionID.WithTag(0))
		strikes, copies := strike.SpellMetrics[second.UnitIndex].Casts, copied.SpellMetrics[second.UnitIndex].Casts
		war.SweepingStrikesAura.Activate(sim)
		war.SweepingStrikesAura.SetStacks(sim, 10)
		war.OnSpellHitDealt(sim, war.GetSpell(core.ActionID{SpellID: 25236}), &core.SpellResult{
			Target: &first, Outcome: core.OutcomeHit, Damage: 100, PostOutcomeDamage: 100, ArmorAndResistanceMultiplier: 1,
		})
		strikes, copies = strike.SpellMetrics[second.UnitIndex].Casts-strikes, copied.SpellMetrics[second.UnitIndex].Casts-copies
		if strikes != tc.strikes || copies != tc.copies || war.SweepingStrikesAura.GetStacks() != 9 {
			t.Errorf("%s: an Execute brings %d strikes and %d copies and leaves %d charges, want %d, %d and 9",
				tc.name, strikes, copies, war.SweepingStrikesAura.GetStacks(), tc.strikes, tc.copies)
		}
	}
}

// Every melee attack uses one of Enrage's 12 charges a target, a missed or dodged one too, but not the copied hit of Sweeping Strikes.
// A crit taken gives them back.
func TestEnrageCharges(t *testing.T) {
	sim, war := newTalentsFight("-0000000000501", 28438, 28438)
	target := sim.Encounter.ActiveTargetUnits[0]
	swing := war.AutoAttacks.MHAuto()
	crit := func() {
		war.OnSpellHitTaken(sim, target.AutoAttacks.MHAuto(), &core.SpellResult{Target: &war.Unit, Outcome: core.OutcomeCrit, Damage: 1})
		core.StepFor(t, sim, 100*time.Millisecond)
	}
	crit()
	if stacks := war.EnrageAura.GetStacks(); stacks != 12 {
		t.Fatalf("Enrage has %d charges after a crit, want 12", stacks)
	}
	for i, outcome := range []core.HitOutcome{core.OutcomeHit, core.OutcomeMiss, core.OutcomeDodge, core.OutcomeCrit} {
		war.OnSpellHitDealt(sim, swing, &core.SpellResult{Target: target, Outcome: outcome})
		if stacks, want := war.EnrageAura.GetStacks(), int32(11-i); stacks != want {
			t.Errorf("Enrage has %d charges after attack %d, want %d", stacks, i+1, want)
		}
	}
	strike, copied := war.SweepingStrikesNormalizedAttack, war.GetSpell(war.SweepingStrikesNormalizedAttack.ActionID.WithTag(0))
	for _, tc := range []struct {
		name  string
		spell *core.Spell
		hits  int
		want  int32
	}{
		{"a Cleave on two targets", war.GetSpell(core.ActionID{SpellID: 25231}), 2, 6},
		{"a copied hit of Sweeping Strikes", copied, 1, 6},
		{"a weapon strike of Sweeping Strikes", strike, 1, 5},
		{"the off hand of Whirlwind", war.GetSpell(core.ActionID{SpellID: 1680, Tag: 2}), 1, 5},
	} {
		for range tc.hits {
			war.OnSpellHitDealt(sim, tc.spell, &core.SpellResult{Target: target, Outcome: core.OutcomeHit})
		}
		if stacks := war.EnrageAura.GetStacks(); stacks != tc.want {
			t.Errorf("Enrage has %d charges after %s, want %d", stacks, tc.name, tc.want)
		}
	}
	crit()
	if stacks := war.EnrageAura.GetStacks(); stacks != 12 {
		t.Errorf("Enrage has %d charges after another crit, want 12", stacks)
	}
}

// A crit taken from an attack, a shot or a spell starts Enrage. A proc's crit and a hit do not (EV-0049).
func TestEnrageTriggers(t *testing.T) {
	sim, war := newTalentsFight("-0000000000501", 28438, 28438)
	target := sim.Encounter.ActiveTargetUnits[0]
	for _, tc := range []struct {
		name    string
		spell   *core.Spell
		outcome core.HitOutcome
		want    bool
	}{
		{"swing that crits", target.AutoAttacks.MHAuto(), core.OutcomeCrit, true},
		{"shot that crits", &core.Spell{Unit: target, ProcMask: core.ProcMaskRangedSpecial}, core.OutcomeCrit, true},
		{"spell that crits", &core.Spell{Unit: target, ProcMask: core.ProcMaskSpellDamage}, core.OutcomeCrit, true},
		{"spell that hits", &core.Spell{Unit: target, ProcMask: core.ProcMaskSpellDamage}, core.OutcomeHit, false},
		{"proc that crits", &core.Spell{Unit: target, ProcMask: core.ProcMaskSpellDamage, Flags: core.SpellFlagProc}, core.OutcomeCrit, false},
	} {
		war.EnrageAura.Deactivate(sim)
		war.OnSpellHitTaken(sim, tc.spell, &core.SpellResult{Target: &war.Unit, Outcome: tc.outcome, Damage: 1})
		core.StepFor(t, sim, 100*time.Millisecond)
		if war.EnrageAura.IsActive() != tc.want {
			t.Errorf("Enrage is active after a %s: %v, want %v", tc.name, war.EnrageAura.IsActive(), tc.want)
		}
	}
	war.EnrageAura.Deactivate(sim)
	war.OnPeriodicDamageTaken(sim, &core.Spell{Unit: target, ProcMask: core.ProcMaskSpellDamage}, &core.SpellResult{Target: &war.Unit, Outcome: core.OutcomeCrit, Damage: 1})
	core.StepFor(t, sim, 100*time.Millisecond)
	if war.EnrageAura.IsActive() {
		t.Error("Enrage is active after a tick that crits")
	}
}

// The shipped rotations reach a target 25 yards away with any rage at the start, by Intercept if it can be paid and on foot if not.
func TestRotationsReachTheTarget(t *testing.T) {
	arms, fury := dpsWarriorSuite(), dpsWarriorSuite()
	arms.Talents, arms.Rotation = DefaultArmsTalents, core.GetAplRotation("../../../ui/specs/warrior/dps/apls", "arms")
	for _, config := range []core.CharacterSuiteConfig{arms, fury} {
		for _, startingRage := range []float64{0, 5, 10, 50} {
			options := googleProto.Clone(DefaultOptions.DpsWarrior).(*proto.DpsWarrior)
			options.Options.ClassOptions.StartingRage = startingRage
			result := core.RunRaidSim(&proto.RaidSimRequest{
				Raid: core.SinglePlayerRaidProto(&proto.Player{
					Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, Spec: &proto.Player_DpsWarrior{DpsWarrior: options}, TalentsString: config.Talents,
					Equipment: config.GearSet.GearSet, Rotation: config.Rotation.Rotation, DistanceFromTarget: 25,
				}, nil, nil, nil),
				Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
				SimOptions: &proto.SimOptions{Iterations: 10, RandomSeed: 101},
			})
			if result.Error != nil {
				t.Fatal(result.Error.Message)
			}
			intercepts := int32(0)
			for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
				if action.Id.GetSpellId() == 25275 {
					intercepts += action.Targets[0].Casts
				}
			}
			if dps := result.RaidMetrics.Dps.Avg; dps < 200 || (intercepts > 0) != (startingRage >= 10) {
				t.Errorf("%s from %.0f rage: %.0f DPS, %d Intercepts", config.Rotation.Label, startingRage, dps, intercepts)
			}
		}
	}
}

// Intercept costs 10 rage.
func TestInterceptCost(t *testing.T) {
	sim, war := newTalentsFight("", 28438, 28438)
	target := sim.Encounter.ActiveTargetUnits[0]
	intercept := war.GetSpell(core.ActionID{SpellID: 25275})
	war.DistanceFromTarget = 20
	war.SpendRage(sim, war.CurrentRage(), war.RageRefundMetrics)
	for _, rage := range []float64{9, 1} {
		war.AddRage(sim, rage, war.RageRefundMetrics)
		if got, want := intercept.CanCast(sim, target), war.CurrentRage() >= 10; got != want {
			t.Errorf("%.0f rage: castable %t, want %t", war.CurrentRage(), got, want)
		}
	}
}

// Improved Berserker Rage gives 5 rage a rank with Berserker Rage, in every iteration.
func TestImprovedBerserkerRage(t *testing.T) {
	const berserkerRage = 18499
	for rank := range 3 {
		result := core.RunRaidSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, Spec: DefaultOptions, TalentsString: fmt.Sprintf("-00000000000000%d", rank),
				Equipment: &proto.EquipmentSpec{},
				Rotation: core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [
					{"action": {"castSpell": {"spellId": {"spellId": 18499}}}}
				]}`),
			}, nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 10, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 3, RandomSeed: 101},
		})
		if result.Error != nil {
			t.Fatal(result.Error.Message)
		}
		gain := 0.0
		for _, resource := range result.RaidMetrics.Parties[0].Players[0].Resources {
			if resource.Id.GetSpellId() == berserkerRage {
				gain += resource.Gain / 3
			}
		}
		if want := 5 * float64(rank); !core.WithinToleranceFloat64(want, gain, 1e-6) {
			t.Errorf("rank %d: Berserker Rage gives %.1f rage, want %.1f", rank, gain, want)
		}
	}
}

// Deep Wounds does 20% a rank of the average weapon damage in 4 ticks. A crit restarts it and what was left is lost. Damage bonuses
// count twice, a weapon specialization once.
func TestDeepWounds(t *testing.T) {
	const twoHandedSword = 28429
	for _, tc := range []struct {
		name    string
		talents string
		buff    string
		want    float64
	}{
		{"rank 1", "000000001", "", 0.2},
		{"rank 3", "000000003", "", 0.6},
		{"rank 3, Two-Handed Weapon Specialization", "0000000035", "", 0.6 * 1.05},
		{"rank 3, Death Wish", "0000000030001", "Death Wish", 0.6 * 1.2 * 1.2},
		{"rank 3, Enrage", "000000003-00000000005", "Enrage", 0.6 * 1.25 * 1.25},
	} {
		sim, war := newTalentsFight(tc.talents, twoHandedSword, twoHandedSword)
		target := sim.Encounter.ActiveTargetUnits[0]
		if tc.buff != "" {
			war.GetAura(tc.buff).Activate(sim)
		}
		dot := war.DeepWounds.Dot(target)
		war.DeepWounds.Cast(sim, target)
		if ticks := dot.RemainingTicks(); ticks != 4 || dot.Duration != 12*time.Second {
			t.Errorf("%s: %d ticks in %s, want 4 in 12s", tc.name, ticks, dot.Duration)
		}
		average := war.AutoAttacks.MH().CalculateAverageWeaponDamage(war.DeepWounds.MeleeAttackPower(target))
		damage := dot.SnapshotBaseDamage * dot.SnapshotAttackerMultiplier * 4
		if got := damage / average; !core.WithinToleranceFloat64(tc.want, got, 1e-9) {
			t.Errorf("%s: %.3f of the average weapon damage, want %.3f", tc.name, got, tc.want)
		}
		tick := dot.SnapshotBaseDamage
		if war.DeepWounds.Cast(sim, target); dot.SnapshotBaseDamage != tick || dot.RemainingTicks() != 4 {
			t.Errorf("%s: a second crit makes %d ticks of %.1f, want 4 of %.1f", tc.name, dot.RemainingTicks(), dot.SnapshotBaseDamage, tick)
		}
	}
}

// Retaliation's hit (20240) is a special attack: it uses no charge of Flurry and no Unbridled Wrath gives rage for it. Its crit
// starts Flurry.
func TestRetaliationHitIsNoSwing(t *testing.T) {
	const talents = "-0005000000000005" // Unbridled Wrath, Flurry
	sim, war := newTalentsFight(talents, 28438, 28438)
	target := sim.Encounter.ActiveTargetUnits[0]
	flurry, hit := war.GetAura("Flurry"), war.GetSpell(core.ActionID{SpellID: 20240})
	war.AutoAttacks.CancelAutoSwing(sim)
	rage := war.CurrentRage()
	for _, outcome := range []core.HitOutcome{core.OutcomeCrit, core.OutcomeHit} {
		war.OnSpellHitDealt(sim, hit, &core.SpellResult{Target: target, Outcome: outcome, Damage: 1000})
		if got := flurry.GetStacks(); got != 3 {
			t.Errorf("%d charges of Flurry after outcome %v, want 3", got, outcome)
		}
	}
	for range 100 {
		war.OnSpellHitDealt(sim, hit, &core.SpellResult{Target: target, Outcome: core.OutcomeHit, Damage: 1000})
	}
	core.StepFor(t, sim, 2*core.SpellBatchWindow) // The rage comes a batch window later.
	if got := war.CurrentRage(); got != rage {
		t.Errorf("the hits gave %v rage, want none", got-rage)
	}
}
