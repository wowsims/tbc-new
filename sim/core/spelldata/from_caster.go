package spelldata

import (
	"github.com/wowsims/tbc/sim/core"
)

// The slot a parse holds on its caster's attack table against the aura's unit: see FromCaster. TBC's
// attack table has a damage done by caster slot and no crit chance by caster slot, so only damage rows
// take one.
type casterSlot struct {
	caster, target *core.Unit
	index, total   int

	damage   []*casterPart
	damageOn bool
}

// One effect in the slot.
type casterPart struct {
	up      bool
	worth   float64
	reaches func(*core.Spell) bool
}

// A damage effect that reaches only the caster's attacks: a percentage the game applies once per
// stack, so a level of 2 is worth 1 + 2*value/100.
func (p *parser) casterDamage(kind string, v float64, reaches func(*core.Spell) bool) *attachment {
	a := &attachment{kind: kind, value: core.MultiplierFromPercent(v), multiplicative: true}
	return p.casterEffect(a, reaches, func(s *casterSlot) *[]*casterPart { return &s.damage },
		func(level float64) float64 { return core.MultiplierFromPercent(v * level) })
}

// The effect as one of the slot's parts, in the handler parts picks, priced by worth at each level.
// The static path has no aura on a target, and without FromCaster there is no caster, so both skip
// the row.
func (p *parser) casterEffect(a *attachment, reaches func(*core.Spell) bool,
	parts func(*casterSlot) *[]*casterPart, worth func(level float64) float64) *attachment {
	if p.casterSlot == nil || p.static {
		return nil
	}
	if p.dry {
		return a
	}

	slot := p.casterSlot
	part := &casterPart{reaches: reaches}
	list := parts(slot)
	*list = append(*list, part)
	a.set = func(_ *core.Simulation, level float64) {
		part.up, part.worth = level > 0, worth(level)
		slot.update()
	}
	return a
}

// Enables or disables each handler to match whether any of its effects is up. The attack tables
// exist once the environment is finalized, which is before any aura can be gained.
func (s *casterSlot) update() {
	table := s.caster.AttackTables[s.target.UnitIndex]

	if on := anyUp(s.damage); on != s.damageOn {
		s.damageOn = on
		if on {
			core.EnableDamageDoneByCaster(s.index, s.total, table, s.damageMultiplier)
		} else {
			core.DisableDamageDoneByCaster(s.index, table)
		}
	}
}

func (s *casterSlot) damageMultiplier(_ *core.Simulation, spell *core.Spell, _ *core.AttackTable) float64 {
	mult := 1.0
	for _, part := range s.damage {
		if part.up && part.reaches(spell) {
			mult *= part.worth
		}
	}
	return mult
}

func anyUp(parts []*casterPart) bool {
	for _, part := range parts {
		if part.up {
			return true
		}
	}
	return false
}
