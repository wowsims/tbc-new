package core

import (
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/dbcenums"
)

const (
	battleStance    = ShapeshiftForm(dbcenums.FORM_BATTLE_STANCE)
	bearForm        = ShapeshiftForm(dbcenums.FORM_BEAR_FORM)
	berserkerStance = ShapeshiftForm(dbcenums.FORM_BERSERKER_STANCE)
	catForm         = ShapeshiftForm(dbcenums.FORM_CAT_FORM)
	defensiveStance = ShapeshiftForm(dbcenums.FORM_DEFENSIVE_STANCE)
	direBearForm    = ShapeshiftForm(dbcenums.FORM_DIRE_BEAR_FORM)
	moonkinForm     = ShapeshiftForm(dbcenums.FORM_MOONKIN_FORM)
	treeOfLifeForm  = ShapeshiftForm(dbcenums.FORM_TREE_OF_LIFE_FORM)
)

var (
	wrathRequirement    = CastRequirement{Forms: 0x40000000, ExcludedForms: 0x2, CasterForm: true, NotShapeshifted: true}
	regrowthRequirement = CastRequirement{Forms: 0x2, ExcludedForms: 0x40000000, CasterForm: true, NotShapeshifted: true}
	chargeRequirement   = CastRequirement{Forms: 0x10000}
)

func TestShapeshiftFormRule(t *testing.T) {

	tests := []struct {
		name    string
		req     CastRequirement
		allowed []ShapeshiftForm
		refused []ShapeshiftForm
	}{
		{
			name:    "Wrath",
			req:     wrathRequirement,
			allowed: []ShapeshiftForm{0, moonkinForm},
			refused: []ShapeshiftForm{catForm, direBearForm, treeOfLifeForm},
		},
		{
			name:    "Regrowth",
			req:     regrowthRequirement,
			allowed: []ShapeshiftForm{0, treeOfLifeForm},
			refused: []ShapeshiftForm{moonkinForm, catForm},
		},
		{
			name:    "Charge",
			req:     chargeRequirement,
			allowed: []ShapeshiftForm{battleStance},
			refused: []ShapeshiftForm{defensiveStance, berserkerStance, 0},
		},
		{
			name:    "Charge by constructor",
			req:     InForms(battleStance),
			allowed: []ShapeshiftForm{battleStance},
			refused: []ShapeshiftForm{defensiveStance, berserkerStance, 0},
		},
		{
			name: "Heroic Strike",
			allowed: []ShapeshiftForm{0, catForm, bearForm, direBearForm,
				treeOfLifeForm, battleStance, defensiveStance, berserkerStance,
				moonkinForm},
		},
	}

	for _, test := range tests {
		for _, form := range test.allowed {
			if !test.req.allowsForm(form) {
				t.Errorf("%s should be castable in form %d", test.name, form)
			}
		}
		for _, form := range test.refused {
			if test.req.allowsForm(form) {
				t.Errorf("%s should not be castable in form %d", test.name, form)
			}
		}
	}
}

func TestCastRequirementConstructors(t *testing.T) {
	if InForms(battleStance) != chargeRequirement {
		t.Errorf("InForms(Battle Stance) = %+v, want %+v", InForms(battleStance), chargeRequirement)
	}
	wrath := InForms(moonkinForm).Excluding(treeOfLifeForm).OrCasterForm()
	wrath.NotShapeshifted = true
	if wrath != wrathRequirement {
		t.Errorf("Wrath by constructors = %+v, want %+v", wrath, wrathRequirement)
	}
}

