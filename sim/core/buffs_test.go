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
