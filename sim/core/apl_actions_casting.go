package core

import (
	"fmt"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

type APLActionCastSpell struct {
	defaultAPLActionImpl
	spell  *Spell
	target UnitReference
}

func (rot *APLRotation) newActionCastSpell(config *proto.APLActionCastSpell) APLActionImpl {
	spell := rot.GetAPLSpell(config.SpellId)
	if spell == nil {
		return nil
	}
	target := rot.GetTargetUnit(config.Target)
	if target.Get() == nil {
		return nil
	}
	return &APLActionCastSpell{
		spell:  spell,
		target: target,
	}
}
func (action *APLActionCastSpell) IsReady(sim *Simulation) bool {
	return action.spell.CanCastOrQueue(sim, action.target.Get()) && !action.spell.majorCooldownWaits(sim)
}

// A major cooldown that is not reactive goes only at a GCD-ready look, unless a sequence runs it.
func (spell *Spell) majorCooldownWaits(sim *Simulation) bool {
	return spell.Flags.Matches(SpellFlagMCD) &&
		!spell.Flags.Matches(SpellFlagReactive) &&
		!spell.Unit.GCD.IsReady(sim) &&
		!spell.Unit.Rotation.inSequence
}
func (action *APLActionCastSpell) Execute(sim *Simulation) {
	action.spell.CastOrQueue(sim, action.target.Get())
}
func (action *APLActionCastSpell) String() string {
	return fmt.Sprintf("Cast Spell(%s)", action.spell.ActionID)
}

// Runs the action's own post-finalize step, then warns for each spell the action and its inner
// actions cast from out of reach. The actions a group reference expands to are skipped: the
// group's own actions warn.
func (rot *APLRotation) postFinalize(action *APLAction) {
	action.impl.PostFinalize(rot)
	all := action.GetAllActions()
	inGroup := make(map[*APLAction]bool)
	for _, inner := range all {
		if ref, ok := inner.impl.(*APLActionGroupReference); ok {
			for _, grouped := range ref.GetInnerActions() {
				inGroup[grouped] = true
			}
		}
	}
	for _, inner := range all {
		if spell := castSpellOf(inner.impl); spell != nil && !inGroup[inner] {
			rot.warnIfNeverInRange(spell)
		}
	}
}

// The spell a cast action casts or queues, nil for any other action.
func castSpellOf(impl APLActionImpl) *Spell {
	switch impl := impl.(type) {
	case *APLActionCastSpell:
		return impl.spell
	case *APLActionCastFriendlySpell:
		return impl.spell
	case *APLActionChannelSpell:
		return impl.spell
	case *APLActionMultidot:
		return impl.spell
	case *APLActionStrictMultidot:
		return impl.spell
	case *APLActionMultishield:
		return impl.spell
	}
	return nil
}

// The range check refuses a cast from farther than the spell's MaxRange, so a spell that does not
// reach the distance the character starts at is never cast unless the rotation moves it closer.
func (rot *APLRotation) warnIfNeverInRange(spell *Spell) {
	reach := spell.MaxRange
	start := rot.unit.StartDistanceFromTarget
	if reach == 0 || start <= reach || rot.canMoveCloser() {
		return
	}
	rot.ValidationMessage(proto.LogLevel_Warning, "%s reaches %.0f yd and the character starts %.0f yd from the target; nothing in the rotation moves it closer, so it is never cast.", spell.ActionID, reach, start)
}

// Whether a move, a custom rotation or a cast that carries the caster to its target sits anywhere in
// the rotation or the pre-pull. A Move Duration moves on the spot and does not count, and a cast that
// carries the caster to its target counts only when it can fire from the start distance.
func (rot *APLRotation) canMoveCloser() bool {
	if !rot.canMoveCloserKnown {
		rot.canMoveCloserKnown = true
		rot.canMoveCloserValue = anyMovesCloser(rot.allAPLActions()) || anyMovesCloser(rot.allPrepullActions())
	}
	return rot.canMoveCloserValue
}

func anyMovesCloser(actions []*APLAction) bool {
	for _, action := range actions {
		switch impl := action.impl.(type) {
		case *APLActionMove, *APLActionCustomRotation:
			return true
		case *APLActionCastSpell:
			spell := impl.spell
			if spell.Flags.Matches(SpellFlagMovesToTarget) {
				start := spell.Unit.StartDistanceFromTarget
				if spell.MinRange <= start && start <= spell.MaxRange {
					return true
				}
			}
		}
	}
	return false
}

type APLActionCastFriendlySpell struct {
	defaultAPLActionImpl
	spell  *Spell
	target UnitReference
}

func (rot *APLRotation) newActionCastFriendlySpell(config *proto.APLActionCastFriendlySpell) APLActionImpl {
	spell := rot.GetAPLSpell(config.SpellId)
	if spell == nil {
		return nil
	}
	target := rot.GetTargetUnit(config.Target)
	if target.Get() == nil {
		return nil
	}
	return &APLActionCastFriendlySpell{
		spell:  spell,
		target: target,
	}
}
func (action *APLActionCastFriendlySpell) IsReady(sim *Simulation) bool {
	return action.spell.CanCastOrQueue(sim, action.target.Get()) && !action.spell.majorCooldownWaits(sim)
}
func (action *APLActionCastFriendlySpell) Execute(sim *Simulation) {
	action.spell.CastOrQueue(sim, action.target.Get())
}
func (action *APLActionCastFriendlySpell) String() string {
	return fmt.Sprintf("Cast Friendly Spell(%s)", action.spell.ActionID)
}

type APLActionChannelSpell struct {
	defaultAPLActionImpl
	spell       *Spell
	target      UnitReference
	interruptIf APLValue
	allowRecast bool
}

func (rot *APLRotation) newActionChannelSpell(config *proto.APLActionChannelSpell) APLActionImpl {
	interruptIf := rot.coerceTo(rot.newAPLValue(config.InterruptIf), proto.APLValueType_ValueTypeBool)
	if interruptIf == nil {
		return rot.newActionCastSpell(&proto.APLActionCastSpell{
			SpellId: config.SpellId,
			Target:  config.Target,
		})
	}

	spell := rot.GetAPLSpell(config.SpellId)
	if spell == nil {
		return nil
	}
	if !spell.Flags.Matches(SpellFlagChanneled) {
		return nil
	}

	target := rot.GetTargetUnit(config.Target)
	if target.Get() == nil {
		return nil
	}

	return &APLActionChannelSpell{
		spell:       spell,
		target:      target,
		interruptIf: interruptIf,
		allowRecast: config.AllowRecast,
	}
}
func (action *APLActionChannelSpell) GetAPLValues() []APLValue {
	return []APLValue{action.interruptIf}
}
func (action *APLActionChannelSpell) ReplaceAPLValues(replace func(APLValue) APLValue) {
	action.interruptIf = replace(action.interruptIf)
}
func (action *APLActionChannelSpell) IsReady(sim *Simulation) bool {
	return action.spell.CanCastOrQueue(sim, action.target.Get())
}
func (action *APLActionChannelSpell) Execute(sim *Simulation) {
	action.spell.CastOrQueue(sim, action.target.Get())
	action.spell.Unit.Rotation.interruptChannelIf = action.interruptIf
	action.spell.Unit.Rotation.allowChannelRecastOnInterrupt = action.allowRecast
}
func (action *APLActionChannelSpell) String() string {
	return fmt.Sprintf("Channel Spell(%s, interruptIf=%s)", action.spell.ActionID, action.interruptIf)
}

type APLActionMultidot struct {
	defaultAPLActionImpl
	spell      *Spell
	maxDots    int32
	maxOverlap APLValue

	nextTarget *Unit
}

func (rot *APLRotation) newActionMultidot(config *proto.APLActionMultidot) APLActionImpl {
	unit := rot.unit

	spell := rot.GetAPLMultidotSpell(config.SpellId)
	if spell == nil {
		return nil
	}

	maxOverlap := rot.coerceTo(rot.newAPLValue(config.MaxOverlap), proto.APLValueType_ValueTypeDuration)
	if maxOverlap == nil {
		maxOverlap = rot.newValueConst(&proto.APLValueConst{Val: "0ms"}, &proto.UUID{Value: ""})
	}

	maxDots := config.MaxDots
	maxTargets := unit.Env.TotalTargetCount()
	if spell.Flags.Matches(SpellFlagHelpful) {
		maxTargets = int32(len(unit.Env.Raid.AllPlayerUnits))
	}
	if maxTargets < maxDots {
		rot.ValidationMessage(proto.LogLevel_Warning, "Encounter only has %d targets. Using that for Max Dots instead of %d", maxTargets, maxDots)
		maxDots = maxTargets
	}

	return &APLActionMultidot{
		spell:      spell,
		maxDots:    maxDots,
		maxOverlap: maxOverlap,
	}
}
func (action *APLActionMultidot) GetAPLValues() []APLValue {
	return []APLValue{action.maxOverlap}
}
func (action *APLActionMultidot) ReplaceAPLValues(replace func(APLValue) APLValue) {
	action.maxOverlap = replace(action.maxOverlap)
}
func (action *APLActionMultidot) Reset(*Simulation) {
	action.nextTarget = nil
}
func (action *APLActionMultidot) IsReady(sim *Simulation) bool {
	maxOverlap := action.maxOverlap.GetDuration(sim)

	if action.spell.Flags.Matches(SpellFlagHelpful) {
		for i := int32(0); i < action.maxDots; i++ {
			target := sim.Raid.AllPlayerUnits[i]
			if dot := readDot(sim, action.spell.Dot(target)); (!dot.active || dot.remaining < maxOverlap) && action.spell.CanCastOrQueue(sim, target) {
				action.nextTarget = target
				return true
			}
		}
	} else {
		// The first maxDots active targets, since a target can be disabled or dead.
		dots := int32(0)
		for _, target := range sim.Encounter.AllTargetUnits {
			if !target.IsEnabled() {
				continue
			}
			if dots == action.maxDots {
				break
			}
			dots++
			if dot := readDot(sim, action.spell.Dot(target)); (!dot.active || dot.remaining < maxOverlap) && action.spell.CanCastOrQueue(sim, target) {
				action.nextTarget = target
				return true
			}
		}
	}
	return false
}
func (action *APLActionMultidot) Execute(sim *Simulation) {
	action.spell.CastOrQueue(sim, action.nextTarget)
}
func (action *APLActionMultidot) String() string {
	return fmt.Sprintf("Multidot(%s)", action.spell.ActionID)
}

type APLActionStrictMultidot struct {
	defaultAPLActionImpl
	unit       *Unit
	spell      *Spell
	maxDots    int32
	maxOverlap APLValue

	isHeal       bool
	targets      []*Unit
	actions      []*APLAction
	readyActions []*APLAction
	entry        *APLAction // The entry holding this action, whose condition the chain re-checks before each cast after the first.
}

func (rot *APLRotation) newActionStrictMultidot(config *proto.APLActionStrictMultidot) APLActionImpl {
	unit := rot.unit

	spell := rot.GetAPLMultidotSpell(config.SpellId)
	if spell == nil {
		return nil
	}

	maxOverlap := rot.coerceTo(rot.newAPLValue(config.MaxOverlap), proto.APLValueType_ValueTypeDuration)
	if maxOverlap == nil {
		maxOverlap = rot.newValueConst(&proto.APLValueConst{Val: "0ms"}, &proto.UUID{Value: ""})
	}

	isHeal := spell.Flags.Matches(SpellFlagHelpful)
	maxDots := config.MaxDots
	numTargets := int32(0)
	var targets = []*Unit{}
	if isHeal {
		targets = unit.Env.Raid.AllPlayerUnits
		numTargets = int32(len(targets))
	} else {
		numTargets = unit.Env.TotalTargetCount()
		targets = unit.Env.Encounter.AllTargetUnits
	}
	if numTargets < maxDots {
		rot.ValidationMessage(proto.LogLevel_Warning, "Encounter only has %d targets. Using that for Max Dots instead of %d", numTargets, maxDots)
		maxDots = numTargets
	}

	// Each step names its spell, as a Strict Sequence's cast steps do, so that the sequence holds it for the
	// cast-end pass.
	actions := []*APLAction{}
	for i := int32(0); i < numTargets; i++ {
		if isHeal {
			actions = append(actions, &APLAction{
				impl: rot.newActionCastSpell(&proto.APLActionCastSpell{
					SpellId: config.SpellId,
					Target: &proto.UnitReference{
						Type:  proto.UnitReference_Player,
						Index: targets[i].Index,
					},
				}),
				spell: spell,
			})
		} else {
			actions = append(actions, &APLAction{
				impl: rot.newActionCastSpell(&proto.APLActionCastSpell{
					SpellId: config.SpellId,
					Target: &proto.UnitReference{
						Type:  proto.UnitReference_Target,
						Index: targets[i].Index,
					},
				}),
				spell: spell,
			})
		}
	}

	return &APLActionStrictMultidot{
		unit:       rot.unit,
		spell:      spell,
		isHeal:     isHeal,
		maxDots:    maxDots,
		maxOverlap: maxOverlap,
		actions:    actions,
		targets:    targets,
	}
}
func (action *APLActionStrictMultidot) GetAPLValues() []APLValue {
	return []APLValue{action.maxOverlap}
}
func (action *APLActionStrictMultidot) ReplaceAPLValues(replace func(APLValue) APLValue) {
	action.maxOverlap = replace(action.maxOverlap)
}
func (action *APLActionStrictMultidot) Reset(*Simulation) {
	action.readyActions = []*APLAction{}
}
func (action *APLActionStrictMultidot) IsReady(sim *Simulation) bool {
	maxOverlap := action.maxOverlap.GetDuration(sim)
	action.readyActions = []*APLAction{}

	var previousTarget *Unit
	dots := int32(0)
	for i, target := range action.targets {
		if !target.IsEnabled() {
			continue
		}
		if dots == action.maxDots {
			break
		}
		dots++
		dot := readDot(sim, action.spell.Dot(target))
		if (!dot.active || dot.remaining < maxOverlap) && action.spell.CanCastOrQueue(sim, target) {
			action.readyActions = append(action.readyActions, action.actions[i])
			previousTarget = target
		} else if previousTarget != nil {
			previousDot := readDot(sim, action.spell.Dot(previousTarget))
			// Take the previous Dot + Cast Time into account for the overlap check
			if (!previousDot.active || dot.remaining-action.spell.EffectiveCastTime() <= previousDot.remaining) && action.spell.CanCastOrQueue(sim, target) {
				action.readyActions = append(action.readyActions, action.actions[i])
				previousTarget = target
			}
		}
	}

	return len(action.readyActions) > 0
}

// The gate re-checks the entry's If and the If of every Group Reference above it, at any depth. The
// Ifs of Sequence and Schedule wrappers only decide the start.
func (action *APLActionStrictMultidot) Execute(sim *Simulation) {
	groupConditions := action.unit.Rotation.groupConditions
	var gate APLValue
	if len(groupConditions) > 0 || action.entry.condition != nil {
		vals := make([]APLValue, 0, len(groupConditions)+1)
		vals = append(vals, groupConditions...)
		if action.entry.condition != nil {
			vals = append(vals, action.entry.condition)
		}
		gate = &APLValueAnd{vals: vals}
	}
	sequence := APLActionStrictSequence{
		unit:       action.unit,
		subactions: action.readyActions,
		gate:       gate,
	}
	sequence.Execute(sim)
}
func (action *APLActionStrictMultidot) String() string {
	return fmt.Sprintf("StrictMultidot(%s)", action.spell.ActionID)
}

type APLActionMultishield struct {
	defaultAPLActionImpl
	spell      *Spell
	maxShields int32
	maxOverlap APLValue

	nextTarget *Unit
}

func (rot *APLRotation) newActionMultishield(config *proto.APLActionMultishield) APLActionImpl {
	unit := rot.unit

	spell := rot.GetAPLMultishieldSpell(config.SpellId)
	if spell == nil {
		return nil
	}

	maxOverlap := rot.coerceTo(rot.newAPLValue(config.MaxOverlap), proto.APLValueType_ValueTypeDuration)
	if maxOverlap == nil {
		maxOverlap = rot.newValueConst(&proto.APLValueConst{Val: "0ms"}, &proto.UUID{Value: ""})
	}

	maxShields := config.MaxShields
	numTargets := int32(len(unit.Env.Raid.AllPlayerUnits))
	if numTargets < maxShields {
		rot.ValidationMessage(proto.LogLevel_Warning, "Encounter only has %d targets. Using that for Max Shields instead of %d", numTargets, maxShields)
		maxShields = numTargets
	}

	return &APLActionMultishield{
		spell:      spell,
		maxShields: maxShields,
		maxOverlap: maxOverlap,
	}
}
func (action *APLActionMultishield) GetAPLValues() []APLValue {
	return []APLValue{action.maxOverlap}
}
func (action *APLActionMultishield) ReplaceAPLValues(replace func(APLValue) APLValue) {
	action.maxOverlap = replace(action.maxOverlap)
}
func (action *APLActionMultishield) Reset(*Simulation) {
	action.nextTarget = nil
}
func (action *APLActionMultishield) IsReady(sim *Simulation) bool {
	maxOverlap := action.maxOverlap.GetDuration(sim)

	for i := int32(0); i < action.maxShields; i++ {
		target := sim.Raid.AllPlayerUnits[i]
		shield := action.spell.Shield(target)
		if (!shield.IsActive() || shield.RemainingDuration(sim) < maxOverlap) && action.spell.CanCastOrQueue(sim, target) {
			action.nextTarget = target
			return true
		}
	}
	return false
}
func (action *APLActionMultishield) Execute(sim *Simulation) {
	action.spell.CastOrQueue(sim, action.nextTarget)
}
func (action *APLActionMultishield) String() string {
	return fmt.Sprintf("Multishield(%s)", action.spell.ActionID)
}

type APLActionCastAllStatBuffCooldowns struct {
	defaultAPLActionImpl
	character *Character

	statTypesToMatch []stats.Stat

	allSubactions   []*APLActionCastSpell
	readySubactions []*APLActionCastSpell
}

func (rot *APLRotation) newActionCastAllStatBuffCooldowns(config *proto.APLActionCastAllStatBuffCooldowns) APLActionImpl {
	unit := rot.unit
	actionImpl := &APLActionCastAllStatBuffCooldowns{
		character:        unit.Env.Raid.GetPlayerFromUnit(unit).GetCharacter(),
		statTypesToMatch: stats.IntTupleToStatsList(config.StatType1, config.StatType2, config.StatType3),
	}

	unit.Env.RegisterPostFinalizeEffect(func() {
		// This needs to happen after the rotation is finalized so that
		// all manually casted MCDs are removed from the cooldown list
		// before it is filtered for the desired buff types.
		actionImpl.processMajorCooldowns()
	})

	return actionImpl
}
func (action *APLActionCastAllStatBuffCooldowns) processMajorCooldowns() {
	matchingSpells := action.character.GetMatchingStatBuffSpells(action.statTypesToMatch)

	action.allSubactions = MapSlice(matchingSpells, func(buffSpell *Spell) *APLActionCastSpell {
		return &APLActionCastSpell{
			spell:  buffSpell,
			target: action.character.Rotation.GetTargetUnit(nil),
		}
	})

	action.character.Env.RegisterPostFinalizeEffect(func() {
		// We again need a delayed evaluation here so that other instances of
		// this action within the rotation can assemble their spell lists
		// before the filtered spells are irreversibly removed from the MCD
		// manager.
		for _, buffSpell := range matchingSpells {
			action.character.removeInitialMajorCooldown(buffSpell.ActionID)
		}
	})
}
func (action *APLActionCastAllStatBuffCooldowns) getEquippedSubActions() []*APLActionCastSpell {
	return FilterSlice(action.allSubactions, func(subAction *APLActionCastSpell) bool {
		return !subAction.spell.Flags.Matches(SpellFlagSwapped)
	})
}
func (action *APLActionCastAllStatBuffCooldowns) IsReady(sim *Simulation) bool {
	allEquippedSubactions := action.getEquippedSubActions()
	if len(allEquippedSubactions) == 0 {
		return false
	}

	action.readySubactions = FilterSlice(allEquippedSubactions, func(subAction *APLActionCastSpell) bool {
		return subAction.IsReady(sim)
	})

	return Ternary(action.character.Rotation.inSequence, len(action.readySubactions) == len(allEquippedSubactions), len(action.readySubactions) > 0)
}
func (action *APLActionCastAllStatBuffCooldowns) Execute(sim *Simulation) {
	actionSetToUse := action.readySubactions

	if sim.CurrentTime < 0 {
		actionSetToUse = action.getEquippedSubActions()
	}

	for _, subaction := range actionSetToUse {
		subaction.Execute(sim)
	}
}
func (action *APLActionCastAllStatBuffCooldowns) String() string {
	return fmt.Sprintf("CastAllBuffCooldownsFor(%s)", StringFromStatTypes(action.statTypesToMatch))
}
func (action *APLActionCastAllStatBuffCooldowns) PostFinalize(rot *APLRotation) {
	if len(action.allSubactions) == 0 {
		rot.ValidationMessage(proto.LogLevel_Warning, "%s will not cast any spells! There are either no major cooldowns buffing the specified stat type(s), or all of them are manually cast in the APL.", action)
	} else {
		actionIDs := MapSlice(action.allSubactions, func(subaction *APLActionCastSpell) ActionID {
			return subaction.spell.ActionID
		})

		rot.ValidationMessage(proto.LogLevel_Information, "%s will cast the following spells: %s", action, StringFromActionIDs(actionIDs))
	}
}

type APLActionAutocastOtherCooldowns struct {
	defaultAPLActionImpl
	character *Character

	nextReadyMCD *MajorCooldown
}

func (rot *APLRotation) newActionAutocastOtherCooldowns(config *proto.APLActionAutocastOtherCooldowns) APLActionImpl {
	unit := rot.unit
	return &APLActionAutocastOtherCooldowns{
		character: unit.Env.Raid.GetPlayerFromUnit(unit).GetCharacter(),
	}
}
func (action *APLActionAutocastOtherCooldowns) Reset(*Simulation) {
	action.nextReadyMCD = nil
}
func (action *APLActionAutocastOtherCooldowns) IsReady(sim *Simulation) bool {
	action.nextReadyMCD = action.character.getFirstReadyMCD(sim)
	return action.nextReadyMCD != nil
}
func (action *APLActionAutocastOtherCooldowns) Execute(sim *Simulation) {
	action.nextReadyMCD.tryActivateHelper(sim, action.character)
	action.character.UpdateMajorCooldowns()
}
func (action *APLActionAutocastOtherCooldowns) String() string {
	return "Autocast Other Cooldowns"
}
func (action *APLActionAutocastOtherCooldowns) PostFinalize(rot *APLRotation) {
	if len(action.character.initialMajorCooldowns) == 0 {
		rot.ValidationMessage(proto.LogLevel_Warning, "%s will not cast any spells! There are either no major cooldowns configured for this character, or all of them are manually cast in the APL.", action)
	} else {
		actionIDs := MapSlice(action.character.initialMajorCooldowns, func(mcd MajorCooldown) ActionID {
			return mcd.Spell.ActionID
		})

		rot.ValidationMessage(proto.LogLevel_Information, "%s will cast the following spells: %s", action, StringFromActionIDs(actionIDs))
	}
}
