package core

import "testing"

// The game's proc eligibility rules, as AttachProcTriggerCallback applies them before any mask
// or outcome check. Rows are the hitting spell, columns the listener.
func TestProcTriggerEligibility(t *testing.T) {
	triggers := []struct {
		name  string
		flags SpellFlag
	}{
		{"auto attack", SpellFlagNone},
		{"ability", SpellFlagNone},
		{"proc", SpellFlagProc},
		{"proc suppressing weapon procs", SpellFlagProc | SpellFlagSuppressWeaponProcs},
		{"ability suppressing weapon procs", SpellFlagSuppressWeaponProcs},
	}
	listeners := []struct {
		name   string
		config ProcTrigger
		// One expectation per trigger above.
		want [5]bool
	}{
		{"aura", ProcTrigger{}, [5]bool{true, true, false, false, true}},
		{"aura that can proc from procs", ProcTrigger{CanProcFromProcs: true}, [5]bool{true, true, true, true, true}},
		{"weapon proc", ProcTrigger{IsWeaponProc: true}, [5]bool{true, true, true, false, false}},
		{"aura marked as weapon proc", ProcTrigger{SpellFlagsExclude: SpellFlagSuppressWeaponProcs}, [5]bool{true, true, false, false, false}},
	}

	for _, listener := range listeners {
		for i, trigger := range triggers {
			unit := &Unit{}
			aura := &Aura{Unit: unit}
			spell := &Spell{ProcMask: ProcMaskMeleeMHSpecial, Flags: trigger.flags}
			result := &SpellResult{Outcome: OutcomeHit}
			fired := false

			config := listener.config
			config.Callback = CallbackOnSpellHitDealt
			config.Outcome = OutcomeLanded
			config.TriggerImmediately = true
			config.Handler = func(_ *Simulation, _ *Spell, _ *SpellResult) { fired = true }
			aura.AttachProcTriggerCallback(unit, config)
			aura.OnSpellHitDealt(aura, nil, spell, result)

			if fired != listener.want[i] {
				t.Errorf("%s hit by %s: fired=%v, want %v", listener.name, trigger.name, fired, listener.want[i])
			}
		}
	}
}

// A dot's tick is no cast, so it reaches a listener that cannot proc from procs, a proc's dot included. A tick that is a
// proc's hit does not, but the cast of its spell does (EV-0048).
func TestProcTriggerHearsAProcsTicksButNotItsHits(t *testing.T) {
	proc, totem := &Spell{Flags: SpellFlagProc}, &Spell{Flags: SpellFlagTicksAreProcs}
	for _, tc := range []struct {
		name             string
		spell            *Spell
		canProcFromProcs bool
		tick             bool
		want             bool
	}{
		{"a proc's hit", proc, false, false, false},
		{"a proc's dot's tick", proc, false, true, true},
		{"a proc's hit, can proc from procs", proc, true, false, true},
		{"a proc's dot's tick, can proc from procs", proc, true, true, true},
		{"a totem's cast", totem, false, false, true},
		{"a totem's pulse", totem, false, true, false},
		{"a totem's pulse, can proc from procs", totem, true, true, true},
	} {
		config := ProcTrigger{CanProcFromProcs: tc.canProcFromProcs}
		if got := config.matchesSpell(tc.spell, tc.tick); got != tc.want {
			t.Errorf("%s: matchesSpell = %v, want %v", tc.name, got, tc.want)
		}
	}
}
