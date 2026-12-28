package core

import (
	"fmt"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

// What a value that reads one spell holds. The label is its name in String.
type spellValue struct {
	DefaultAPLValueImpl
	spell *Spell
	label string
}

func (value *spellValue) String() string {
	return fmt.Sprintf("%s(%s)", value.label, value.spell.ActionID)
}

// The value build makes of the spell, nil when the unit does not know it.
func (rot *APLRotation) newSpellValue(label string, spellId *proto.ActionID, build func(spellValue) APLValue) APLValue {
	spell := rot.GetAPLSpell(spellId)
	if spell == nil {
		return nil
	}
	return build(spellValue{spell: spell, label: label})
}

func (rot *APLRotation) newValueSpellIsKnown(config *proto.APLValueSpellIsKnown, uuid *proto.UUID) APLValue {
	spell := rot.GetAPLSpell(config.SpellId)
	return rot.newValueConst(&proto.APLValueConst{
		Val: Ternary(spell != nil, "true", "false"),
	}, uuid)
}

type APLValueSpellCanCast struct {
	APLBoolValue
	spellValue
}

func (rot *APLRotation) newValueSpellCanCast(config *proto.APLValueSpellCanCast, _ *proto.UUID) APLValue {
	return rot.newSpellValue("Can Cast", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellCanCast{spellValue: base} })
}
func (value *APLValueSpellCanCast) GetBool(sim *Simulation) bool {
	return value.spell.CanCastOrQueue(sim, value.spell.Unit.CurrentTarget)
}

type APLValueSpellInRange struct {
	APLBoolValue
	spellValue
}

func (rot *APLRotation) newValueSpellInRange(config *proto.APLValueSpellInRange, _ *proto.UUID) APLValue {
	return rot.newSpellValue("In Range", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellInRange{spellValue: base} })
}
func (value *APLValueSpellInRange) GetBool(_ *Simulation) bool {
	return value.spell.InRange()
}

type APLValueSpellIsReady struct {
	APLBoolValue
	spellValue
}

func (rot *APLRotation) newValueSpellIsReady(config *proto.APLValueSpellIsReady, _ *proto.UUID) APLValue {
	return rot.newSpellValue("Is Ready", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellIsReady{spellValue: base} })
}
func (value *APLValueSpellIsReady) GetBool(sim *Simulation) bool {
	return value.spell.rotationTimeToReady(sim) <= MaxSpellQueueWindow
}

type APLValueSpellTimeToReady struct {
	APLDurationValue
	spellValue
}

func (rot *APLRotation) newValueSpellTimeToReady(config *proto.APLValueSpellTimeToReady, _ *proto.UUID) APLValue {
	return rot.newSpellValue("Time To Ready", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellTimeToReady{spellValue: base} })
}
func (value *APLValueSpellTimeToReady) GetDuration(sim *Simulation) time.Duration {
	return value.spell.rotationTimeToReady(sim)
}
func (value *APLValueSpellTimeToReady) GetFloat(sim *Simulation) float64 {
	return value.spell.rotationTimeToReady(sim).Seconds()
}

type APLValueSpellCastTime struct {
	APLDurationValue
	spellValue
}

func (rot *APLRotation) newValueSpellCastTime(config *proto.APLValueSpellCastTime, _ *proto.UUID) APLValue {
	return rot.newSpellValue("Cast Time", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellCastTime{spellValue: base} })
}
func (value *APLValueSpellCastTime) GetDuration(_ *Simulation) time.Duration {
	return value.spell.CastTime()
}

type APLValueSpellTravelTime struct {
	APLDurationValue
	spellValue
}

func (rot *APLRotation) newValueSpellTravelTime(config *proto.APLValueSpellTravelTime, _ *proto.UUID) APLValue {
	return rot.newSpellValue("Travel Time", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellTravelTime{spellValue: base} })
}
func (value *APLValueSpellTravelTime) GetDuration(_ *Simulation) time.Duration {
	return value.spell.TravelTime()
}

type APLValueSpellCPM struct {
	APLFloatValue
	spellValue
}

