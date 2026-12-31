package spelldata

import (
	"slices"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/stats"
)

func TestSpellConfigFromARow(t *testing.T) {
	config := SpellConfig(&core.Unit{}, Find(116), Magic(core.ProcMaskSpellDamage))
	if config.ActionID.SpellID != 116 || config.Rank != 1 {
		t.Errorf("ActionID %v rank %d, want spell 116 rank 1", config.ActionID, config.Rank)
	}
	if config.SpellSchool != core.SpellSchoolFrost {
		t.Errorf("SpellSchool = %v, want frost", config.SpellSchool)
	}
	if got := config.Cast.DefaultCast.CastTime; got != 1500*time.Millisecond {
		t.Errorf("cast time = %v, want 1.5s", got)
	}
	if got := config.Cast.DefaultCast.GCD; got != 1500*time.Millisecond {
		t.Errorf("GCD = %v, want 1.5s", got)
	}
	if got := config.ManaCost.FlatCost; got != 25 {
		t.Errorf("mana cost = %d, want 25", got)
	}
	if got := config.BonusCoefficient; got != 0.163 {
		t.Errorf("BonusCoefficient = %v, want 0.163", got)
	}
}

// The listener a mask names, read the way Forever's core reads it. TBC's core has no kill callback, so
// the kill bit is named as unsupported rather than heard.
func TestDecodeProcTypeMask(t *testing.T) {
	melee := DecodeProcTypeMask([2]uint32{dbcenums.PROC_FLAG_DEAL_MELEE_SWING | dbcenums.PROC_FLAG_DEAL_MELEE_ABILITY, 0}, 0)
	if melee.Callback != core.CallbackOnSpellHitDealt || melee.ProcMask != core.ProcMaskMeleeWhiteHit|core.ProcMaskMeleeSpecial {
		t.Errorf("melee mask decoded to callback %v mask %v", melee.Callback, melee.ProcMask)
	}
	if len(melee.Unsupported) != 0 {
		t.Errorf("melee mask has unsupported bits %v", melee.Unsupported)
	}

	cast := DecodeProcTypeMask([2]uint32{dbcenums.PROC_FLAG_DEAL_HARMFUL_SPELL, 0}, 0)
	if cast.Callback != core.CallbackOnCastComplete || cast.RequireDamageDealt {
		t.Errorf("harmful spell mask decoded to callback %v, damage required %v", cast.Callback, cast.RequireDamageDealt)
	}

	kill := DecodeProcTypeMask([2]uint32{dbcenums.PROC_FLAG_KILL, dbcenums.PROC_FLAG_2_TARGET_DIES}, 0)
	if !slices.Equal(kill.Unsupported, []string{"KILL", "TARGET_DIES"}) {
		t.Errorf("kill mask unsupported = %v, want [KILL TARGET_DIES]", kill.Unsupported)
	}

	// A landed hit is enough (EV-0024).
	if melee.RequireDamageDealt {
		t.Error("melee mask requires damage dealt")
	}
}

// Quagmirran's Eye procs on the cast, Band of the Eternal Sage, with the same mask, on the hit (EV-0023).
func TestDecodeProcsOfACastMask(t *testing.T) {
	withRows(t, generatedSpells)
	if got := Find(33297).DecodeProcs().Callback; got != core.CallbackOnCastComplete {
		t.Errorf("Quagmirran's Eye decoded to callback %v, want the cast", got)
	}
	if sage := Find(35083).DecodeProcs(); sage.Callback != core.CallbackOnSpellHitDealt || sage.RequireDamageDealt {
		t.Errorf("Band of the Eternal Sage decoded to callback %v, damage required %v, want a landed hit", sage.Callback, sage.RequireDamageDealt)
	}
}

// The spells EV-0015 and EV-0017 count: a landed hit or tick of the first takes no partial resist, one of
// the second takes them at its school's rate.
func TestIsBinaryMatchesTheLogs(t *testing.T) {
	withRows(t, generatedSpells)
	binary := []int32{25387, 27072, 27013, 25454, 27157, 27087, 27088, 27189, 21992, 27223, 27217, 30546, 17877,
		27179, 27150, 27169, 27168, 26992, 32700, 12654}
	partial := []int32{31898, 20467, 27171, 26372, 28385, 25368, 34917, 27218, 27215, 27216, 26988, 25457, 27173}
	for _, id := range binary {
		if !Find(id).IsBinary() {
			t.Errorf("%d %s is not binary", id, Find(id).Name)
		}
	}
	for _, id := range partial {
		if Find(id).IsBinary() {
			t.Errorf("%d %s is binary", id, Find(id).Name)
		}
	}
}

