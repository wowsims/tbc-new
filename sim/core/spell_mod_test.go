package core

import (
	"testing"
	"time"
)

// Flat mods stop a cooldown at 0, and each gives back exactly what it took once it ends.
func TestCooldownFlatModStopsAtZero(t *testing.T) {
	const classMask int64 = 1 << 1
	var spell *Spell
	_, fw, _ := setupFakeRageRotationWith(func(char *Character) {
		spell = char.RegisterSpell(SpellConfig{SpellID: 910109, ClassSpellMask: classMask})
	})
	spell.CD.Duration = 24 * time.Second

	removed := fw.AddDynamicMod(SpellModConfig{
		ClassMask: classMask,
		Kind:      SpellMod_Cooldown_Flat,
		TimeValue: -60 * time.Second,
	})
	shortened := fw.AddDynamicMod(SpellModConfig{
		ClassMask: classMask,
		Kind:      SpellMod_Cooldown_Flat,
		TimeValue: -10 * time.Second,
	})

	steps := []struct {
		name   string
		toggle func()
		want   time.Duration
	}{
		{"with the 60 s mod", removed.Activate, 0},
		{"with both mods", shortened.Activate, 0},
		{"after the 10 s mod is gone", shortened.Deactivate, 0},
		{"after both are gone", removed.Deactivate, 24 * time.Second},
		{"with the 10 s mod", shortened.Activate, 14 * time.Second},
		{"with both mods again", removed.Activate, 0},
		{"after the 60 s mod is gone", removed.Deactivate, 14 * time.Second},
		{"after both are gone again", shortened.Deactivate, 24 * time.Second},
	}
	for _, step := range steps {
		step.toggle()
		if got := spell.CD.Duration; got != step.want {
			t.Errorf("%s: cooldown %v, want %v", step.name, got, step.want)
		}
	}
}
