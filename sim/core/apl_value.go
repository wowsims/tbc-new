package core

import (
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

type APLValue interface {
	// Returns all inner APLValues.
	GetInnerValues() []APLValue

	// The type of value that will be returned.
	Type() proto.APLValueType

	// Gets the value, assuming it is a particular type. Usually only one of
	// these should be implemented in each class.
	GetBool(*Simulation) bool
	GetInt(*Simulation) int32
	GetFloat(*Simulation) float64
	GetDuration(*Simulation) time.Duration
	GetString(*Simulation) string

	// Performs optional post-processing.
	Finalize(*APLRotation)

	// Pretty-print string for debugging.
	String() string

	setUuid(*proto.UUID) // From DefaultAPLValueImpl, which every value embeds.
}

// Provides empty implementations for the GetX() value interface functions.
type DefaultAPLValueImpl struct {
	Uuid *proto.UUID
}

func (impl *DefaultAPLValueImpl) setUuid(uuid *proto.UUID) { impl.Uuid = uuid }

func (impl DefaultAPLValueImpl) GetInnerValues() []APLValue { return nil }
func (impl DefaultAPLValueImpl) Finalize(*APLRotation)      {}

func (impl DefaultAPLValueImpl) GetBool(sim *Simulation) bool {
	panic("Unimplemented GetBool")
}
func (impl DefaultAPLValueImpl) GetInt(sim *Simulation) int32 {
	panic("Unimplemented GetInt")
}
func (impl DefaultAPLValueImpl) GetFloat(sim *Simulation) float64 {
	panic("Unimplemented GetFloat")
}
func (impl DefaultAPLValueImpl) GetDuration(sim *Simulation) time.Duration {
	panic("Unimplemented GetDuration")
}
func (impl DefaultAPLValueImpl) GetString(sim *Simulation) string {
	panic("Unimplemented GetString")
}

// Each gives the value that embeds it its Type. It comes first in the struct, as an empty last field adds padding.
type (
	APLBoolValue     struct{}
	APLIntValue      struct{}
	APLFloatValue    struct{}
	APLDurationValue struct{}
)

func (APLBoolValue) Type() proto.APLValueType     { return proto.APLValueType_ValueTypeBool }
func (APLIntValue) Type() proto.APLValueType      { return proto.APLValueType_ValueTypeInt }
func (APLFloatValue) Type() proto.APLValueType    { return proto.APLValueType_ValueTypeFloat }
func (APLDurationValue) Type() proto.APLValueType { return proto.APLValueType_ValueTypeDuration }

func (rot *APLRotation) newAPLValue(config *proto.APLValue) APLValue {
	return rot.newAPLValueWithContext(config, nil)
}

func (rot *APLRotation) newAPLValueWithContext(config *proto.APLValue, groupVariables map[string]*proto.APLValue) APLValue {
	if config == nil {
		return nil
	}

	customValue := rot.unit.Env.GetAgentFromUnit(rot.unit).NewAPLValue(rot, config)
	if customValue != nil {
		return customValue
	}

	var value APLValue
	switch config.Value.(type) {
	// Operators
	case *proto.APLValue_Const:
		value = rot.newValueConst(config.GetConst(), config.Uuid)
	case *proto.APLValue_And:
		value = rot.newValueAnd(config.GetAnd(), config.Uuid, groupVariables)
	case *proto.APLValue_Or:
		value = rot.newValueOr(config.GetOr(), config.Uuid, groupVariables)
	case *proto.APLValue_Not:
		value = rot.newValueNot(config.GetNot(), config.Uuid, groupVariables)
	case *proto.APLValue_Cmp:
		value = rot.newValueCompare(config.GetCmp(), config.Uuid, groupVariables)
	case *proto.APLValue_Math:
		value = rot.newValueMath(config.GetMath(), config.Uuid, groupVariables)
	case *proto.APLValue_Max:
		value = rot.newValueMax(config.GetMax(), config.Uuid, groupVariables)
	case *proto.APLValue_Min:
		value = rot.newValueMin(config.GetMin(), config.Uuid, groupVariables)

	// Encounter
	case *proto.APLValue_CurrentTime:
		value = rot.newValueCurrentTime(config.GetCurrentTime(), config.Uuid)
	case *proto.APLValue_CurrentTimePercent:
		value = rot.newValueCurrentTimePercent(config.GetCurrentTimePercent(), config.Uuid)
	case *proto.APLValue_RemainingTime:
		value = rot.newValueRemainingTime(config.GetRemainingTime(), config.Uuid)
	case *proto.APLValue_RemainingTimePercent:
		value = rot.newValueRemainingTimePercent(config.GetRemainingTimePercent(), config.Uuid)
	case *proto.APLValue_IsExecutePhase:
		value = rot.newValueIsExecutePhase(config.GetIsExecutePhase(), config.Uuid)
	case *proto.APLValue_NumberTargets:
		value = rot.newValueNumberTargets(config.GetNumberTargets(), config.Uuid)
	case *proto.APLValue_TargetIsActive:
		value = rot.newValueTargetIsActive(config.GetTargetIsActive(), config.Uuid)
	case *proto.APLValue_NumActiveAdds:
		value = rot.newValueNumActiveAdds(config.GetNumActiveAdds(), config.Uuid)
	case *proto.APLValue_TimeUntilTargetActive:
		value = rot.newValueTimeUntilTargetActive(config.GetTimeUntilTargetActive(), config.Uuid)
	case *proto.APLValue_TimeUntilTargetDies:
		value = rot.newValueTimeUntilTargetDies(config.GetTimeUntilTargetDies(), config.Uuid)

	// Boss
	case *proto.APLValue_BossSpellIsCasting:
		value = rot.newValueBossSpellIsCasting(config.GetBossSpellIsCasting(), config.Uuid)
	case *proto.APLValue_BossSpellTimeToReady:
		value = rot.newValueBossSpellTimeToReady(config.GetBossSpellTimeToReady(), config.Uuid)
	case *proto.APLValue_BossCurrentTarget:
		value = rot.newValueBossCurrentTarget(config.GetBossCurrentTarget(), config.Uuid)
	case *proto.APLValue_TargetIsMobType:
		value = rot.newValueTargetIsMobType(config.GetTargetIsMobType(), config.Uuid)
	case *proto.APLValue_TargetIsBleedImmune:
		value = rot.newValueTargetIsBleedImmune(config.GetTargetIsBleedImmune(), config.Uuid)

	// Resources
	case *proto.APLValue_CurrentHealth:
		value = rot.newValueCurrentHealth(config.GetCurrentHealth(), config.Uuid)
	case *proto.APLValue_CurrentHealthPercent:
		value = rot.newValueCurrentHealthPercent(config.GetCurrentHealthPercent(), config.Uuid)
	case *proto.APLValue_CurrentMana:
		value = rot.newValueCurrentMana(config.GetCurrentMana(), config.Uuid)
	case *proto.APLValue_CurrentManaPercent:
		value = rot.newValueCurrentManaPercent(config.GetCurrentManaPercent(), config.Uuid)
	case *proto.APLValue_CurrentRage:
		value = rot.newValueCurrentRage(config.GetCurrentRage(), config.Uuid)
	case *proto.APLValue_CurrentEnergy:
		value = rot.newValueCurrentEnergy(config.GetCurrentEnergy(), config.Uuid)
	case *proto.APLValue_CurrentComboPoints:
		value = rot.newValueCurrentComboPoints(config.GetCurrentComboPoints(), config.Uuid)
	case *proto.APLValue_MaxHealth:
		value = rot.newValueMaxHealth(config.GetMaxHealth(), config.Uuid)
	case *proto.APLValue_MaxMana:
		value = rot.newValueMaxMana(config.GetMaxMana(), config.Uuid)
	case *proto.APLValue_CurrentManaRegen:
		value = rot.newValueCurrentManaRegen(config.GetCurrentManaRegen(), config.Uuid)
	case *proto.APLValue_MaxComboPoints:
		value = rot.newValueMaxComboPoints(config.GetMaxComboPoints(), config.Uuid)
	case *proto.APLValue_MaxEnergy:
		value = rot.newValueMaxEnergy(config.GetMaxEnergy(), config.Uuid)
	case *proto.APLValue_MaxRage:
		value = rot.newValueMaxRage(config.GetMaxRage(), config.Uuid)
	case *proto.APLValue_TimeToNextEnergyTick:
		value = rot.newValueTimeToNextEnergyTick(config.GetTimeToNextEnergyTick(), config.Uuid)
	case *proto.APLValue_EnergyTimeToTarget:
		value = rot.newValueEnergyTimeToTarget(config.GetEnergyTimeToTarget(), config.Uuid)

	// Unit
	case *proto.APLValue_UnitIsMoving:
		value = rot.newValueUnitIsMoving(config.GetUnitIsMoving(), config.Uuid)
	case *proto.APLValue_UnitDistance:
		value = rot.newValueUnitDistance(config.GetUnitDistance(), config.Uuid)
	case *proto.APLValue_UnitMovementSpeed:
		value = rot.newValueUnitMovementSpeed(config.GetUnitMovementSpeed(), config.Uuid)

	// GCD
	case *proto.APLValue_GcdIsReady:
		value = rot.newValueGCDIsReady(config.GetGcdIsReady(), config.Uuid)
	case *proto.APLValue_GcdTimeToReady:
		value = rot.newValueGCDTimeToReady(config.GetGcdTimeToReady(), config.Uuid)

	// Auto attacks
	case *proto.APLValue_AutoSwingTime:
		value = rot.newValueAutoSwingTime(config.GetAutoSwingTime(), config.Uuid)
	case *proto.APLValue_AutoTimeToNext:
		value = rot.newValueAutoTimeToNext(config.GetAutoTimeToNext(), config.Uuid)
	case *proto.APLValue_AutoTimeSinceLast:
		value = rot.newValueAutoTimeSinceLast(config.GetAutoTimeSinceLast(), config.Uuid)

	// Spells
	case *proto.APLValue_SpellIsKnown:
		value = rot.newValueSpellIsKnown(config.GetSpellIsKnown(), config.Uuid)
	case *proto.APLValue_SpellCanCast:
		value = rot.newValueSpellCanCast(config.GetSpellCanCast(), config.Uuid)
	case *proto.APLValue_SpellInRange:
		value = rot.newValueSpellInRange(config.GetSpellInRange(), config.Uuid)
	case *proto.APLValue_SpellIsReady:
		value = rot.newValueSpellIsReady(config.GetSpellIsReady(), config.Uuid)
	case *proto.APLValue_SpellTimeToReady:
		value = rot.newValueSpellTimeToReady(config.GetSpellTimeToReady(), config.Uuid)
	case *proto.APLValue_SpellCastTime:
		value = rot.newValueSpellCastTime(config.GetSpellCastTime(), config.Uuid)
	case *proto.APLValue_SpellTravelTime:
		value = rot.newValueSpellTravelTime(config.GetSpellTravelTime(), config.Uuid)
	case *proto.APLValue_SpellCpm:
		value = rot.newValueSpellCPM(config.GetSpellCpm(), config.Uuid)
	case *proto.APLValue_RemainingCastTime:
		value = rot.newValueRemainingCastTime(config.GetRemainingCastTime(), config.Uuid)
	case *proto.APLValue_SpellIsCasting:
		value = rot.newValueSpellIsCasting(config.GetSpellIsCasting(), config.Uuid)
	case *proto.APLValue_SpellIsChanneling:
		value = rot.newValueSpellIsChanneling(config.GetSpellIsChanneling(), config.Uuid)
	case *proto.APLValue_SpellChanneledTicks:
		value = rot.newValueSpellChanneledTicks(config.GetSpellChanneledTicks(), config.Uuid)
	case *proto.APLValue_SpellCurrentCost:
		value = rot.newValueSpellCurrentCost(config.GetSpellCurrentCost(), config.Uuid)
	case *proto.APLValue_SpellNumCharges:
		value = rot.newValueSpellNumCharges(config.GetSpellNumCharges(), config.Uuid)
	case *proto.APLValue_SpellTimeToCharge:
		value = rot.newValueSpellTimeToCharge(config.GetSpellTimeToCharge(), config.Uuid)
	case *proto.APLValue_SpellGcdHastedDuration:
		value = rot.newValueSpellGCDHastedDuration(config.GetSpellGcdHastedDuration(), config.Uuid)
	case *proto.APLValue_SpellFullCooldown:
		value = rot.newValueSpellFullCooldown(config.GetSpellFullCooldown(), config.Uuid)
	case *proto.APLValue_SpellInFlight:
		value = rot.newValueSpellInFlight(config.GetSpellInFlight(), config.Uuid)
	case *proto.APLValue_SpellExpectedDpet:
		value = rot.newValueSpellExpectedDpet(config.GetSpellExpectedDpet(), config.Uuid)
	case *proto.APLValue_SpellIsHitCapped:
		value = rot.newValueSpellIsHitCapped(config.GetSpellIsHitCapped(), config.Uuid)
	case *proto.APLValue_SpellIsExpertiseCapped:
		value = rot.newValueSpellIsExpertiseCapped(config.GetSpellIsExpertiseCapped(), config.Uuid)

	// Auras
	case *proto.APLValue_AuraIsKnown:
		value = rot.newValueAuraIsKnown(config.GetAuraIsKnown(), config.Uuid)
	case *proto.APLValue_AuraIsActive:
		value = rot.newValueAuraIsActive(config.GetAuraIsActive(), config.Uuid)
	case *proto.APLValue_AuraIsInactive:
		value = rot.newValueAuraIsInactive(config.GetAuraIsInactive(), config.Uuid)
	case *proto.APLValue_AuraIsActiveOnAllTargets:
		value = rot.newValueAuraIsActiveOnAllTargets(config.GetAuraIsActiveOnAllTargets(), config.Uuid)
	case *proto.APLValue_AuraIsActiveOnAnyTarget:
		value = rot.newValueAuraIsActiveOnAnyTarget(config.GetAuraIsActiveOnAnyTarget(), config.Uuid)
	case *proto.APLValue_AuraRemainingTime:
		value = rot.newValueAuraRemainingTime(config.GetAuraRemainingTime(), config.Uuid)
	case *proto.APLValue_AuraNumStacks:
		value = rot.newValueAuraNumStacks(config.GetAuraNumStacks(), config.Uuid)
	case *proto.APLValue_AuraInternalCooldown:
		value = rot.newValueAuraInternalCooldown(config.GetAuraInternalCooldown(), config.Uuid)
	case *proto.APLValue_AuraIcdIsReady:
		value = rot.newValueAuraICDIsReady(config.GetAuraIcdIsReady(), config.Uuid)
	case *proto.APLValue_AuraShouldRefresh:
		value = rot.newValueAuraShouldRefresh(config.GetAuraShouldRefresh(), config.Uuid)
	case *proto.APLValue_AuraDuration:
		value = rot.newValueAuraDuration(config.GetAuraDuration(), config.Uuid)

	// Aura sets
	case *proto.APLValue_AllItemStatProcsActive:
		value = rot.newValueAllItemStatProcsActive(config.GetAllItemStatProcsActive(), config.Uuid)
	case *proto.APLValue_AnyItemStatProcsActive:
		value = rot.newValueAnyItemStatProcsActive(config.GetAnyItemStatProcsActive(), config.Uuid)
	case *proto.APLValue_AnyItemStatProcsAvailable:
		value = rot.newValueAnyItemStatProcsAvailable(config.GetAnyItemStatProcsAvailable(), config.Uuid)
	case *proto.APLValue_ItemProcsMinRemainingTime:
		value = rot.newValueItemProcsMinRemainingTime(config.GetItemProcsMinRemainingTime(), config.Uuid)
	case *proto.APLValue_ItemProcsMaxRemainingIcd:
		value = rot.newValueItemsProcsMaxRemainingICD(config.GetItemProcsMaxRemainingIcd(), config.Uuid)
	case *proto.APLValue_NumEquippedStatProcItems:
		value = rot.newValueNumEquippedStatProcItems(config.GetNumEquippedStatProcItems(), config.Uuid)
	case *proto.APLValue_NumStatBuffCooldowns:
		value = rot.newValueNumStatBuffCooldowns(config.GetNumStatBuffCooldowns(), config.Uuid)
	case *proto.APLValue_AnyStatBuffCooldownsActive:
		value = rot.newValueAnyStatBuffCooldownsActive(config.GetAnyStatBuffCooldownsActive(), config.Uuid)
	case *proto.APLValue_AnyStatBuffCooldownsMinDuration:
		value = rot.newValueAnyStatBuffCooldownsMinDuration(config.GetAnyStatBuffCooldownsMinDuration(), config.Uuid)

	// Dots
	case *proto.APLValue_DotIsActive:
		value = rot.newValueDotIsActive(config.GetDotIsActive(), config.Uuid)
	case *proto.APLValue_DotIsActiveOnAllTargets:
		value = rot.newValueDotIsActiveOnAllTargets(config.GetDotIsActiveOnAllTargets(), config.Uuid)
	case *proto.APLValue_DotIsActiveOnAnyTarget:
		value = rot.newValueDotIsActiveOnAnyTarget(config.GetDotIsActiveOnAnyTarget(), config.Uuid)
	case *proto.APLValue_DotRemainingTime:
		value = rot.newValueDotRemainingTime(config.GetDotRemainingTime(), config.Uuid)
	case *proto.APLValue_DotLowestRemainingTime:
		value = rot.newValueDotLowestRemainingTime(config.GetDotLowestRemainingTime(), config.Uuid)
	case *proto.APLValue_DotTickFrequency:
		value = rot.newValueDotTickFrequency(config.GetDotTickFrequency(), config.Uuid)
	case *proto.APLValue_DotTimeToNextTick:
		value = rot.newValueDotTimeToNextTick(config.GetDotTimeToNextTick(), config.Uuid)
	case *proto.APLValue_DotBaseDuration:
		value = rot.newValueDotBaseDuration(config.GetDotBaseDuration(), config.Uuid)
	case *proto.APLValue_DotPercentIncrease:
		value = rot.newValueDotPercentIncrease(config.GetDotPercentIncrease(), config.Uuid)
	case *proto.APLValue_DotTickRatePercentIncrease:
		value = rot.newValueDotTickRatePercentIncrease(config.GetDotTickRatePercentIncrease(), config.Uuid)

	// Sequences
	case *proto.APLValue_SequenceIsComplete:
		value = rot.newValueSequenceIsComplete(config.GetSequenceIsComplete(), config.Uuid)
	case *proto.APLValue_SequenceIsReady:
		value = rot.newValueSequenceIsReady(config.GetSequenceIsReady(), config.Uuid)
	case *proto.APLValue_SequenceTimeToReady:
		value = rot.newValueSequenceTimeToReady(config.GetSequenceTimeToReady(), config.Uuid)

	// Properties
	case *proto.APLValue_ChannelClipDelay:
		value = rot.newValueChannelClipDelay(config.GetChannelClipDelay(), config.Uuid)
	case *proto.APLValue_InputDelay:
		value = rot.newValueInputDelay(config.GetInputDelay(), config.Uuid)

	case *proto.APLValue_VariableRef:
		value = rot.newValueVariableRef(config.GetVariableRef(), config.Uuid)

	case *proto.APLValue_VariablePlaceholder:
		// If we have group variables, replace the placeholder immediately
		if groupVariables != nil {
			placeholder := config.GetVariablePlaceholder()
			if replacement, ok := groupVariables[placeholder.Name]; ok {
				// Create a new value from the replacement
				return rot.newAPLValueWithContext(replacement, groupVariables)
			}
		}
		// Otherwise create the placeholder as normal
		value = rot.newValueVariablePlaceholder(config.GetVariablePlaceholder(), config.Uuid)

	case *proto.APLValue_ActionGroupUsed:
		value = rot.newValueActionGroupUsed(config.GetActionGroupUsed(), config.Uuid)

	// Item Swap
	case *proto.APLValue_ActiveItemSwapSet:
		value = rot.newValueActiveItemSwapSet(config.GetActiveItemSwapSet(), config.Uuid)

	case *proto.APLValue_MultipleCdUsages:
		value = rot.newValueMultipleCdUsages(config.GetMultipleCdUsages(), config.Uuid)

	// Consumables
	case *proto.APLValue_SelectedPotion:
		value = rot.newValueSelectedPotion(config.GetSelectedPotion(), config.Uuid)
	case *proto.APLValue_SelectedConjured:
		value = rot.newValueSelectedConjured(config.GetSelectedConjured(), config.Uuid)

	default:
		value = nil
	}

	if value != nil {
		value.setUuid(config.Uuid)
	}

	return value
}

// Default implementation of Agent.NewAPLValue so each spec doesn't need this boilerplate.
func (unit *Unit) NewAPLValue(rot *APLRotation, config *proto.APLValue) APLValue {
	return nil
}