func TestCastRequirementAutoUnshift(t *testing.T) {
	unit := &Unit{ShapeshiftForm: catForm}
	spell := &Spell{Unit: unit, CastRequirement: wrathRequirement}

	if reason, _ := spell.castRequirementFailure(); reason != "wrong form" {
		t.Errorf("Wrath in Cat Form without AutoUnshift: %q, want \"wrong form\"", reason)
	}

	unit.AutoUnshift = func(*Simulation) {}
	if reason, unshift := spell.castRequirementFailure(); reason != "" || !unshift {
		t.Errorf("Wrath in Cat Form with AutoUnshift: (%q, %v), want (\"\", true)", reason, unshift)
	}

	unit.ShapeshiftForm = treeOfLifeForm
	if reason, unshift := spell.castRequirementFailure(); reason != "" || !unshift {
		t.Errorf("Wrath in Tree of Life with AutoUnshift: (%q, %v), want (\"\", true)", reason, unshift)
	}

	unit.ShapeshiftForm = moonkinForm
	spell.CastRequirement = regrowthRequirement
	if reason, unshift := spell.castRequirementFailure(); reason != "" || !unshift {
		t.Errorf("Regrowth in Moonkin Form with AutoUnshift: (%q, %v), want (\"\", true)", reason, unshift)
	}

	unit.ShapeshiftForm = defensiveStance
	spell.CastRequirement = chargeRequirement
	if reason, _ := spell.castRequirementFailure(); reason != "wrong form" {
		t.Errorf("Charge in Defensive Stance: %q, want \"wrong form\"", reason)
	}
}

func TestCastRequirementCasterAura(t *testing.T) {
	unit := &Unit{auraTracker: newAuraTracker()}
	catForm := unit.RegisterAura(Aura{Label: "Cat Form", ActionID: ActionID{SpellID: 768}, Duration: NeverExpires})
	tigersFury := &Spell{Unit: unit, CastRequirement: CastRequirement{CasterAura: 768}}
	tigersFury.resolveCasterAuras()

	if reason, _ := tigersFury.castRequirementFailure(); reason != "missing caster aura" {
		t.Errorf("Tiger's Fury without Cat Form: %q, want \"missing caster aura\"", reason)
	}

	catForm.active = true
	if reason, _ := tigersFury.castRequirementFailure(); reason != "" {
		t.Errorf("Tiger's Fury in Cat Form: %q, want castable", reason)
	}

	notInCat := &Spell{Unit: unit, CastRequirement: CastRequirement{ExcludeCasterAura: 768}}
	notInCat.resolveCasterAuras()
	if reason, _ := notInCat.castRequirementFailure(); reason != "excluded caster aura" {
		t.Errorf("a spell excluding Cat Form while in it: %q, want \"excluded caster aura\"", reason)
	}
}

func TestCastRequirementCastPath(t *testing.T) {
	sim := SetupFakeRageSim()
	fw := sim.Raid.Parties[0].Players[0].(*FakeRageWarrior)
	target := sim.Encounter.ActiveTargetUnits[0]
	sim.CurrentTime = 0

	var logs []string
	sim.Log = func(message string, vals ...any) {
		logs = append(logs, message)
	}

	sim.Environment.State = Constructed
	charge := fw.RegisterSpell(SpellConfig{
		SpellID:         100,
		Cast:            CastConfig{DefaultCast: Cast{GCD: time.Second}},
		CastRequirement: chargeRequirement,
	})
	sim.Environment.State = Finalized
	charge.finalize()
	fw.ShapeshiftForm = defensiveStance
	if charge.CanCast(sim, target) {
		t.Error("Charge should not be castable in Defensive Stance")
	}
	if charge.Cast(sim, target) {
		t.Error("Charge should not cast in Defensive Stance")
	}
	if len(logs) == 0 || !strings.Contains(logs[len(logs)-1], "wrong form") {
		t.Errorf("Charge's failure should log \"wrong form\", logs: %v", logs)
	}

	sim.Environment.State = Constructed
	wrath := fw.RegisterSpell(SpellConfig{
		SpellID:         5176,
		Cast:            CastConfig{DefaultCast: Cast{GCD: time.Second}},
		CastRequirement: wrathRequirement,
	})
	sim.Environment.State = Finalized
	wrath.finalize()
	unshifts := 0
	fw.AutoUnshift = func(*Simulation) {
		unshifts++
		fw.ShapeshiftForm = 0
	}
	fw.ShapeshiftForm = catForm
	if !wrath.CanCast(sim, target) {
		t.Error("Wrath should be castable in Cat Form when the cast leaves it")
	}
	if unshifts != 0 {
		t.Errorf("CanCast left the form %d times, want 0", unshifts)
	}
	if !wrath.Cast(sim, target) {
		t.Error("Wrath should cast in Cat Form when the cast leaves it")
	}
	if unshifts != 1 || fw.ShapeshiftForm != 0 {
		t.Errorf("Wrath's cast left the form %d times, now in form %d; want once, no form", unshifts, fw.ShapeshiftForm)
	}
}
