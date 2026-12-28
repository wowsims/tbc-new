package core

import (
	"fmt"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// Parent struct for all APL values that perform checks on the set of buff auras
// associated with equipped proc items or stat buff cooldowns.
type APLValueItemStatProcCheck struct {
	DefaultAPLValueImpl

	baseName        string
	includeWarnings bool

	statTypesToMatch []stats.Stat
	matchingAuras    []*StatBuffAura
}

type statTypesConfig interface {
	GetStatType1() int32
	GetStatType2() int32
	GetStatType3() int32
}

type itemProcConfig interface {
	statTypesConfig
	GetMinIcdSeconds() float64
}

func (rot *APLRotation) newItemStatProcValue(valueName string, config itemProcConfig, requireMatch bool, uuid *proto.UUID) *APLValueItemStatProcCheck {
	statTypesToMatch := stats.IntTupleToStatsList(config.GetStatType1(), config.GetStatType2(), config.GetStatType3())
	minIcd := DurationFromSeconds(config.GetMinIcdSeconds())
	matchingAuras := rot.GetAPLItemProcAuras(statTypesToMatch, minIcd, requireMatch, uuid)

	if (len(matchingAuras) == 0) && requireMatch {
		return nil
	}

	return &APLValueItemStatProcCheck{
		baseName:         valueName,
		includeWarnings:  requireMatch,
		statTypesToMatch: statTypesToMatch,
		matchingAuras:    matchingAuras,
	}
}

// The value build makes of the item procs that match, nil with a warning for none.
func (rot *APLRotation) newItemProcsValue(label string, config itemProcConfig, uuid *proto.UUID, build func(*APLValueItemStatProcCheck) APLValue) APLValue {
	check := rot.newItemStatProcValue(label, config, true, uuid)
	if check == nil {
		return nil
	}
	return build(check)
}

// The value build makes of the cooldown stat buffs that match, nil with a warning for none.
func (rot *APLRotation) newStatBuffCooldownsValue(label string, config statTypesConfig, uuid *proto.UUID, build func(*APLValueItemStatProcCheck) APLValue) APLValue {
	statTypesToMatch := stats.IntTupleToStatsList(config.GetStatType1(), config.GetStatType2(), config.GetStatType3())
	matchingAuras := rot.character().GetMatchingStatBuffCooldownAuras(statTypesToMatch)
	if len(matchingAuras) == 0 {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Warning, "No cooldown stat buffs found for: %s", StringFromStatTypes(statTypesToMatch))
		return nil
	}
	return build(&APLValueItemStatProcCheck{
		baseName:         label,
		includeWarnings:  true,
		statTypesToMatch: statTypesToMatch,
		matchingAuras:    matchingAuras,
	})
}
func (value *APLValueItemStatProcCheck) String() string {
	return fmt.Sprintf("%s(%s)", value.baseName, StringFromStatTypes(value.statTypesToMatch))
}
func (value *APLValueItemStatProcCheck) Finalize(rot *APLRotation) {
	if !value.includeWarnings {
		return
	}

	validAuras := FilterSlice(value.matchingAuras, func(aura *StatBuffAura) bool {
		return !aura.IsSwapped
	})
	actionIDs := MapSlice(validAuras, func(aura *StatBuffAura) ActionID {
		return aura.ActionID
	})

	rot.ValidationMessageByUUID(value.Uuid, proto.LogLevel_Information, "%s will check the following auras: %s", value, StringFromActionIDs(actionIDs))
}

// Whether a matching aura is up at full stacks.
func (value *APLValueItemStatProcCheck) anyActiveAtMaxStacks() bool {
	for _, aura := range value.matchingAuras {
		if aura.IsActive() && (aura.GetStacks() == aura.MaxStacks) {
			return true
		}
	}

	return false
}

type APLValueAllItemStatProcsActive struct {
	APLBoolValue
	*APLValueItemStatProcCheck
}

