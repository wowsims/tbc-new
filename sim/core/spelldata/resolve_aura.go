package spelldata

import (
	"fmt"

	"github.com/wowsims/tbc/sim/core"
)

// An addition to the resolved aura for what the game files do not state: the label the sim keys the
// aura by and the callbacks it acts through.
type AuraOpt func(*core.Aura)

// What the game files state about a spell's aura.
//
// A spell that states no duration resolves to one of 0, which core refuses to activate: such an aura
// needs Permanent() or a duration of the caller's.
func AuraConfig(s *Spell, opts ...AuraOpt) core.Aura {
	aura := core.Aura{
		Label:     s.Name,
		ActionID:  core.ActionID{SpellID: s.ID},
		Duration:  s.Duration(),
		MaxStacks: maxStacks(s),
	}

	for _, opt := range opts {
		opt(&aura)
	}
	return aura
}

// The sim keeps charges and stacks in one field, and so do the game files on all but a handful of
// spells: CumulativeAura counts the stacks an aura builds up, ProcCharges counts the times it acts
// before it drops, and a spell that states both is read as a stacking one.
func maxStacks(s *Spell) int32 {
	if s.MaxStack > 0 {
		return int32(s.MaxStack)
	}
	return int32(s.ProcCharges)
}

// Two auras of the same spell on one unit need labels of their own.
func Label(label string) AuraOpt {
	return func(aura *core.Aura) {
		aura.Label = label
	}
}

// Ranks of one spell registered side by side need an aura each: ranks that share the spell's name share
// one aura on the unit, and a cast of one rank then runs every rank's callbacks. The owner's label keeps
// two casters' debuffs on one target apart.
func RankLabel(s *Spell, owner *core.Unit) AuraOpt {
	return Label(s.RankedLabel(owner))
}

// An aura that is up for the whole iteration, whatever duration the spell states.
func Permanent() AuraOpt {
	return func(aura *core.Aura) {
		core.MakePermanent(aura)
	}
}

// What the game files state about a periodic effect of a spell, as the dot core registers. The
// ticks are the spell's duration over the effect's period. OnSnapshot rolls the effect once when the
// dot is applied (its Average where it states no spread) and takes the caster's spell power then: a
// tick keeps the spell power of its application, and a buff gained or lost after it reaches the next
// application (EV-0020). The multipliers are taken then too, as core's Dot.Snapshot does. OnTick deals
// that snapshot.
//
// The tick rolls no hit (TickOutcome): a dot's hit is rolled once, by the cast or proc that applies it.
//
// A ranked spell's dot joins the rank group of its name with its rank, so a caster keeps one rank
// of it on a unit, and its aura carries the ranked name unless an option labels it. A lower rank's
// periodic stays off while a higher rank is up.
func DotConfig(s *Spell, e *Effect, opts ...AuraOpt) core.DotConfig {
	if e.PeriodMs <= 0 {
		panic(fmt.Sprintf("spelldata: effect %d of spell %d (%s) states no tick period",
			e.Index, s.ID, s.Name))
	}
	// DurationMs, not Duration(): the game files' -1 is a permanent aura, which reads as a duration
	// longer than any encounter and would resolve to an absurd number of ticks.
	if s.DurationMs <= 0 {
		panic(fmt.Sprintf("spelldata: spell %d (%s) states no duration to tick over", s.ID, s.Name))
	}

	config := core.DotConfig{
		Aura:             AuraConfig(s, append([]AuraOpt{Label(s.RankedName())}, opts...)...),
		TickLength:       e.Period(),
		NumberOfTicks:    int32(s.Duration() / e.Period()),
		BonusCoefficient: e.Coeff(),
		OnSnapshot: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
			dot.Snapshot(target, e.Roll(sim))
		},
		OnTick: PeriodicDamageTick(s.TickOutcome),
	}
	return config
}

// Deals the dot's snapshot on each tick. The last dot's outcome is kept for its next tick, so the
// outcome may depend only on the dot and what its spell fixes at registration.
func PeriodicDamageTick(outcome func(*core.Dot) core.OutcomeApplier) core.OnTick {
	var lastDot *core.Dot
	var applier core.OutcomeApplier
	return func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
		if dot != lastDot {
			lastDot, applier = dot, outcome(dot)
		}
		dot.CalcAndDealPeriodicSnapshotDamage(sim, target, applier)
	}
}
