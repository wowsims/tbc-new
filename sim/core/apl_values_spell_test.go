package core

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

var testDotSpellActionID = ActionID{SpellID: 910201}

// The fake warrior's sim against a level 73 target, with register run while the environment constructs, so it can
// register spells and auras. The rotation reads the warrior's spells and current target.
func setupFakeRageRotationWith(register func(char *Character)) (*Simulation, *FakeRageWarrior, *APLRotation) {
	return setupFakeRageRotationFrom(fakeRageSimRequest(), register)
}

func setupFakeRageRotationFrom(request *proto.RaidSimRequest, register func(char *Character)) (*Simulation, *FakeRageWarrior, *APLRotation) {
	sim := setupFakeRageSimFrom(request)
	fw := sim.Raid.Parties[0].Players[0].(*FakeRageWarrior)
	sim.Environment.State = Constructed
	register(&fw.Character)
	sim.Environment.State = Finalized
	return sim, fw, &APLRotation{unit: &fw.Unit}
}

// A melee DoT of 5 ticks every 3s that haste does not touch, like Rend.
func registerTestDotSpell(char *Character) {
	char.RegisterSpell(SpellConfig{
		ActionID:    testDotSpellActionID,
		SpellSchool: SpellSchoolPhysical,
		DefenseType: DefenseTypeMelee,
		ProcMask:    ProcMaskMeleeMHSpecial,
		Flags:       SpellFlagAPL,
		Cast: CastConfig{
			DefaultCast: Cast{GCD: GCDDefault},
			IgnoreHaste: true,
		},
		Dot: DotConfig{
			Aura:          Aura{Label: "Test Dot"},
			NumberOfTicks: 5,
			TickLength:    3 * time.Second,
		},
	})
}

func TestValueSpellExpectedDpet(t *testing.T) {
	sim, fw, rot := setupFakeRageRotationWith(registerTestDotSpell)
	spell := fw.GetSpell(testDotSpellActionID)
	config := &proto.APLValueSpellExpectedDpet{SpellId: testDotSpellActionID.ToProto()}

	if value := rot.newValueSpellExpectedDpet(config, nil); value != nil {
		t.Fatalf("Spell Expected DPET without an expected damage calculator: got %v, want no value", value)
	}

	hit600 := func(_ *Simulation, _ *Unit, _ *Spell, _ bool) *SpellResult {
		return &SpellResult{Damage: 600}
	}
	spell.expectedInitialDamageInternal = hit600
	dpet := rot.newValueSpellExpectedDpet(config, nil)
	if dpet == nil {
		t.Fatalf("Expected Spell Expected DPET to resolve once the spell has an expected initial damage calculator")
	}

	spell.IgnoreHaste = false
	spell.DefaultCast.CastTime = 2 * time.Second
	if got := dpet.GetFloat(sim); got != 300 {
		t.Errorf("a 600 hit with a 2s cast = %f, want 300", got)
	}

	spell.expectedTickDamageInternal = func(_ *Simulation, _ *Unit, _ *Spell, _ bool) *SpellResult {
		return &SpellResult{Damage: 150}
	}
	if got := dpet.GetFloat(sim); got != 675 {
		t.Errorf("a 600 hit and 5 ticks of 150 with a 2s cast = %f, want 675", got)
	}

	spell.expectedInitialDamageInternal = nil
	spell.DefaultCast.CastTime = 0
	if got := dpet.GetFloat(sim); got != 500 {
		t.Errorf("5 ticks of 150 on an instant with a 1.5s GCD = %f, want 500", got)
	}

	spell.Flags |= SpellFlagChanneled
	if got := dpet.GetFloat(sim); got != 50 {
		t.Errorf("5 ticks of 150 channeled every 3s = %f, want 50", got)
	}

	spell.Flags &^= SpellFlagChanneled
	dot := spell.Dot(sim.Encounter.AllTargetUnits[0])
	dot.BaseDurationMultiplier = 1.4
	if got := dpet.GetFloat(sim); got != 700 {
		t.Errorf("7 ticks of 150 (40%% more base duration) on an instant with a 1.5s GCD = %f, want 700", got)
	}
	dot.BaseDurationMultiplier = 1

	sim.CurrentTime = sim.Duration - 7*time.Second
	if got := dpet.GetFloat(sim); got != 200 {
		t.Errorf("2 of 5 ticks of 150 landing in the last 7s on an instant with a 1.5s GCD = %f, want 200", got)
	}
	sim.CurrentTime = sim.Duration - 6*time.Second
	if got := dpet.GetFloat(sim); got != 200 {
		t.Errorf("2 of 5 ticks of 150 in the last 6s, the second on the last moment of the fight = %f, want 200", got)
	}
	spell.Flags |= SpellFlagChanneled
	sim.CurrentTime = sim.Duration - 7*time.Second
	if got := dpet.GetFloat(sim); got != 50 {
		t.Errorf("2 of 5 ticks of 150 channeled every 3s in the last 7s = %f, want 50", got)
	}
	spell.Flags &^= SpellFlagChanneled
	spell.expectedInitialDamageInternal = hit600
	spell.DefaultCast.CastTime = 2 * time.Second
	sim.CurrentTime = sim.Duration - 9*time.Second
	if got := dpet.GetFloat(sim); got != 450 {
		t.Errorf("a 600 hit and 2 of 5 ticks of 150 after a 2s cast in the last 9s = %f, want 450", got)
	}
	sim.CurrentTime = sim.Duration - time.Second
	if got := dpet.GetFloat(sim); got != 0 {
		t.Errorf("a 2s cast in the last 1s = %f, want 0", got)
	}
	// 1s of travel at 20 yards.
	spell.MissileSpeed = 20
	fw.DistanceFromTarget = 20
	sim.CurrentTime = sim.Duration - 8500*time.Millisecond
	if got := dpet.GetFloat(sim); got != 375 {
		t.Errorf("a 600 hit and 1 of 5 ticks of 150 after a 2s cast and 1s travel in the last 8.5s = %f, want 375", got)
	}
	sim.CurrentTime = sim.Duration - 2500*time.Millisecond
	if got := dpet.GetFloat(sim); got != 0 {
		t.Errorf("a 2s cast with 1s travel in the last 2.5s = %f, want 0", got)
	}
	spell.MissileSpeed = 0
	sim.CurrentTime = 0
	spell.expectedInitialDamageInternal = nil
	spell.DefaultCast.CastTime = 0

	spell.DefaultCast.GCD = 0
	if got := dpet.GetFloat(sim); got != 0 {
		t.Errorf("a spell with neither a cast time nor a GCD = %f, want 0", got)
	}
}

