package core

import (
	"github.com/wowsims/tbc/sim/core/proto"
)

type APLValueUnitIsMoving struct {
	APLBoolValue
	DefaultAPLValueImpl
	unit UnitReference
}

func (rot *APLRotation) newValueUnitIsMoving(config *proto.APLValueUnitIsMoving, _ *proto.UUID) APLValue {
	unit := rot.GetSourceUnit(config.SourceUnit)
	if unit.Get() == nil {
		return nil
	}
	return &APLValueUnitIsMoving{
		unit: unit,
	}
}
func (value *APLValueUnitIsMoving) GetBool(sim *Simulation) bool {
	return value.unit.Get().Moving
}
func (value *APLValueUnitIsMoving) String() string {
	return "Is Moving"
}

type APLValueUnitDistance struct {
	APLFloatValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueUnitDistance(_ *proto.APLValueUnitDistance, _ *proto.UUID) APLValue {
	return &APLValueUnitDistance{
		unit: rot.unit,
	}
}
func (value *APLValueUnitDistance) GetFloat(sim *Simulation) float64 {
	return value.unit.DistanceFromTarget
}
func (value *APLValueUnitDistance) String() string {
	return "Unit Distance From Target"
}

type APLValueUnitMovementSpeed struct {
	APLFloatValue
	DefaultAPLValueImpl
	unit UnitReference
}

func (rot *APLRotation) newValueUnitMovementSpeed(config *proto.APLValueUnitMovementSpeed, _ *proto.UUID) APLValue {
	unit := rot.GetSourceUnit(config.SourceUnit)
	if unit.Get() == nil {
		return nil
	}
	return &APLValueUnitMovementSpeed{
		unit: unit,
	}
}
func (value *APLValueUnitMovementSpeed) GetFloat(sim *Simulation) float64 {
	return value.unit.Get().GetMovementSpeed()
}
func (value *APLValueUnitMovementSpeed) String() string {
	return "Movement Speed"
}
