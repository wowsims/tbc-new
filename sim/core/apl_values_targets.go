package core

import (
	"fmt"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

// The enemy target behind a unit, or nil for a unit that is not one.
func enemyTargetOf(unit *Unit) *Target {
	if unit == nil || unit.Type != EnemyUnit {
		return nil
	}
	return unit.Env.GetTargetByIndex(unit.Index)
}

// The time left until an absolute time, NeverExpires for none and 0 for one that has passed.
func timeUntil(sim *Simulation, at time.Duration) time.Duration {
	if at == NeverExpires {
		return NeverExpires
	}
	return max(at-sim.CurrentTime, 0)
}

// The current time while the target is enabled; else its schedule's next spawn, or NeverExpires with none.
func (target *Target) NextActiveAt(sim *Simulation) time.Duration {
	if target.IsEnabled() {
		return sim.CurrentTime
	}
	if target.Schedule != nil {
		return target.Schedule.NextActiveAt(sim)
	}
	return NeverExpires
}

// The schedule's despawn, at the latest the fight's end. Without one, the fight's end for a target that is or will be
// active, else NeverExpires. The fight's end is the one Remaining Time reads, an estimate in a fight that ends at a
// health.
func (target *Target) DiesAt(sim *Simulation) time.Duration {
	fightEnd := sim.CurrentTime + sim.GetRemainingDuration()
	if target.Schedule != nil {
		if at := target.Schedule.DiesAt(sim); at != NeverExpires {
			return min(at, fightEnd)
		}
	}
	if target.NextActiveAt(sim) != NeverExpires {
		return fightEnd
	}
	return NeverExpires
}

// The active targets other than the boss, target 0.
func (encounter *Encounter) NumActiveAdds() int {
	if encounter.AllTargets[0].IsEnabled() {
		return len(encounter.ActiveTargets) - 1
	}
	return len(encounter.ActiveTargets)
}

// Resolves the reference to an enemy target of the encounter, with a warning for a unit that is not one.
func (rot *APLRotation) getDesignTargetUnit(ref *proto.UnitReference, uuid *proto.UUID) (UnitReference, bool) {
	unit := rot.GetTargetUnit(ref)
	resolvedUnit := unit.Get()
	if resolvedUnit == nil {
		return unit, false
	}
	if enemyTargetOf(resolvedUnit) == nil {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Warning, "%s is not an enemy target", resolvedUnit.Label)
		return unit, false
	}
	return unit, true
}

type APLValueTargetIsActive struct {
	DefaultAPLValueImpl
	target UnitReference
}

func (rot *APLRotation) newValueTargetIsActive(config *proto.APLValueTargetIsActive, uuid *proto.UUID) APLValue {
	unit, ok := rot.getDesignTargetUnit(config.TargetUnit, uuid)
	if !ok {
		return nil
	}
	return &APLValueTargetIsActive{target: unit}
}
func (value *APLValueTargetIsActive) Type() proto.APLValueType {
	return proto.APLValueType_ValueTypeBool
}
func (value *APLValueTargetIsActive) GetBool(sim *Simulation) bool {
	target := enemyTargetOf(value.target.Get())
	return target != nil && target.IsEnabled()
}
func (value *APLValueTargetIsActive) String() string {
	return fmt.Sprintf("Target Is Active(%s)", value.target.Get().Label)
}

type APLValueNumActiveAdds struct {
	DefaultAPLValueImpl
}

func (rot *APLRotation) newValueNumActiveAdds(_ *proto.APLValueNumActiveAdds, _ *proto.UUID) APLValue {
	return &APLValueNumActiveAdds{}
}
func (value *APLValueNumActiveAdds) Type() proto.APLValueType {
	return proto.APLValueType_ValueTypeInt
}
func (value *APLValueNumActiveAdds) GetInt(sim *Simulation) int32 {
	return int32(sim.Encounter.NumActiveAdds())
}
func (value *APLValueNumActiveAdds) String() string {
	return "Num Active Adds"
}

type APLValueTimeUntilTargetActive struct {
	DefaultAPLValueImpl
	target UnitReference
}

func (rot *APLRotation) newValueTimeUntilTargetActive(config *proto.APLValueTimeUntilTargetActive, uuid *proto.UUID) APLValue {
	unit, ok := rot.getDesignTargetUnit(config.TargetUnit, uuid)
	if !ok {
		return nil
	}
	return &APLValueTimeUntilTargetActive{target: unit}
}
func (value *APLValueTimeUntilTargetActive) Type() proto.APLValueType {
	return proto.APLValueType_ValueTypeDuration
}
func (value *APLValueTimeUntilTargetActive) GetDuration(sim *Simulation) time.Duration {
	target := enemyTargetOf(value.target.Get())
	if target == nil {
		return NeverExpires
	}
	return timeUntil(sim, target.NextActiveAt(sim))
}
func (value *APLValueTimeUntilTargetActive) String() string {
	return fmt.Sprintf("Time Until Target Active(%s)", value.target.Get().Label)
}

type APLValueTimeUntilTargetDies struct {
	DefaultAPLValueImpl
	target UnitReference
}

func (rot *APLRotation) newValueTimeUntilTargetDies(config *proto.APLValueTimeUntilTargetDies, uuid *proto.UUID) APLValue {
	unit, ok := rot.getDesignTargetUnit(config.TargetUnit, uuid)
	if !ok {
		return nil
	}
	return &APLValueTimeUntilTargetDies{target: unit}
}
func (value *APLValueTimeUntilTargetDies) Type() proto.APLValueType {
	return proto.APLValueType_ValueTypeDuration
}
func (value *APLValueTimeUntilTargetDies) GetDuration(sim *Simulation) time.Duration {
	target := enemyTargetOf(value.target.Get())
	if target == nil {
		return NeverExpires
	}
	return timeUntil(sim, target.DiesAt(sim))
}
func (value *APLValueTimeUntilTargetDies) String() string {
	return fmt.Sprintf("Time Until Target Dies(%s)", value.target.Get().Label)
}
