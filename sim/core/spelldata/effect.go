package spelldata

import (
	"math"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/dbcenums"
)

// The game files' own amount, before any unit the aura gives it: the base points plus the roll's
// mean, so 14 with one die side is 15, and 9 with ten sides is 14.5.
func (e *Effect) BaseValue() float64 {
	if e.DieSides <= 0 {
		return e.BasePoints
	}
	return e.BasePoints + float64(e.DieSides+1)/2
}

// The game files state a percentage as an integer: 16, not 0.16.
func (e *Effect) Percent() float64 {
	return e.BaseValue() / 100
}

// The game files state rage on a 0-1000 bar: a -30 cost modifier is 3 rage, Charge's energize of
// 150 is 15.
func (e *Effect) Tenths() float64 {
	return e.BaseValue() / 10
}

// The value read as a time, which is the unit a duration or delay modifier states it in.
func (e *Effect) TimeValue() time.Duration {
	return core.DurationFromMillis(e.BaseValue())
}

// EffectAuraPeriod: how long one tick of the aura lasts.
func (e *Effect) Period() time.Duration {
	return core.DurationFromMillis(e.PeriodMs)
}

func (e *Effect) Coeff() float64 {
	return e.SPCoef
}

func (e *Effect) APCoeff() float64 {
	return e.APCoef
}

// The spell this effect fires, or Nil where it fires nothing.
func (e *Effect) Trigger() *Spell {
	return Find(e.TriggerID)
}

// The amount at a caster level: the middle of the range MinAt and MaxAt read, which is the base value
// plus the per-level gain over the spell's BaseLevel, stopping at the level the spell stops scaling
// at. Both levels are the owning spell's, stamped onto the effect at generation, so an effect answers
// the same amount however the caller reached it. An amount that does not roll is the whole number both
// ends read; a rolled one keeps the half its mean can fall on.
func (e *Effect) AverageAt(level int32) float64 {
	return e.MeanAt(level)
}

// Average, Min, Max, Mean and Roll read the sim's character level; the At forms take one.
func (e *Effect) Average() float64 {
	return e.AverageAt(core.CharacterLevel)
}

func (e *Effect) Min() float64 {
	return e.MinAt(core.CharacterLevel)
}

func (e *Effect) Max() float64 {
	return e.MaxAt(core.CharacterLevel)
}

func (e *Effect) Mean() float64 {
	return e.MeanAt(core.CharacterLevel)
}

// The amount to hand CalcDamage or CalcHealing for one cast.
func (e *Effect) Roll(sim *core.Simulation) float64 {
	return e.RollAt(sim, core.CharacterLevel)
}

func (e *Effect) levelGain(level int32) float32 {
	// MaxLevel 0 is the game files' "no cap", which a spell with no SpellLevels row carries.
	lvl := level
	if e.MaxLevel > 0 && int32(e.MaxLevel) < lvl {
		lvl = int32(e.MaxLevel)
	}

	// Levels count from BaseLevel, not SpellLevel. The two differ on no player spell in TBC's files.
	delta := max(lvl-int32(e.BaseLevel), 0)

	return float32(float32(delta) * float32(e.PPL))
}

// The ends of the tooltip range, the rule tools/database's DeriveRankAmount generates the class tables
// with: the base points and the per-level gain, floored, plus the lowest die (1, or none on an effect
// with no die sides), to the same sum rounded up plus every die side. One die side is a fixed amount,
// which a fractional gain spreads over the two whole numbers either side, as DeriveRankAmount does:
// Flame Shock 10447 reads 163 to 164.
//
// float32 is load-bearing: EffectRealPointsPerLevel is a float32 widened into the DB
// (3.79999995231628), and multiplying in float64 moves the result off the tooltip.
func (e *Effect) MinAt(level int32) float64 {
	low, _ := e.spread(level)
	return low
}

func (e *Effect) MaxAt(level int32) float64 {
	_, high := e.spread(level)
	return high
}

func (e *Effect) spread(level int32) (float64, float64) {
	base := float64(float32(e.BasePoints) + e.levelGain(level))
	dice := float64(max(e.DieSides, 0))
	return math.Floor(base) + min(dice, 1), math.Ceil(base) + dice
}

// The amount for one cast: rolled evenly between MinAt and MaxAt, as the class tables' SpellDataRange
// rolls, or the one amount both ends read.
func (e *Effect) RollAt(sim *core.Simulation, level int32) float64 {
	low, high := e.spread(level)
	if low == high {
		return low
	}
	label := "Damage Roll"
	if e.Type == dbcenums.E_HEAL {
		label = "Healing Roll"
	}
	return sim.RollWithLabel(low, high, label)
}

// What a cast averages before power: the middle of the range.
func (e *Effect) MeanAt(level int32) float64 {
	low, high := e.spread(level)
	return (low + high) / 2
}

// Roll as a core.BaseDamageCalculator, for the AoE damage calls: each target rolls its own base.
func (e *Effect) RollPerTarget(sim *core.Simulation, _ *core.Spell) float64 {
	return e.Roll(sim)
}

// Whether the effect deals an amount of damage it states itself, rather than one off a weapon:
// E_SCHOOL_DAMAGE or E_HEALTH_LEECH.
func (e *Effect) StatesADamageAmount() bool {
	return e.Type == dbcenums.E_SCHOOL_DAMAGE || e.Type == dbcenums.E_HEALTH_LEECH
}
