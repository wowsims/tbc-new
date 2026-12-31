package core

import (
	"fmt"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

// The source unit, false when there is none or, with a warning on the value, when it does not have the resource.
func (rot *APLRotation) sourceUnitWith(ref *proto.UnitReference, has func(*Unit) bool, resource string, uuid *proto.UUID) (UnitReference, bool) {
	unit := rot.GetSourceUnit(ref)
	resolvedUnit := unit.Get()
	if resolvedUnit == nil {
		return unit, false
	}
	if !has(resolvedUnit) {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Warning, "%s does not use %s", resolvedUnit.Label, resource)
		return unit, false
	}
	return unit, true
}

type APLValueCurrentHealth struct {
	APLFloatValue
	DefaultAPLValueImpl
	unit UnitReference
}

func (rot *APLRotation) newValueCurrentHealth(config *proto.APLValueCurrentHealth, uuid *proto.UUID) APLValue {
	unit, ok := rot.sourceUnitWith(config.SourceUnit, (*Unit).HasHealthBar, "Health", uuid)
	if !ok {
		return nil
	}
	return &APLValueCurrentHealth{
		unit: unit,
	}
}
func (value *APLValueCurrentHealth) GetFloat(sim *Simulation) float64 {
	return value.unit.Get().CurrentHealth()
}
func (value *APLValueCurrentHealth) String() string {
	return "Current Health"
}

type APLValueCurrentHealthPercent struct {
	APLFloatValue
	DefaultAPLValueImpl
	unit UnitReference
}

func (rot *APLRotation) newValueCurrentHealthPercent(config *proto.APLValueCurrentHealthPercent, uuid *proto.UUID) APLValue {
	unit, ok := rot.sourceUnitWith(config.SourceUnit, (*Unit).HasHealthBar, "Health", uuid)
	if !ok {
		return nil
	}
	return &APLValueCurrentHealthPercent{
		unit: unit,
	}
}
func (value *APLValueCurrentHealthPercent) GetFloat(sim *Simulation) float64 {
	return value.unit.Get().CurrentHealthPercent()
}
func (value *APLValueCurrentHealthPercent) String() string {
	return fmt.Sprintf("Current Health %%")
}

type APLValueMaxHealth struct {
	APLFloatValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueMaxHealth(_ *proto.APLValueMaxHealth, uuid *proto.UUID) APLValue {
	unit := rot.unit
	if !unit.HasHealthBar() {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Warning, "%s does not use Health", unit.Label)
		return nil
	}
	return &APLValueMaxHealth{
		unit: unit,
	}
}
func (value *APLValueMaxHealth) GetFloat(sim *Simulation) float64 {
	return value.unit.MaxHealth()
}
func (value *APLValueMaxHealth) String() string {
	return "Max Health"
}

type APLValueCurrentMana struct {
	APLFloatValue
	DefaultAPLValueImpl
	unit UnitReference
}

func (rot *APLRotation) newValueCurrentMana(config *proto.APLValueCurrentMana, uuid *proto.UUID) APLValue {
	unit, ok := rot.sourceUnitWith(config.SourceUnit, (*Unit).HasManaBar, "Mana", uuid)
	if !ok {
		return nil
	}
	return &APLValueCurrentMana{
		unit: unit,
	}
}
func (value *APLValueCurrentMana) GetFloat(sim *Simulation) float64 {
	// During a hardcast, the mana left once the cast pays its cost, as the cost checks read it.
	return value.unit.Get().manaAfterHardcast(sim)
}
func (value *APLValueCurrentMana) String() string {
	return "Current Mana"
}

type APLValueCurrentManaPercent struct {
	APLFloatValue
	DefaultAPLValueImpl
	unit UnitReference
}

func (rot *APLRotation) newValueCurrentManaPercent(config *proto.APLValueCurrentManaPercent, uuid *proto.UUID) APLValue {
	unit, ok := rot.sourceUnitWith(config.SourceUnit, (*Unit).HasManaBar, "Mana", uuid)
	if !ok {
		return nil
	}
	return &APLValueCurrentManaPercent{
		unit: unit,
	}
}
func (value *APLValueCurrentManaPercent) GetFloat(sim *Simulation) float64 {
	unit := value.unit.Get()
	return unit.manaAfterHardcast(sim) / unit.MaxMana()
}
func (value *APLValueCurrentManaPercent) String() string {
	return fmt.Sprintf("Current Mana %%")
}

type APLValueMaxMana struct {
	APLFloatValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueMaxMana(_ *proto.APLValueMaxMana, uuid *proto.UUID) APLValue {
	unit := rot.unit
	if !unit.HasManaBar() {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Warning, "%s does not use Mana", unit.Label)
		return nil
	}
	return &APLValueMaxMana{
		unit: unit,
	}
}
func (value *APLValueMaxMana) GetFloat(sim *Simulation) float64 {
	return value.unit.MaxMana()
}
func (value *APLValueMaxMana) String() string {
	return "Max Mana"
}

type APLValueCurrentManaRegen struct {
	APLFloatValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueCurrentManaRegen(_ *proto.APLValueCurrentManaRegen, uuid *proto.UUID) APLValue {
	unit := rot.unit
	if !unit.HasManaBar() {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Warning, "%s does not use Mana", unit.Label)
		return nil
	}
	return &APLValueCurrentManaRegen{
		unit: unit,
	}
}
func (value *APLValueCurrentManaRegen) GetFloat(sim *Simulation) float64 {
	return value.unit.manaTickWhileCasting
}
func (value *APLValueCurrentManaRegen) String() string {
	return "Mana Regen while casting"
}

