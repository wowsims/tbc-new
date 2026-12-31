package spelldata

import (
	"fmt"
	"math"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/dbcenums"
)

// What a buff built from row s leaves out, one note per aura effect the parse skipped. An empty answer
// means every aura effect the row states is attached. A generator reads the notes off DryRun, so a
// buff it writes is one the sim builds the same way.
func (p *Parsed) SkippedNotes(s *Spell) []string {
	if s == nil || s == Nil || s.ID == 0 {
		return []string{"no row in the store"}
	}

	var notes []string
	for _, e := range p.Skipped {
		if e.PointsPerResource != 0 && e.BaseValue() == 0 {
			notes = append(notes, fmt.Sprintf("effect %d is worth %v per combo point", e.Position, e.PointsPerResource))
			continue
		}
		notes = append(notes, effectNote(e.Position, e.Effect)+reasonNote(e.Reason))
	}
	return notes
}

// An improving talent's modifier on an amount, truncated the way the game resolves one: a
// percentage of it, or a flat addition. An untaken talent is NilEffect, which adds nothing.
func Scaled(amount float64, mod *Effect) float64 {
	if mod.Aura == dbcenums.A_ADD_PCT_MODIFIER {
		return math.Trunc(amount * core.MultiplierFromPercent(mod.BaseValue()))
	}
	return math.Trunc(amount + mod.BaseValue())
}