func (rot *APLRotation) newValueAllItemStatProcsActive(config *proto.APLValueAllItemStatProcsActive, uuid *proto.UUID) APLValue {
	return rot.newItemProcsValue("AllItemStatProcsActive", config, uuid, func(check *APLValueItemStatProcCheck) APLValue {
		return &APLValueAllItemStatProcsActive{APLValueItemStatProcCheck: check}
	})
}
func (value *APLValueAllItemStatProcsActive) GetBool(sim *Simulation) bool {
	for _, aura := range value.matchingAuras {
		if (!aura.IsActive() || (aura.GetStacks() < aura.MaxStacks)) && aura.CanProc(sim) {
			return false
		}
	}

	return true
}

type APLValueAnyItemStatProcsActive struct {
	APLBoolValue
	*APLValueItemStatProcCheck
}

func (rot *APLRotation) newValueAnyItemStatProcsActive(config *proto.APLValueAnyItemStatProcsActive, uuid *proto.UUID) APLValue {
	return rot.newItemProcsValue("AnyItemStatProcsActive", config, uuid, func(check *APLValueItemStatProcCheck) APLValue {
		return &APLValueAnyItemStatProcsActive{APLValueItemStatProcCheck: check}
	})
}
func (value *APLValueAnyItemStatProcsActive) GetBool(_ *Simulation) bool {
	return value.anyActiveAtMaxStacks()
}

type APLValueAnyItemStatProcsAvailable struct {
	APLBoolValue
	*APLValueItemStatProcCheck
}

func (rot *APLRotation) newValueAnyItemStatProcsAvailable(config *proto.APLValueAnyItemStatProcsAvailable, uuid *proto.UUID) APLValue {
	return rot.newItemProcsValue("AnyItemStatProcsAvailable", config, uuid, func(check *APLValueItemStatProcCheck) APLValue {
		return &APLValueAnyItemStatProcsAvailable{APLValueItemStatProcCheck: check}
	})
}

// unsure if this works correctly based on a weird bug i observed...
// this was seemingly returning true if no matching auras were found
// need to debug further
func (value *APLValueAnyItemStatProcsAvailable) GetBool(sim *Simulation) bool {
	if len(value.matchingAuras) == 0 {
		return false
	}
	for _, aura := range value.matchingAuras {
		if !aura.IsActive() && aura.CanProc(sim) && aura.Icd != nil && aura.Icd.TimeToReady(sim) == 0 {
			return true
		}
	}

	return false
}

type APLValueItemProcsMinRemainingTime struct {
	APLDurationValue
	*APLValueItemStatProcCheck
}

func (rot *APLRotation) newValueItemProcsMinRemainingTime(config *proto.APLValueItemProcsMinRemainingTime, uuid *proto.UUID) APLValue {
	return rot.newItemProcsValue("ItemProcsMinRemainingTime", config, uuid, func(check *APLValueItemStatProcCheck) APLValue {
		return &APLValueItemProcsMinRemainingTime{APLValueItemStatProcCheck: check}
	})
}
func (value *APLValueItemProcsMinRemainingTime) GetDuration(sim *Simulation) time.Duration {
	minRemainingTime := NeverExpires

	for _, aura := range value.matchingAuras {
		if aura.IsActive() {
			minRemainingTime = min(minRemainingTime, aura.RemainingDuration(sim))
		}
	}

	return minRemainingTime
}

type APLValueItemProcsMaxRemainingICD struct {
	APLDurationValue
	*APLValueItemStatProcCheck
}

func (rot *APLRotation) newValueItemsProcsMaxRemainingICD(config *proto.APLValueItemProcsMaxRemainingICD, uuid *proto.UUID) APLValue {
	return rot.newItemProcsValue("ItemProcsMaxRemainingICD", config, uuid, func(check *APLValueItemStatProcCheck) APLValue {
		return &APLValueItemProcsMaxRemainingICD{APLValueItemStatProcCheck: check}
	})
}
func (value *APLValueItemProcsMaxRemainingICD) GetDuration(sim *Simulation) time.Duration {
	var maxRemainingICD time.Duration

	for _, aura := range value.matchingAuras {
		if aura.CanProc(sim) && !aura.IsActive() && (aura.Icd != nil) {
			maxRemainingICD = max(maxRemainingICD, aura.Icd.TimeToReady(sim))
		}
	}

	return maxRemainingICD
}