func (rot *APLRotation) newValueSpellCPM(config *proto.APLValueSpellCPM, _ *proto.UUID) APLValue {
	return rot.newSpellValue("CPM", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellCPM{spellValue: base} })
}
func (value *APLValueSpellCPM) GetFloat(sim *Simulation) float64 {
	return value.spell.CurCPM(sim)
}

type APLValueRemainingCastTime struct {
	APLDurationValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueRemainingCastTime(_ *proto.APLValueRemainingCastTime, _ *proto.UUID) APLValue {
	return &APLValueRemainingCastTime{unit: rot.unit}
}

// The time to the end of the unit's running hardcast, and 0 with nothing cast. A channel reads 0, as it
// reads false for Spell Is Casting. The pick at the cast end reads 0, where Spell Is Casting still reads true.
func (value *APLValueRemainingCastTime) GetDuration(sim *Simulation) time.Duration {
	hc := &value.unit.Hardcast
	if hc.IsChanneled {
		return 0
	}
	return hc.timeLeft(sim.CurrentTime)
}
func (value *APLValueRemainingCastTime) String() string {
	return "Remaining Cast Time"
}

type APLValueSpellIsCasting struct {
	APLBoolValue
	spellValue
}

func (rot *APLRotation) newValueSpellIsCasting(config *proto.APLValueSpellIsCasting, _ *proto.UUID) APLValue {
	return rot.newSpellValue("IsCasting", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellIsCasting{spellValue: base} })
}

// True while the spell is hardcast, through the rotation's pick at its end. A channel reads false: it is
// Spell Is Channeling.
func (value *APLValueSpellIsCasting) GetBool(sim *Simulation) bool {
	unit := value.spell.Unit
	hc := &unit.Hardcast
	return unit.hardcastRuns(sim) && !hc.IsChanneled && hc.ActionID.SameAction(value.spell.ActionID)
}

type APLValueSpellIsChanneling struct {
	APLBoolValue
	spellValue
}

func (rot *APLRotation) newValueSpellIsChanneling(config *proto.APLValueSpellIsChanneling, _ *proto.UUID) APLValue {
	return rot.newSpellValue("IsChanneling", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellIsChanneling{spellValue: base} })
}
func (value *APLValueSpellIsChanneling) GetBool(_ *Simulation) bool {
	return value.spell.Unit.ChanneledDot != nil && value.spell.Unit.ChanneledDot.Spell == value.spell
}

type APLValueSpellChanneledTicks struct {
	APLIntValue
	spellValue
}

func (rot *APLRotation) newValueSpellChanneledTicks(config *proto.APLValueSpellChanneledTicks, _ *proto.UUID) APLValue {
	return rot.newSpellValue("ChanneledTicks", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellChanneledTicks{spellValue: base} })
}
func (value *APLValueSpellChanneledTicks) GetInt(_ *Simulation) int32 {
	channeledDot := value.spell.Unit.ChanneledDot
	if channeledDot == nil || channeledDot.Spell != value.spell {
		return 0
	} else {
		return channeledDot.TickCount()
	}
}

type APLValueSpellCurrentCost struct {
	APLFloatValue
	spellValue
}

func (rot *APLRotation) newValueSpellCurrentCost(config *proto.APLValueSpellCurrentCost, _ *proto.UUID) APLValue {
	return rot.newSpellValue("CurrentCost", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellCurrentCost{spellValue: base} })
}
func (value *APLValueSpellCurrentCost) GetFloat(_ *Simulation) float64 {
	spell := value.spell
	if spell.Cost == nil {
		return 0
	}
	return spell.Cost.GetCurrentCost()
}

// Spell Charges
type APLValueSpellNumCharges struct {
	APLIntValue
	spellValue
}

func (rot *APLRotation) newValueSpellNumCharges(config *proto.APLValueSpellNumCharges, _ *proto.UUID) APLValue {
	return rot.newSpellValue("SpellNumCharges", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellNumCharges{spellValue: base} })
}

func (value *APLValueSpellNumCharges) GetInt(_ *Simulation) int32 {
	return int32(value.spell.GetNumCharges())
}

type APLValueSpellTimeToCharge struct {
	APLDurationValue
	spellValue
}