// Bleed ticks ignore armor (EV-0019), and a spell that needs a shield rolls no weapon procs (EV-0004).
func TestRowFlagsFollowTheLogs(t *testing.T) {
	withRows(t, generatedSpells)
	for _, id := range []int32{12721, 33745, 27008, 26867, 25208} {
		if rowFlags(Find(id)).Matches(core.SpellFlagApplyArmorReduction) {
			t.Errorf("%d %s meets armor", id, Find(id).Name)
		}
	}
	if !rowFlags(Find(30356)).Matches(core.SpellFlagSuppressWeaponProcs) {
		t.Error("Shield Slam rolls weapon procs")
	}
	if rowFlags(Find(25231)).Matches(core.SpellFlagSuppressWeaponProcs) {
		t.Error("Cleave rolls no weapon procs")
	}
	for _, id := range []int32{11269, 26884, 11585, 34580} {
		if !Find(id).NoActiveDefense() {
			t.Errorf("%d %s can be dodged, parried or blocked", id, Find(id).Name)
		}
		if rowFlags(Find(id)).Matches(core.SpellFlagNoActiveDefense) {
			t.Errorf("%d %s takes No Active Defense from the row before it is checked per spell", id, Find(id).Name)
		}
	}
	if Find(26862).NoActiveDefense() {
		t.Error("Sinister Strike cannot be dodged, parried or blocked")
	}
}

// A dot takes its spell power when it is applied (EV-0020).
func TestDotConfigSnapshots(t *testing.T) {
	withRows(t, generatedSpells)
	row := Find(27216)
	if config := DotConfig(row, row.FirstAura(dbcenums.A_PERIODIC_DAMAGE)); config.OnSnapshot == nil {
		t.Error("Corruption's dot takes no snapshot")
	}
}

// What the parser attaches on TBC's stats, and what it leaves out: a modifier that names its spells by
// class flags has nothing in TBC's spell mods to match them with.
func TestDryRunOnTBCStats(t *testing.T) {
	withRows(t, []Spell{{
		ID:         1,
		Name:       "Rows",
		ClassFlags: core.ClassFlags{Family: 3},
		Effects: []Effect{
			{SpellID: 1, Type: dbcenums.E_APPLY_AURA, Aura: dbcenums.A_MOD_STAT, BasePoints: 9, DieSides: 1, Misc: 3},
			{SpellID: 1, Type: dbcenums.E_APPLY_AURA, Aura: dbcenums.A_MOD_DODGE_PERCENT, BasePoints: 0, DieSides: 1},
			{SpellID: 1, Type: dbcenums.E_APPLY_AURA, Aura: dbcenums.A_MOD_RATING, BasePoints: 9, DieSides: 1,
				Misc: dbcenums.RATING_MOD_HIT_SPELL},
			{SpellID: 1, Type: dbcenums.E_APPLY_AURA, Aura: dbcenums.A_ADD_PCT_MODIFIER, BasePoints: 9, DieSides: 1,
				Misc: int32(dbcenums.SPELLMOD_DAMAGE)},
		},
	}})
	parsed := DryRun(Find(1))

	got := parsed.Stats()
	want := []stats.Stat{stats.Intellect, stats.DodgeRating, stats.SpellHitRating}
	if !slices.Equal(got, want) {
		t.Errorf("Stats() = %v, want %v", got, want)
	}
	if len(parsed.Skipped) != 1 || parsed.Skipped[0].Position != 4 || parsed.Skipped[0].Reason == "" {
		t.Errorf("Skipped = %+v, want the class-flagged modifier at position 4 with a reason", parsed.Skipped)
	}
}

