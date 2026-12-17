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