var (
	testMeleeSpecialActionID = ActionID{SpellID: 910101}
	testFireSpellActionID    = ActionID{SpellID: 910102}
	testWandShotActionID     = ActionID{SpellID: 910103}
	testNoDefenseActionID    = ActionID{SpellID: 910104}
)

func registerCapTestSpells(char *Character) {
	char.RegisterSpell(SpellConfig{
		ActionID:    testMeleeSpecialActionID,
		SpellSchool: SpellSchoolPhysical,
		DefenseType: DefenseTypeMelee,
		ProcMask:    ProcMaskMeleeMHSpecial,
		Flags:       SpellFlagAPL,
	})
	char.RegisterSpell(SpellConfig{
		ActionID:    testNoDefenseActionID,
		SpellSchool: SpellSchoolPhysical,
		ProcMask:    ProcMaskMeleeMHSpecial,
		Flags:       SpellFlagAPL,
	})
	char.RegisterSpell(SpellConfig{
		ActionID:       testFireSpellActionID,
		SpellSchool:    SpellSchoolFire,
		DefenseType:    DefenseTypeMagic,
		ProcMask:       ProcMaskSpellDamage,
		Flags:          SpellFlagAPL,
		ClassSpellMask: 1,
	})
	char.RegisterSpell(SpellConfig{
		ActionID:    testWandShotActionID,
		SpellSchool: SpellSchoolFire,
		DefenseType: DefenseTypeMagic,
		ProcMask:    ProcMaskRangedAuto,
		Flags:       SpellFlagAPL,
	})
}

// Against the level 73 target a level 70 attacker misses a special 9% of the time (8% and 1% of hit suppression)
// and a spell 17%, of which 1% is never taken off.
func TestValueSpellIsHitCapped(t *testing.T) {
	sim, fw, rot := setupFakeRageRotationWith(registerCapTestSpells)
	hitCapped := func(id ActionID) APLValue {
		return rot.newValueSpellIsHitCapped(&proto.APLValueSpellIsHitCapped{SpellId: id.ToProto()}, nil)
	}
	special := hitCapped(testMeleeSpecialActionID)
	noDefense := hitCapped(testNoDefenseActionID)
	fire := hitCapped(testFireSpellActionID)
	wand := hitCapped(testWandShotActionID)

	if !fw.AutoAttacks.IsDualWielding {
		t.Fatal("the fake warrior should dual wield")
	}

	fw.AddStatDynamic(sim, stats.PhysicalHitPercent, 8)
	if special.GetBool(sim) {
		t.Errorf("Hit Capped(melee special) with 8%% hit: got true, want false")
	}
	fw.AddStatDynamic(sim, stats.PhysicalHitPercent, 1)
	if !special.GetBool(sim) {
		t.Errorf("Hit Capped(melee special) with 9%% hit while dual wielding: got false, want true")
	}
	if !noDefense.GetBool(sim) {
		t.Errorf("Hit Capped(melee special without a DefenseType) with 9%% hit: got false, want true")
	}
	if !wand.GetBool(sim) {
		t.Errorf("Hit Capped(wand shot) with 9%% physical hit: got false, want true")
	}
	if fire.GetBool(sim) {
		t.Errorf("Hit Capped(Fire spell) with 9%% physical hit: got true, want false")
	}
	fw.AddStatDynamic(sim, stats.PhysicalHitPercent, -9)

	fw.AddStatDynamic(sim, stats.SpellHitPercent, 10)
	if fire.GetBool(sim) {
		t.Errorf("Hit Capped(Fire spell) with 10%% spell hit: got true, want false")
	}
	fw.PseudoStats.SchoolBonusHitChance[stats.SchoolIndexFire] = 5
	if fire.GetBool(sim) {
		t.Errorf("Hit Capped(Fire spell) with 10%% spell hit and 5%% Fire hit: got true, want false")
	}
	fw.PseudoStats.SchoolBonusHitChance[stats.SchoolIndexFire] = 6
	if !fire.GetBool(sim) {
		t.Errorf("Hit Capped(Fire spell) with 10%% spell hit and 6%% Fire hit, at the 1%% floor: got false, want true")
	}
	fw.AddStatDynamic(sim, stats.SpellHitPercent, 7)
	if !fire.GetBool(sim) {
		t.Errorf("Hit Capped(Fire spell) with 17%% spell hit and 6%% Fire hit, past the 1%% floor: got false, want true")
	}
	if wand.GetBool(sim) {
		t.Errorf("Hit Capped(wand shot) with 17%% spell hit and no physical hit: got true, want false")
	}
}