// A row with Suppress Caster Procs or Suppress Target Procs resolves to the matching flag when one of its
// effects acts itself. A row of dummies and casts of other spells keeps neither, since the sim spell
// built from it deals the damage of the spell it triggers, as Execute's dummy does.
func TestRowFlagsSuppressProcs(t *testing.T) {
	enemy := [2]dbcenums.ImplicitTarget{dbcenums.TARGET_UNIT_TARGET_ENEMY, 0}
	damage := Effect{Type: dbcenums.E_SCHOOL_DAMAGE, BasePoints: 100, Target: enemy}
	slow := Effect{Type: dbcenums.E_APPLY_AURA, Aura: dbcenums.A_MOD_DECREASE_SPEED, Target: enemy}
	dummyAura := Effect{Type: dbcenums.E_APPLY_AURA, Aura: dbcenums.A_DUMMY, Target: enemy}
	beside := func(e dbcenums.SpellEffectType) Effect { return Effect{Type: e, Target: enemy} }
	caster := dbcenums.ATTR_EX_3_SUPPRESS_CASTER_PROCS
	target := dbcenums.ATTR_EX_3_SUPPRESS_TARGET_PROCS

	for _, tc := range []struct {
		name       string
		attr       uint32
		effects    []Effect
		wantCaster bool
		wantTarget bool
	}{
		{"damage suppressing both sides", caster | target, []Effect{damage}, true, true},
		{"damage suppressing the caster's procs", caster, []Effect{damage}, true, false},
		{"an aura suppressing the target's procs", target, []Effect{slow}, false, true},
		{"a dummy beside a slow", caster | target, []Effect{beside(dbcenums.E_DUMMY), slow}, true, true},
		{"only dummies, scripts and casts of other spells", caster | target, []Effect{beside(dbcenums.E_DUMMY),
			beside(dbcenums.E_SCRIPT_EFFECT), dummyAura, beside(dbcenums.E_NONE), beside(dbcenums.E_TRIGGER_SPELL),
			beside(dbcenums.E_TRIGGER_MISSILE), beside(dbcenums.E_FORCE_CAST)}, false, false},
		{"damage without either attribute", 0, []Effect{damage}, false, false},
	} {
		flags := rowFlags(&Spell{ID: 1, Name: "Row", School: 16, DefenseType: 2,
			Attr: [17]uint32{dbcenums.ATTR_INDEX_EX_3: tc.attr}, Effects: tc.effects})
		if got := flags.Matches(core.SpellFlagSuppressCasterProcs); got != tc.wantCaster {
			t.Errorf("a row with %s resolved SpellFlagSuppressCasterProcs %v, want %v", tc.name, got, tc.wantCaster)
		}
		if got := flags.Matches(core.SpellFlagSuppressTargetProcs); got != tc.wantTarget {
			t.Errorf("a row with %s resolved SpellFlagSuppressTargetProcs %v, want %v", tc.name, got, tc.wantTarget)
		}
	}
}

// The form a spell is cast in comes from its row: Wrath in no form or Moonkin, never in Tree of Life; Charge
// in Battle Stance. SpellConfig leaves it out until a class writes the form.
func TestCastRequirementFromTheRow(t *testing.T) {
	withRows(t, generatedSpells)
	wrath := core.InForms(core.ShapeshiftForm(dbcenums.FORM_MOONKIN_FORM)).Excluding(core.ShapeshiftForm(dbcenums.FORM_TREE_OF_LIFE_FORM)).OrCasterForm()
	wrath.NotShapeshifted = true
	if got := Find(26985).CastRequirement(); got != wrath {
		t.Errorf("Wrath's requirement = %+v, want %+v", got, wrath)
	}
	charge := core.InForms(core.ShapeshiftForm(dbcenums.FORM_BATTLE_STANCE))
	charge.NotShapeshifted = true
	if got := Find(11578).CastRequirement(); got != charge {
		t.Errorf("Charge's requirement = %+v, want %+v", got, charge)
	}
	for _, id := range []int32{26985, 11578, 25208, 33745} {
		if got := SpellConfig(&core.Unit{}, Find(id)).CastRequirement; got != (core.CastRequirement{}) {
			t.Errorf("%d %s: SpellConfig has the requirement %+v, want none until a class writes the form", id, Find(id).Name, got)
		}
	}
}

// Core keeps its own form type and stance set apart from dbcenums; both read every form the same.
func TestCoreShapeshiftFormMatchesDbcenums(t *testing.T) {
	for form := range 64 {
		ours, theirs := core.ShapeshiftForm(form), dbcenums.ShapeshiftForm(form)
		if ours.Mask() != theirs.Mask() || ours.IsStance() != theirs.IsStance() {
			t.Errorf("form %d: core mask %#x stance %t, dbcenums mask %#x stance %t", form, ours.Mask(), ours.IsStance(), theirs.Mask(), theirs.IsStance())
		}
	}
}