func (rot *APLRotation) newValueSpellTimeToCharge(config *proto.APLValueSpellTimeToCharge, _ *proto.UUID) APLValue {
	return rot.newSpellValue("SpellTimeToCharge", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellTimeToCharge{spellValue: base} })
}

func (value *APLValueSpellTimeToCharge) GetDuration(sim *Simulation) time.Duration {
	return value.spell.NextChargeIn(sim)
}

func (value *APLValueSpellTimeToCharge) GetFloat(sim *Simulation) float64 {
	return value.GetDuration(sim).Seconds()
}

// GCD duration
type APLValueSpellGCDHastedDuration struct {
	APLDurationValue
	spellValue
}

func (rot *APLRotation) newValueSpellGCDHastedDuration(config *proto.APLValueSpellGCDHastedDuration, _ *proto.UUID) APLValue {
	return rot.newSpellValue("SpellGCDHastedDuration", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellGCDHastedDuration{spellValue: base} })
}

func (value *APLValueSpellGCDHastedDuration) GetDuration(_ *Simulation) time.Duration {
	defaultCast := value.spell.DefaultCast
	if value.spell.IgnoreHaste {
		return defaultCast.GCD
	}
	gcdMin := TernaryDuration(defaultCast.GCDMin != 0, defaultCast.GCDMin, GCDMin)
	hastedDuration := value.spell.Unit.ApplyCastSpeed(defaultCast.GCD).Round(time.Millisecond)
	return max(gcdMin, hastedDuration)
}

func (value *APLValueSpellGCDHastedDuration) GetFloat(sim *Simulation) float64 {
	return value.GetDuration(sim).Seconds()
}

// Full Cooldown duration
type APLValueSpellFullCooldown struct {
	APLDurationValue
	spellValue
}

func (rot *APLRotation) newValueSpellFullCooldown(config *proto.APLValueSpellFullCooldown, _ *proto.UUID) APLValue {
	return rot.newSpellValue("SpellFullCooldown", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellFullCooldown{spellValue: base} })
}

func (value *APLValueSpellFullCooldown) GetDuration(sim *Simulation) time.Duration {
	return value.spell.FullCooldown()
}

// Spell In Flight
type APLValueSpellInFlight struct {
	APLBoolValue
	spellValue
}

func (rot *APLRotation) NewValueSpellInFlight(config *proto.APLValueSpellInFlight, uuid *proto.UUID) APLValue {
	return rot.newValueSpellInFlight(config, uuid)
}

func (rot *APLRotation) newValueSpellInFlight(config *proto.APLValueSpellInFlight, _ *proto.UUID) APLValue {
	return rot.newSpellValue("SpellInFlight", config.SpellId, func(base spellValue) APLValue { return &APLValueSpellInFlight{spellValue: base} })
}

func (value *APLValueSpellInFlight) GetBool(sim *Simulation) bool {
	return value.spell.Unit.SpellInFlight(value.spell)
}

// The expected damage of one full cast if cast now, its hit and all its ticks, over the time the cast
// costs the caster: the cast time or channel, or the GCD when that is longer. Only what lands before the
// fight ends counts.
type APLValueSpellExpectedDpet struct {
	APLFloatValue
	spellValue
	targetRef UnitReference
}

func (rot *APLRotation) newValueSpellExpectedDpet(config *proto.APLValueSpellExpectedDpet, _ *proto.UUID) APLValue {
	spell := rot.GetAPLSpell(config.SpellId)
	if spell == nil || (spell.expectedInitialDamageInternal == nil && spell.expectedTickDamageInternal == nil) {
		return nil
	}
	return &APLValueSpellExpectedDpet{
		spell: spell, label: "Spell Expected DPET",
		targetRef: rot.GetTargetUnit(config.TargetUnit),
	}
}