type APLValueNumEquippedStatProcItems struct {
	APLIntValue
	*APLValueItemStatProcCheck
}

func (rot *APLRotation) newValueNumEquippedStatProcItems(config *proto.APLValueNumEquippedStatProcItems, uuid *proto.UUID) APLValue {
	return &APLValueNumEquippedStatProcItems{
		APLValueItemStatProcCheck: rot.newItemStatProcValue("NumEquippedStatProcItems", config, false, uuid),
	}
}
func (value *APLValueNumEquippedStatProcItems) GetInt(sim *Simulation) int32 {
	return int32(len(FilterSlice(value.matchingAuras, func(aura *StatBuffAura) bool {
		return aura.CanProc(sim)
	})))
}

type APLValueNumStatBuffCooldowns struct {
	APLIntValue
	DefaultAPLValueImpl

	statTypesToMatch []stats.Stat
	matchingSpells   []*Spell
}

func (rot *APLRotation) newValueNumStatBuffCooldowns(config *proto.APLValueNumStatBuffCooldowns, _ *proto.UUID) APLValue {
	character := rot.character()
	statTypesToMatch := stats.IntTupleToStatsList(config.StatType1, config.StatType2, config.StatType3)
	matchingSpells := character.GetMatchingStatBuffSpells(statTypesToMatch)

	return &APLValueNumStatBuffCooldowns{
		statTypesToMatch: statTypesToMatch,
		matchingSpells:   matchingSpells,
	}
}
func (value *APLValueNumStatBuffCooldowns) String() string {
	return fmt.Sprintf("NumStatBuffCooldowns(%s)", StringFromStatTypes(value.statTypesToMatch))
}
func (value *APLValueNumStatBuffCooldowns) GetInt(_ *Simulation) int32 {
	validSpellCount := int32(0)
	for _, spell := range value.matchingSpells {
		if !spell.Flags.Matches(SpellFlagSwapped) {
			validSpellCount++
		}
	}
	return validSpellCount
}
func (value *APLValueNumStatBuffCooldowns) Finalize(rot *APLRotation) {
	actionIDs := MapSlice(value.matchingSpells, func(spell *Spell) ActionID {
		return spell.ActionID
	})

	rot.ValidationMessageByUUID(value.Uuid, proto.LogLevel_Information, "%s will count the currently equipped subset of: %s", value, StringFromActionIDs(actionIDs))
}

type APLValueAnyStatBuffCooldownsActive struct {
	APLBoolValue
	*APLValueItemStatProcCheck
}

func (rot *APLRotation) newValueAnyStatBuffCooldownsActive(config *proto.APLValueAnyStatBuffCooldownsActive, uuid *proto.UUID) APLValue {
	return rot.newStatBuffCooldownsValue("AnyStatBuffCooldownsActive", config, uuid, func(check *APLValueItemStatProcCheck) APLValue {
		return &APLValueAnyStatBuffCooldownsActive{APLValueItemStatProcCheck: check}
	})
}
func (value *APLValueAnyStatBuffCooldownsActive) GetBool(_ *Simulation) bool {
	return value.anyActiveAtMaxStacks()
}

type APLValueAnyStatBuffCooldownsMinDuration struct {
	APLDurationValue
	*APLValueItemStatProcCheck
}

func (rot *APLRotation) newValueAnyStatBuffCooldownsMinDuration(config *proto.APLValueAnyStatBuffCooldownsMinDuration, uuid *proto.UUID) APLValue {
	return rot.newStatBuffCooldownsValue("AnyStatBuffCooldownsMinDuration", config, uuid, func(check *APLValueItemStatProcCheck) APLValue {
		return &APLValueAnyStatBuffCooldownsMinDuration{APLValueItemStatProcCheck: check}
	})
}
func (value *APLValueAnyStatBuffCooldownsMinDuration) GetDuration(sim *Simulation) time.Duration {
	minRemainingDuration := NeverExpires

	for _, aura := range value.matchingAuras {
		if aura.IsActive() && (aura.GetStacks() == aura.MaxStacks) {
			minRemainingDuration = min(minRemainingDuration, aura.RemainingDuration(sim))
		}
	}

	return minRemainingDuration
}