type APLValueCurrentRage struct {
	APLFloatValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueCurrentRage(_ *proto.APLValueCurrentRage, uuid *proto.UUID) APLValue {
	unit := rot.unit
	if !unit.HasRageBar() {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Warning, "%s does not use Rage", unit.Label)
		return nil
	}
	return &APLValueCurrentRage{
		unit: unit,
	}
}
func (value *APLValueCurrentRage) GetFloat(sim *Simulation) float64 {
	return value.unit.CurrentRage()
}
func (value *APLValueCurrentRage) String() string {
	return "Current Rage"
}

type APLValueMaxRage struct {
	APLFloatValue
	DefaultAPLValueImpl
	maxRage float64
}

func (rot *APLRotation) newValueMaxRage(_ *proto.APLValueMaxRage, uuid *proto.UUID) APLValue {
	unit := rot.unit
	if !unit.HasRageBar() {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Error, "%s does not use Rage", unit.Label)
		return nil
	}
	return &APLValueMaxRage{
		maxRage: unit.MaximumRage(),
	}
}
func (value *APLValueMaxRage) GetFloat(sim *Simulation) float64 {
	return value.maxRage
}
func (value *APLValueMaxRage) String() string {
	return fmt.Sprintf("Max Rage(%f)", value.maxRage)
}

type APLValueCurrentEnergy struct {
	APLFloatValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueCurrentEnergy(_ *proto.APLValueCurrentEnergy, uuid *proto.UUID) APLValue {
	unit := rot.unit
	if !unit.HasEnergyBar() {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Warning, "%s does not use Energy", unit.Label)
		return nil
	}
	return &APLValueCurrentEnergy{
		unit: unit,
	}
}
func (value *APLValueCurrentEnergy) GetFloat(sim *Simulation) float64 {
	return value.unit.CurrentEnergy()
}
func (value *APLValueCurrentEnergy) String() string {
	return "Current Energy"
}

type APLValueMaxEnergy struct {
	APLFloatValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueMaxEnergy(_ *proto.APLValueMaxEnergy, uuid *proto.UUID) APLValue {
	unit := rot.unit
	if !unit.HasEnergyBar() {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Error, "%s does not use Energy", unit.Label)
		return nil
	}
	return &APLValueMaxEnergy{
		unit: unit,
	}
}
func (value *APLValueMaxEnergy) GetFloat(sim *Simulation) float64 {
	return value.unit.MaximumEnergy()
}
func (value *APLValueMaxEnergy) String() string {
	return "Max Energy"
}

type APLValueTimeToNextEnergyTick struct {
	APLDurationValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueTimeToNextEnergyTick(_ *proto.APLValueTimeToNextEnergyTick, uuid *proto.UUID) APLValue {
	unit := rot.unit
	if !unit.HasEnergyBar() {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Warning, "%s does not use Energy", unit.Label)
		return nil
	}
	return &APLValueTimeToNextEnergyTick{
		unit: unit,
	}
}
func (value *APLValueTimeToNextEnergyTick) GetDuration(sim *Simulation) time.Duration {
	return value.unit.TimeToNextEnergyTick(sim)
}
func (value *APLValueTimeToNextEnergyTick) String() string {
	return "Time To Next Energy Tick"
}

type APLValueEnergyTimeToTarget struct {
	APLDurationValue
	DefaultAPLValueImpl
	unit         *Unit
	targetEnergy APLValue
}

func (rot *APLRotation) newValueEnergyTimeToTarget(config *proto.APLValueEnergyTimeToTarget, uuid *proto.UUID) APLValue {
	unit := rot.unit
	if !unit.HasEnergyBar() {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Warning, "%s does not use Energy", unit.Label)
		return nil
	}

	targetEnergy := rot.coerceTo(rot.newAPLValue(config.TargetEnergy), proto.APLValueType_ValueTypeFloat)
	if targetEnergy == nil {
		return nil
	}

	return &APLValueEnergyTimeToTarget{
		unit:         unit,
		targetEnergy: targetEnergy,
	}
}
func (value *APLValueEnergyTimeToTarget) GetDuration(sim *Simulation) time.Duration {
	return value.unit.TimeToTargetEnergy(sim, value.targetEnergy.GetFloat(sim))
}
func (value *APLValueEnergyTimeToTarget) String() string {
	return "Estimated Time To Target Energy"
}

type APLValueCurrentComboPoints struct {
	APLIntValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueCurrentComboPoints(_ *proto.APLValueCurrentComboPoints, uuid *proto.UUID) APLValue {
	unit := rot.unit
	if !unit.HasEnergyBar() {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Warning, "%s does not use Combo Points", unit.Label)
		return nil
	}
	return &APLValueCurrentComboPoints{
		unit: unit,
	}
}
func (value *APLValueCurrentComboPoints) GetInt(sim *Simulation) int32 {
	return value.unit.ComboPoints()
}
func (value *APLValueCurrentComboPoints) String() string {
	return "Current Combo Points"
}

type APLValueMaxComboPoints struct {
	APLIntValue
	DefaultAPLValueImpl
	maxComboPoints int32
}

func (rot *APLRotation) newValueMaxComboPoints(_ *proto.APLValueMaxComboPoints, uuid *proto.UUID) APLValue {
	unit := rot.unit
	if !unit.HasEnergyBar() {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Error, "%s does not use Combo Points", unit.Label)
		return nil
	}
	return &APLValueMaxComboPoints{
		maxComboPoints: unit.MaxComboPoints(),
	}
}
func (value *APLValueMaxComboPoints) GetInt(sim *Simulation) int32 {
	return value.maxComboPoints
}
func (value *APLValueMaxComboPoints) String() string {
	return fmt.Sprintf("Max Combo Points(%d)", value.maxComboPoints)
}

type APLValueCurrentGenericResource struct {
	DefaultAPLValueImpl
	unit *Unit
}