func (value *APLValueSpellExpectedDpet) GetFloat(sim *Simulation) float64 {
	spell := value.spell
	target := value.targetRef.Get()

	cast := spell.DefaultCast
	if !spell.IgnoreHaste {
		cast.GCD = spell.hastedGCD(cast.GCD)
		cast.CastTime = spell.CastTime().Round(time.Millisecond)
	}

	remaining := sim.GetRemainingDuration()
	landsAt := cast.CastTime + spell.TravelTime()
	if landsAt > remaining {
		return 0
	}

	var damage float64
	if spell.expectedInitialDamageInternal != nil {
		damage += spell.ExpectedInitialDamage(sim, target)
	}
	if dot := spell.Dot(target); dot != nil {
		channeled := spell.Flags.Matches(SpellFlagChanneled)
		tickPeriod := dot.CalcTickPeriod()
		// A channel ticks from the start of the cast, a DoT from when it lands.
		firstTickFrom := landsAt
		if channeled {
			firstTickFrom = 0
		}
		ticks := int32(min(time.Duration(dot.ExpectedTickCount()), (remaining-firstTickFrom)/tickPeriod))
		if spell.expectedTickDamageInternal != nil {
			damage += spell.ExpectedTickDamage(sim, target) * float64(ticks)
		}
		if channeled {
			cast.CastTime = tickPeriod * time.Duration(ticks)
		}
	}

	// A spell with no GCD and no cast time (an auto attack, an off-GCD instant) scores 0.
	executeTime := cast.EffectiveTime()
	if executeTime == 0 {
		return 0
	}
	return damage / executeTime.Seconds()
}

// The table's base chances are float sums, so a stat equal to the cap can leave a remainder of about 1e-17.
const capTolerance = 1e-9

// Whether the spell cannot miss the current target: the spell table's miss for magic, which never goes below
// the 1% every spell keeps, and the weapon miss of a special for melee and ranged, which leaves out the
// dual-wield penalty of auto attacks. It reads the table alone, so a spell that always hits or rolls its miss
// through another spell reads as its table does.
type APLValueSpellIsHitCapped struct {
	APLBoolValue
	spellValue
	targetRef UnitReference
	magic     bool
}

func (rot *APLRotation) newValueSpellIsHitCapped(config *proto.APLValueSpellIsHitCapped, _ *proto.UUID) APLValue {
	return rot.newSpellValue("Is Hit Capped", config.SpellId, func(base spellValue) APLValue {
		return &APLValueSpellIsHitCapped{
			spellValue: base,
			targetRef:  rot.GetTargetUnit(nil),
			magic:      base.spell.rolledDefenseType() == DefenseTypeMagic,
		}
	})
}
func (value *APLValueSpellIsHitCapped) GetBool(_ *Simulation) bool {
	spell := value.spell
	attackTable := spell.Unit.AttackTables[value.targetRef.Get().UnitIndex]
	if value.magic {
		return spell.SpellChanceToMiss(attackTable) <= SpellMissFloor+capTolerance
	}
	return spell.physicalMissChanceNoDWPenalty(attackTable) <= capTolerance
}

// Whether the current target can neither dodge the spell nor, while the unit stands in front of it, parry it.
// Only the melee table has dodge and parry, so anything else is capped, as is a spell flagged No Active
// Defense, which the target's chances read as zero, or one that cannot be dodged, for its dodge.
type APLValueSpellIsExpertiseCapped struct {
	APLBoolValue
	spellValue
	targetRef UnitReference
	melee     bool
}

func (rot *APLRotation) newValueSpellIsExpertiseCapped(config *proto.APLValueSpellIsExpertiseCapped, _ *proto.UUID) APLValue {
	return rot.newSpellValue("Is Expertise Capped", config.SpellId, func(base spellValue) APLValue {
		return &APLValueSpellIsExpertiseCapped{
			spellValue: base,
			targetRef:  rot.GetTargetUnit(nil),
			melee:      base.spell.rolledDefenseType() == DefenseTypeMelee,
		}
	})
}
func (value *APLValueSpellIsExpertiseCapped) GetBool(_ *Simulation) bool {
	if !value.melee {
		return true
	}
	spell := value.spell
	target := value.targetRef.Get()
	attackTable := spell.Unit.AttackTables[target.UnitIndex]
	if !spell.Flags.Matches(SpellFlagCannotBeDodged) && target.GetTotalDodgeChanceAsDefender(spell, attackTable) > capTolerance {
		return false
	}
	return !spell.Unit.PseudoStats.InFrontOfTarget || target.GetTotalParryChanceAsDefender(spell, attackTable) <= capTolerance
}
