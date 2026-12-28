package core

import "testing"

// Amplify Magic and Dampen Magic are two buffs, each with its own effect.
func TestAmplifyAndDampenMagicAreSeparate(t *testing.T) {
	character := &Character{Unit: Unit{auraTracker: newAuraTracker()}}
	amplify, dampen := AmplifyMagicAura(character, false), DampenMagicAura(character, false)

	if amplify == dampen || amplify.ActionID == dampen.ActionID {
		t.Errorf("Amplify Magic is %q (%s), Dampen Magic %q (%s)", amplify.Label, amplify.ActionID, dampen.Label, dampen.ActionID)
	}
}

// Amplify Magic raises the spell damage taken, by as much as Dampen Magic lowers it, and leaves physical damage alone.
func TestAmplifyMagicRaisesSpellDamageTaken(t *testing.T) {
	sim := SetupFakeSim()
	character := &sim.Raid.Parties[0].Players[0].(*FakeAgent).Character
	amplify := &Aura{Unit: &character.Unit}
	built := AmplifyMagicAura(&Character{Unit: Unit{auraTracker: newAuraTracker()}}, false)

	built.OnGain(amplify, sim)
	if spell, physical := character.PseudoStats.BonusSpellDamageTaken, character.PseudoStats.BonusPhysicalDamageTaken; spell != 120 || physical != 0 {
		t.Errorf("Amplify Magic adds %v spell and %v physical damage, want 120 and 0", spell, physical)
	}
	built.OnExpire(amplify, sim)
	if got := character.PseudoStats.BonusSpellDamageTaken; got != 0 {
		t.Errorf("%v spell damage stays after Amplify Magic", got)
	}
}