// Against the level 73 target a level 70 attacker is dodged 6.5% of the time and parried 14%, and every 4 points
// of expertise take off 1%.
func TestValueSpellIsExpertiseCapped(t *testing.T) {
	sim, fw, rot := setupFakeRageRotationWith(registerCapTestSpells)
	expertiseCapped := func(id ActionID) APLValue {
		return rot.newValueSpellIsExpertiseCapped(&proto.APLValueSpellIsExpertiseCapped{SpellId: id.ToProto()}, nil)
	}
	special := expertiseCapped(testMeleeSpecialActionID)
	addExpertise := func(points float64) {
		fw.AddStatDynamic(sim, stats.ExpertiseRating, points*ExpertisePerQuarterPercentReduction)
	}
	fw.AddStatDynamic(sim, stats.ExpertiseRating, 0.001)

	if !expertiseCapped(testFireSpellActionID).GetBool(sim) || !expertiseCapped(testWandShotActionID).GetBool(sim) {
		t.Errorf("Expertise Capped of a Fire spell and a wand shot without expertise: got false, want true")
	}

	fw.PseudoStats.InFrontOfTarget = false
	addExpertise(25)
	if special.GetBool(sim) {
		t.Errorf("Expertise Capped behind the target with 25 expertise: got true, want false")
	}
	addExpertise(1)
	if !special.GetBool(sim) {
		t.Errorf("Expertise Capped behind the target with 26 expertise: got false, want true")
	}

	fw.PseudoStats.InFrontOfTarget = true
	if special.GetBool(sim) {
		t.Errorf("Expertise Capped in front of the target with 26 expertise: got true, want false")
	}
	addExpertise(30)
	if !special.GetBool(sim) {
		t.Errorf("Expertise Capped in front of the target with 56 expertise: got false, want true")
	}

	addExpertise(-56)
	fw.GetSpell(testMeleeSpecialActionID).Flags |= SpellFlagNoActiveDefense
	if !special.GetBool(sim) {
		t.Errorf("Expertise Capped in front of the target without expertise, flagged No Active Defense: got false, want true")
	}
}

// A spell is in range from its minimum range to its maximum, both included; a range of 0 does not limit.
func TestValueSpellInRange(t *testing.T) {
	const shotID, meleeID, unlimitedID = 910105, 910106, 910107
	sim, fw, rot := setupFakeRageRotationWith(func(char *Character) {
		for _, spell := range []struct {
			id                 int32
			minRange, maxRange float64
		}{{shotID, 8, 30}, {meleeID, 0, 5}, {unlimitedID, 0, 0}} {
			char.RegisterSpell(SpellConfig{
				ActionID:     ActionID{SpellID: spell.id},
				Flags:        SpellFlagAPL,
				MinRange:     spell.minRange,
				MaxRange:     spell.maxRange,
				ApplyEffects: func(*Simulation, *Unit, *Spell) {},
			})
		}
	})
	inRange := func(id int32) bool {
		return rot.newAPLValue(&proto.APLValue{Value: &proto.APLValue_SpellInRange{SpellInRange: &proto.APLValueSpellInRange{SpellId: ActionID{SpellID: id}.ToProto()}}}).GetBool(sim)
	}

	for _, tc := range []struct {
		distance    float64
		shot, melee bool
	}{
		{5, false, true},
		{7.9, false, false},
		{8, true, false},
		{30, true, false},
		{30.1, false, false},
	} {
		fw.DistanceFromTarget = tc.distance
		if shot, melee := inRange(shotID), inRange(meleeID); shot != tc.shot || melee != tc.melee {
			t.Errorf("at %v yd: shot in range %t, melee %t, want %t, %t", tc.distance, shot, melee, tc.shot, tc.melee)
		}
		if !inRange(unlimitedID) {
			t.Errorf("at %v yd: a spell with no range is out of range", tc.distance)
		}
	}
}
