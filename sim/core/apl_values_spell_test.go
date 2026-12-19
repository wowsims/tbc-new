package core

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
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
