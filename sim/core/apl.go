package core

import (
	"cmp"
	"fmt"
	"slices"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"google.golang.org/protobuf/encoding/protojson"
)

type APLRotation struct {
	unit           *Unit
	prepullActions []*APLAction
	priorityList   []*APLAction
	groups         []*APLGroup
	valueVariables []*APLValueVariable
	resetActions   []*APLAction

	canMoveCloserKnown bool // canMoveCloser's answer is set once, as it depends only on the rotation.
	canMoveCloserValue bool

	hasMoveKnown bool // hasMove's answer is set once, as it depends only on the rotation.
	hasMoveValue bool

	majorCooldownLinesKnown bool  // majorCooldownLines is set once, as it depends only on the rotation.
	majorCooldownLines      []int // The priority list's lines that can be a major cooldown going ahead of the spell queued after a hardcast.

	// Shared variable caches: all APLValueVariableRef instances for the same
	// variable name share the same cache (but each has its own expression tree).
	variableCaches map[string]*variableCache
	evalGeneration uint32

	// Values orphaned by compile-time constant folding (e.g. And/Or short-circuit).
	// These still need Finalize() called on them.
	orphanedValues []APLValue

	// Actions pruned by compile-time constant folding (const false condition).
	// Their spells still need to be removed from MCD auto-casting.
	prunedActions []APLActionImpl

	// Action currently controlling this rotation (only used for certain actions, such as StrictSequence).
	controllingActions []APLActionImpl

	// The conditions of the Group References whose group is executing. A Strict Multidot started there re-checks them.
	groupConditions []APLValue

	// Value that should evaluate to 'true' if the current channel is to be interrupted.
	// Will be nil when there is no active channel.
	interruptChannelIf APLValue

	// If true, can recast channel when interrupted.
	allowChannelRecastOnInterrupt bool

	// Used inside of actions/value to determine whether they will occur during the prepull or regular rotation.
	parsingPrepull bool

	// Used to avoid recursive APL loops.
	inLoop bool

	// Used to override MCD restrictions within sequences.
	inSequence bool

	// The path of the entry whose action is running, kept only while the sim logs. It is empty outside one.
	runningEntryPath string

	// The priority list line a look is at, or -1 while a controlling action decides the look.
	lookLine int

	// Validation warnings that occur during proto parsing.
	// We return these back to the user for display in the UI.
	curValidations          []*proto.APLValidation
	prepullValidations      [][]*proto.APLValidation
	priorityListValidations [][]*proto.APLValidation
	groupListValidations    [][][]*proto.APLValidation
	uuidValidations         map[*proto.UUID][]*proto.APLValidation

	// The warnings of the prepull action that ran last, or nil before the first one runs.
	lastPrepullWarnings *[]*proto.APLValidation

	// Maps indices in filtered sim lists to indices in configs.
	prepullIdxMap      []int
	prepullDoAt        []time.Duration // When each of prepullActions runs.
	priorityListIdxMap []int
	groupListIdxMap    [][]int
}

// Called with every action a sim that RunSimWithAPLHook runs executes: a row, a group reference's row and then the
// row it ran from the group, and the actions inside a row.
type APLActionHook func(sim *Simulation, action *APLAction)

type APLGroup struct {
	name         string
	actions      []*APLAction
	variables    map[string]*proto.APLValue
	referencedBy *APLActionGroupReference
	holder       *APLGroup // The group that reference sits in, nil for one in the prepull or priority list.
	configIdx    int       // The group's index in the config's groups, shared by its copies.
}

// Whether the group, or one it sits in, has the name. False for no group.
func (group *APLGroup) sitsIn(name string) bool {
	for ; group != nil; group = group.holder {
		if group.name == name {
			return true
		}
	}
	return false
}

type APLValueVariable struct {
	name  string
	value *proto.APLValue
}

func (rot *APLRotation) ValidationMessage(log_level proto.LogLevel, message string, vals ...any) {
	formatted_message := fmt.Sprintf(message, vals...)
	rot.curValidations = append(rot.curValidations, &proto.APLValidation{
		LogLevel:   log_level,
		Validation: formatted_message,
	})
}

func (rot *APLRotation) ValidationMessageByUUID(uuid *proto.UUID, log_level proto.LogLevel, message string, vals ...any) {
	if uuid != nil {
		formatted_message := fmt.Sprintf(message, vals...)
		rot.uuidValidations[uuid] = append(rot.uuidValidations[uuid], &proto.APLValidation{
			LogLevel:   log_level,
			Validation: formatted_message,
		})
	}
}

// A cast that fails before the pull warns on the prepull action that ran last. A queued spell or the end of a
// hardcast that fails warns there too, no matter which action queued or started it.
func (rot *APLRotation) warnOnLastPrepullAction(message string, vals ...any) {
	if rot.lastPrepullWarnings != nil {
		*rot.lastPrepullWarnings = append(*rot.lastPrepullWarnings, &proto.APLValidation{
			LogLevel:   proto.LogLevel_Warning,
			Validation: fmt.Sprintf(message, vals...),
		})
	}
}

// Invokes the fn function, and attributes all warnings generated during its invocation
// to the provided warningsList.
func (rot *APLRotation) doAndRecordWarnings(warningsList *[]*proto.APLValidation, isPrepull bool, fn func()) {
	rot.parsingPrepull = isPrepull
	fn()
	if warningsList != nil {
		*warningsList = append(*warningsList, rot.curValidations...)
	}
	rot.curValidations = nil
	rot.parsingPrepull = false
}

func (unit *Unit) newCustomRotation() *APLRotation {
	return unit.newAPLRotation(&proto.APLRotation{
		Type: proto.APLRotation_TypeAPL,
		PriorityList: []*proto.APLListItem{
			{
				Action: &proto.APLAction{
					Action: &proto.APLAction_CustomRotation{},
				},
			},
		},
	})
}

// Read before the encounter starts, with a nil sim. A value that reads the encounter (the current time, a
// unit's health) panics then, and the time is unknown; the panic comes back as err.
func prepullTime(value APLValue) (doAt time.Duration, err any) {
	defer func() { err = recover() }()
	return value.GetDuration(nil), nil
}

func (unit *Unit) newAPLRotation(config *proto.APLRotation) *APLRotation {
	if config == nil {
		return nil
	}

	rotation := &APLRotation{
		unit:                    unit,
		variableCaches:          make(map[string]*variableCache),
		evalGeneration:          1, // Start at 1 so zero-value generation fields never match
		prepullValidations:      make([][]*proto.APLValidation, len(config.PrepullActions)),
		priorityListValidations: make([][]*proto.APLValidation, len(config.PriorityList)),
		uuidValidations:         make(map[*proto.UUID][]*proto.APLValidation),
	}

	// Parse value variables FIRST, before any actions that might reference them
	for _, condVar := range config.ValueVariables {
		rotation.valueVariables = append(rotation.valueVariables, &APLValueVariable{
			name:  condVar.Name,
			value: condVar.Value,
		})
	}

	// Parse prepull actions
	for i, prepullItem := range config.PrepullActions {
		prepullIdx := i // Save to local variable for correct lambda capture behavior
		rotation.doAndRecordWarnings(&rotation.prepullValidations[prepullIdx], true, func() {
			if !prepullItem.Hide {
				doAtVal := rotation.coerceTo(rotation.newAPLValue(prepullItem.DoAtValue), proto.APLValueType_ValueTypeDuration)
				if doAtVal == nil {
					rotation.ValidationMessage(proto.LogLevel_Warning, "'Do At' needs a time, ignoring this Prepull Action")
				} else {
					doAt, err := prepullTime(doAtVal)
					if err != nil {
						rotation.ValidationMessage(proto.LogLevel_Warning, "'Do At' cannot be read before the pull (%v), ignoring this Prepull Action", err)
					} else if doAt > 0 {
						rotation.ValidationMessage(proto.LogLevel_Warning, "Invalid time for 'Do At', ignoring this Prepull Action")
					} else {
						action := rotation.newAPLAction(prepullItem.Action)
						if action != nil {
							rotation.prepullActions = append(rotation.prepullActions, action)
							rotation.prepullIdxMap = append(rotation.prepullIdxMap, prepullIdx)
							rotation.prepullDoAt = append(rotation.prepullDoAt, doAt)
							unit.RegisterPrepullAction(doAt, func(sim *Simulation) {
								// A pre-pull action at a cast's last instant runs before the cast's own
								// completion; the cast completes first.
								unit.completeDueHardcast(sim)

								rotation.evalGeneration++ // The condition's variables read the state at this action, not at an earlier one.
								if action.condition == nil || action.condition.GetBool(sim) {
									rotation.lastPrepullWarnings = &rotation.prepullValidations[prepullIdx]
									action.Execute(sim)
								}
							})
						}
					}
				}
			}
		})
	}

	// Parse priority list
	for i, aplItem := range config.PriorityList {
		rotation.doAndRecordWarnings(&rotation.priorityListValidations[i], false, func() {
			if !aplItem.Hide {
				action := rotation.newAPLAction(aplItem.Action)
				if action != nil {
					rotation.priorityList = append(rotation.priorityList, action)
					rotation.priorityListIdxMap = append(rotation.priorityListIdxMap, i)
				}
			}
		})
	}

	// Parse groups
	parseGroup := func(groupConfig *proto.APLGroup) *APLGroup {
		group := &APLGroup{
			name:      groupConfig.Name,
			variables: make(map[string]*proto.APLValue),
			configIdx: slices.Index(config.Groups, groupConfig),
		}

		for _, varConfig := range groupConfig.Variables {
			group.variables[varConfig.Name] = varConfig.Value
		}

		validations := make([][]*proto.APLValidation, len(groupConfig.Actions))
		var idxMap []int

		// Parse actions in the group
		for i, aplItem := range groupConfig.Actions {
			rotation.doAndRecordWarnings(&validations[i], false, func() {
				if !aplItem.Hide {
					// Don't pass group.variables here - placeholders should remain as placeholders
					// until the group is actually referenced with specific variable values
					action := rotation.newAPLActionWithGroupVars(aplItem.Action, nil)
					if action != nil {
						group.actions = append(group.actions, action)
						idxMap = append(idxMap, i)
					}
				}
			})
		}

		rotation.groups = append(rotation.groups, group)
		rotation.groupListValidations = append(rotation.groupListValidations, validations)
		rotation.groupListIdxMap = append(rotation.groupListIdxMap, idxMap)
		return group
	}
	for _, groupConfig := range config.Groups {
		parseGroup(groupConfig)
	}

	// Each reference runs a group of its own: the one parsed above, or a copy when another reference has that one. The
	// prepull and priority lists' references come first, then those in the groups they run, those inside sequences
	// included. One to a group it sits in gets none, as a copy would hold the same reference again, and is not found.
	type groupUse struct {
		reference *APLActionGroupReference
		holder    *APLGroup // The group the reference sits in, nil for the lists.
	}
	var uses []groupUse
	addUses := func(entries []*APLAction, holder *APLGroup) {
		for _, entry := range entries {
			for _, action := range entry.GetAllActions() {
				if reference, ok := action.impl.(*APLActionGroupReference); ok {
					uses = append(uses, groupUse{reference, holder})
				}
			}
		}
	}
	walked := map[*APLGroup]bool{} // The groups no reference had when their own references were given groups.
	assignGroups := func() {
		for ; len(uses) > 0; uses = uses[1:] {
			reference, holder := uses[0].reference, uses[0].holder
			i := slices.IndexFunc(config.Groups, func(group *proto.APLGroup) bool { return group.Name == reference.groupName })
			if i < 0 || holder.sitsIn(reference.groupName) {
				continue
			}
			group := rotation.groups[i]
			if group.referencedBy != nil {
				group = parseGroup(config.Groups[i])
			}
			group.referencedBy, group.holder, reference.group = reference, holder, group
			if !walked[group] {
				addUses(group.actions, group)
			}
		}
	}
	addUses(rotation.prepullActions, nil)
	addUses(rotation.priorityList, nil)
	assignGroups()
	for _, group := range rotation.groups[:len(config.Groups)] {
		if group.referencedBy == nil {
			walked[group] = true
			addUses(group.actions, group)
			assignGroups()
		}
	}

	// Finalize
	for i, action := range rotation.prepullActions {
		rotation.doAndRecordWarnings(&rotation.prepullValidations[rotation.prepullIdxMap[i]], true, func() {
			action.Finalize(rotation)
		})
	}

	for groupIdx, group := range rotation.groups {
		for actionIdx, action := range group.actions {
			rotation.doAndRecordWarnings(&rotation.groupListValidations[groupIdx][rotation.groupListIdxMap[groupIdx][actionIdx]], false, func() {
				action.Finalize(rotation)
			})
		}
	}

	for i, action := range rotation.priorityList {
		rotation.doAndRecordWarnings(&rotation.priorityListValidations[rotation.priorityListIdxMap[i]], false, func() {
			action.Finalize(rotation)
		})
	}

	// Finalize orphaned values from compile-time constant folding.
	for _, value := range rotation.orphanedValues {
		value.Finalize(rotation)
	}

	agent := unit.Env.GetAgentFromUnit(unit)
	if agent != nil {
		character := agent.GetCharacter()

		// Remove MCDs that are referenced by APL actions (including pruned ones),
		// so that the Autocast Other Cooldowns action does not include them.
		for _, action := range rotation.allAPLActions() {
			removeFromMajorCooldowns(action.impl, character)
		}
		for _, impl := range rotation.prunedActions {
			removeFromMajorCooldowns(impl, character)
		}

		rotation.warnOnPrepullSwapWithoutMain()
	}

	rotation.assignEntryPaths(config)

	return rotation
}

// The warnings of each prepull action as they stand: the fake prepull adds to them after getStats.
func (rot *APLRotation) prepullStats() []*proto.APLActionStats {
	return MapSlice(rot.prepullValidations, func(validations []*proto.APLValidation) *proto.APLActionStats {
		return &proto.APLActionStats{Validations: validations}
	})
}

func (rot *APLRotation) getStats() *proto.APLStats {
	// Perform one final round of validation after post-finalize effects.
	for i, action := range rot.prepullActions {
		rot.doAndRecordWarnings(&rot.prepullValidations[rot.prepullIdxMap[i]], true, func() {
			rot.postFinalize(action)
		})
	}

	// Parse groups
	for groupIdx, group := range rot.groups {
		// Parse actions in the group
		for actionIdx, action := range group.actions {
			rot.doAndRecordWarnings(&rot.groupListValidations[groupIdx][rot.groupListIdxMap[groupIdx][actionIdx]], false, func() {
				rot.postFinalize(action)
			})
		}
	}

	for i, action := range rot.priorityList {
		rot.doAndRecordWarnings(&rot.priorityListValidations[rot.priorityListIdxMap[i]], false, func() {
			rot.postFinalize(action)
		})
	}

	uuidValidationsArr := make([]*proto.UUIDValidations, len(rot.uuidValidations))
	i := 0
	for uuid, validations := range rot.uuidValidations {
		uuidValidationsArr[i] = &proto.UUIDValidations{
			Uuid:        uuid,
			Validations: validations,
		}
		i++
	}

	return &proto.APLStats{
		PrepullActions: rot.prepullStats(),
		PriorityList: MapSlice(rot.priorityListValidations, func(validations []*proto.APLValidation) *proto.APLActionStats {
			return &proto.APLActionStats{Validations: validations}
		}),
		Groups: MapSlice(rot.groupListValidations, func(validations [][]*proto.APLValidation) *proto.APLGroupStats {
			return &proto.APLGroupStats{Actions: MapSlice(validations, func(validations []*proto.APLValidation) *proto.APLActionStats {
				return &proto.APLActionStats{Validations: validations}
			})}
		}),
		UuidValidations: uuidValidationsArr,
	}
}

func getAllActionsSafe(action *APLAction) []*APLAction {
	// Check if action is nil before calling GetAllActions
	if action == nil {
		return []*APLAction{}
	}
	return action.GetAllActions()
}

func (rot *APLRotation) allAPLActions() []*APLAction {
	if rot == nil || rot.priorityList == nil {
		return []*APLAction{}
	}

	actions := Flatten(MapSlice(rot.priorityList, getAllActionsSafe))

	//Grab rot.groups actions as well
	if rot.groups != nil {
		for _, group := range rot.groups {
			groupActions := Flatten(MapSlice(group.actions, getAllActionsSafe))
			actions = append(actions, groupActions...)
		}
	}

	return actions
}

// A set swapped in before the pull stays on into the fight until an Item Swap: Main runs. When the prepull leaves a
// swapped set on at the pull and no Item Swap: Main sits in the rotation, the prepull swaps that left it on warn.
// When a prepull action's swap cannot be told before the fight, as one under a condition, it does not warn.
func (rot *APLRotation) warnOnPrepullSwapWithoutMain() {
	isSwapToMain := func(swap *APLActionItemSwap) bool { return swap.swapSet == proto.APLActionItemSwap_Main }

	// Prepull actions run in time order, and in list order at the same time. Follow the set they leave on.
	order := make([]int, len(rot.prepullActions))
	for i := range order {
		order[i] = i
	}
	slices.SortStableFunc(order, func(i, j int) int { return cmp.Compare(rot.prepullDoAt[i], rot.prepullDoAt[j]) })
	set := proto.APLActionItemSwap_Main // Unknown once an action whose swap cannot be told has run.
	var swapsAway []int                 // Since the main set was last put on.
	swapTo := func(swap *APLActionItemSwap, row int) {
		set = swap.swapSet
		if isSwapToMain(swap) {
			swapsAway = swapsAway[:0]
		} else {
			swapsAway = append(swapsAway, row)
		}
	}
	cannotTell := func() {
		set = proto.APLActionItemSwap_Unknown
		swapsAway = swapsAway[:0]
	}
	type control struct {
		sequence *APLActionStrictSequence
		row      int
	}
	var controls []control
	for _, i := range order {
		action := rot.prepullActions[i]
		effect := prepullSwapOf(action, set)
		if action.condition != nil {
			runs, isConst := constBool(action.condition)
			if !isConst && effect != (prepullSwap{}) && len(itemSwapsIn(action)) > 0 {
				cannotTell()
			}
			if !isConst || !runs {
				continue
			}
		}
		switch {
		case effect.unknown:
			cannotTell()
		case effect.control != nil:
			controls = append(controls, control{effect.control, i})
		case effect.swap != nil:
			swapTo(effect.swap, i)
		}
	}
	// The Strict Sequences that took control run their Item Swap steps at the pull, in step order, the last to take
	// control first. A step that is not ready, as one whose set is already on, ends its sequence there. Whether the
	// swaps after another kind of step run cannot be told.
	for k := len(controls) - 1; k >= 0 && set != proto.APLActionItemSwap_Unknown; k-- {
		steps := controls[k].sequence.subactions
		for j, step := range steps {
			swap, isSwap := step.impl.(*APLActionItemSwap)
			if !isSwap {
				if slices.ContainsFunc(steps[j:], func(step *APLAction) bool { return len(itemSwapsIn(step)) > 0 }) {
					cannotTell()
				}
				break
			}
			readiness := prepullReadiness(step, set)
			if readiness == prepullMaybeReady {
				cannotTell()
			}
			if readiness != prepullReady {
				break
			}
			swapTo(swap, controls[k].row)
		}
	}
	// Walked from the priority list, so a group only counts where a shown line references it.
	if set == proto.APLActionItemSwap_Unknown || len(swapsAway) == 0 || slices.ContainsFunc(rot.priorityList, func(action *APLAction) bool {
		return slices.ContainsFunc(itemSwapsIn(action), isSwapToMain)
	}) {
		return
	}

	for _, i := range slices.Compact(swapsAway) {
		rot.doAndRecordWarnings(&rot.prepullValidations[rot.prepullIdxMap[i]], true, func() {
			rot.ValidationMessage(proto.LogLevel_Warning, "Nothing swaps back to the main set, so the swapped set stays on for the whole fight. Add an Item Swap: Main to the rotation.")
		})
	}
}

// The Item Swaps an action holds, itself or inside it.
func itemSwapsIn(action *APLAction) []*APLActionItemSwap {
	var swaps []*APLActionItemSwap
	for _, inner := range getAllActionsSafe(action) {
		if swap, ok := inner.impl.(*APLActionItemSwap); ok {
			swaps = append(swaps, swap)
		}
	}
	return swaps
}

// What a prepull action does to the item swap set: runs an Item Swap, hands control to a Strict Sequence, or
// cannot be told before the fight.
type prepullSwap struct {
	swap    *APLActionItemSwap
	control *APLActionStrictSequence // Its steps run in the fight.
	unknown bool
}

// What a prepull action does with set on, which is Unknown when it cannot be told, once its condition lets it run. A
// Sequence runs its first step, a Schedule its action, a Strict Sequence takes control, and a group runs its first
// ready line. When a line whose readiness cannot be told comes ahead of that one, the group cannot be told, unless
// neither line could swap.
func prepullSwapOf(action *APLAction, set proto.APLActionItemSwap_SwapSet) prepullSwap {
	switch impl := action.impl.(type) {
	case *APLActionItemSwap:
		return prepullSwap{swap: impl}
	case *APLActionSequence:
		return prepullSwapOf(impl.subactions[0], set)
	case *APLActionSchedule:
		return prepullSwapOf(impl.innerAction, set)
	case *APLActionStrictSequence:
		return prepullSwap{control: impl}
	case *APLActionGroupReference:
		if impl.group == nil {
			break
		}
		maybeAhead, maybeSwaps := false, false
		for _, line := range impl.group.actions {
			switch prepullReadiness(line, set) {
			case prepullReady:
				swap := prepullSwapOf(line, set)
				if maybeAhead && (maybeSwaps || swap != prepullSwap{}) {
					return prepullSwap{unknown: true}
				}
				return swap
			case prepullMaybeReady:
				maybeAhead = true
				maybeSwaps = maybeSwaps || len(itemSwapsIn(line)) > 0
			}
		}
		return prepullSwap{unknown: maybeSwaps}
	}
	return prepullSwap{}
}

type prepullReadyState int

const (
	prepullNotReady prepullReadyState = iota
	prepullReady
	prepullMaybeReady // Its readiness cannot be told before the fight.
)

// Whether a group line is ready before the pull with set on. A constant condition is read, and any other cannot be
// told. An Item Swap is ready unless its set is already on, a Sequence is ready by its first step, and a group by its
// lines. A Strict Sequence is ready by its first step too, unless it holds a spell: it then also waits while the GCD
// is more than the queue window away, which an earlier prepull cast may hold it to, so it cannot be told. The
// readiness of any other action cannot be told.
func prepullReadiness(line *APLAction, set proto.APLActionItemSwap_SwapSet) prepullReadyState {
	if line.condition != nil {
		val, isConst := constBool(line.condition)
		if !isConst {
			return prepullMaybeReady
		}
		if !val {
			return prepullNotReady
		}
	}
	switch impl := line.impl.(type) {
	case *APLActionItemSwap:
		if set == proto.APLActionItemSwap_Unknown {
			return prepullMaybeReady
		}
		return Ternary(impl.swapSet != set, prepullReady, prepullNotReady)
	case *APLActionSequence:
		return prepullReadiness(impl.subactions[0], set)
	case *APLActionStrictSequence:
		if len(impl.subactionSpells) > 0 {
			return prepullMaybeReady
		}
		return prepullReadiness(impl.subactions[0], set)
	case *APLActionGroupReference:
		readiness := prepullNotReady
		if impl.group != nil {
			for _, inner := range impl.group.actions {
				switch prepullReadiness(inner, set) {
				case prepullReady:
					return prepullReady
				case prepullMaybeReady:
					readiness = prepullMaybeReady
				}
			}
		}
		return readiness
	}
	return prepullMaybeReady
}

// Whether the priority list can reach a Move, through group references and sequences, past no line whose
// condition is constant false: a Turret preset turns its weave group off through a variable.
func (rot *APLRotation) hasMove() bool {
	if !rot.hasMoveKnown {
		rot.hasMoveKnown = true
		var reachesMove func(actions []*APLAction) bool
		reachesMove = func(actions []*APLAction) bool {
			return slices.ContainsFunc(actions, func(action *APLAction) bool {
				if action == nil || action.impl == nil {
					return false
				}
				if val, isConst := constBool(action.condition); isConst && !val {
					return false
				}
				switch impl := action.impl.(type) {
				case *APLActionMove:
					return true
				case *APLActionGroupReference:
					return impl.group != nil && reachesMove(impl.group.actions)
				case *APLActionSequence:
					return reachesMove(impl.subactions)
				case *APLActionStrictSequence:
					return reachesMove(impl.subactions)
				}
				return reachesMove(action.impl.GetInnerActions())
			})
		}
		rot.hasMoveValue = reachesMove(rot.priorityList)
	}
	return rot.hasMoveValue
}

// Returns all action objects from the prepull as an unstructured list. Used for easily finding specific actions.
func (rot *APLRotation) allPrepullActions() []*APLAction {
	return Flatten(MapSlice(rot.prepullActions, func(action *APLAction) []*APLAction { return action.GetAllActions() }))
}

func (rot *APLRotation) reset(sim *Simulation) {
	rot.controllingActions = rot.controllingActions[:0]
	rot.inLoop = false
	rot.runningEntryPath = ""
	rot.interruptChannelIf = nil
	rot.allowChannelRecastOnInterrupt = false
	rot.lastPrepullWarnings = nil
	rot.evalGeneration++ // Invalidate any variable caches from previous iteration or initialization
	if rot.resetActions == nil {
		// Prepull actions can hold state too (e.g. a Sequence), so reset them as well.
		rot.resetActions = append(rot.allAPLActions(), rot.allPrepullActions()...)
	}
	for _, action := range rot.resetActions {
		action.impl.Reset(sim)
	}
}

// We intentionally try to mimic the behavior of simc APL to avoid confusion
// and leverage the community's existing familiarity.
// https://github.com/simulationcraft/simc/wiki/ActionLists
func (apl *APLRotation) DoNextAction(sim *Simulation) {
	if sim.CurrentTime < 0 {
		return
	}

	if apl.inLoop {
		return
	}
	apl.unit.drawReactionTime(sim)

	// An event at a cast's last instant, such as a rage tick, wakes the rotation before the cast's own
	// completion runs; the cast completes first.
	apl.unit.completeDueHardcast(sim)

	if apl.unit.IsChanneling() {
		// The ticks and the channel's end look again only with the GCD ready, so a pass that leaves no look
		// pending leaves one at the GCD's end.
		defer func() {
			if apl.unit.RotationTimer.IsReady(sim) && !apl.unit.GCD.IsReady(sim) {
				apl.unit.SetRotationTimer(sim, apl.unit.GCD.ReadyAt())
			}
		}()
		dot := apl.unit.ChanneledDot
		// All ticks consumed but aura not yet expired (lazy expiry). Deactivate now so
		// the caster doesn't idle between GCD-ready and the lazy aura expiry time. A channel
		// pushback cut short runs on past its last tick to its new end (EV-0002).
		if dot.remainingTicks == 0 {
			if dot.ExpiresAt() <= sim.CurrentTime {
				dot.Deactivate(sim)
			}
			return
		}
		// Increment evalGeneration so variable refs re-evaluate with current game state,
		// not the cached values from the previous getNextAction call.
		apl.evalGeneration++
		// Also evaluate interruptIf when the GCD fires, not only on each tick. A cut inside the queue window waits
		// for the look at the GCD's end, as a tick's does.
		if apl.shouldInterruptChannel(sim) && (apl.unit.GCD.IsReady(sim) || apl.unit.GCD.TimeToReady(sim) > MaxSpellQueueWindow) {
			clipDelay := dot.getChannelClipDelay()
			dot.tickAction.NextActionAt = NeverExpires
			dot.Deactivate(sim)
			if dot.Spell.Unit.GCD.IsReady(sim) {
				apl.unit.WaitUntil(sim, sim.CurrentTime+clipDelay)
			}
		}
		return
	}

	if !apl.unit.RotationTimer.IsReady(sim) {
		return
	}

	i := 0
	apl.inLoop = true

	apl.unit.UpdatePosition(sim, false)
	free := apl.unit.GCD.IsReady(sim) && apl.unit.Hardcast.Expires <= sim.CurrentTime
	// The pass that fires the pick made at a cast end looks at few spells, so it decides on the pick's mark.
	if !apl.unit.pickPending(sim) {
		apl.unit.costBlocked = false
	}
	for nextAction := apl.firstAction(sim); ; i, nextAction = i+1, apl.getNextAction(sim) {
		if i > 1000 {
			panic(fmt.Sprintf("[USER_ERROR] Infinite loop detected, current action:\n%s", nextAction))
		}

		// The spell queued after the hardcast that just ended goes off first in this pass, a major cooldown
		// alone ahead of it; what the rotation puts after the GCD it starts, such as an explosive, still goes now.
		if apl.unit.queuedSpellDue(sim) && (nextAction == nil || !apl.isMajorCooldown(sim, nextAction)) {
			apl.unit.castDueQueuedSpell(sim)
		} else if nextAction != nil {
			nextAction.Execute(sim)
		} else {
			break
		}
	}
	apl.inLoop = false

	// OOM from the first pass that skips a spell for its mana cost to the first that skips none, counting
	// only passes the unit starts free to act. A pass during the GCD or a cast sees the costs of few spells.
	if free {
		if apl.unit.costBlocked {
			apl.unit.StartOOMEvent(sim)
		} else {
			apl.unit.EndOOMEvent(sim)
		}
	}

	// A look while a hardcast holds the rotation, at its end with the next spell queued after it, or as that
	// spell goes off, waits on that spell, so it logs no idle pass and no pause.
	hardcastHoldsRotation := apl.unit.hardcastHoldsRotation(sim)
	waitsOnCast := hardcastHoldsRotation || apl.unit.spellQueuedAfterHardcast() || apl.unit.queuedSpellWentOff(sim)

	if sim.Log != nil && i == 0 && !waitsOnCast {
		apl.unit.Log(sim, "No available actions!")
	}

	// Schedule the next rotation evaluation based on either the GCD or reaction time
	if apl.unit.RotationTimer.IsReady(sim) || apl.looksThroughGCD(sim) {
		nextEvaluation := sim.CurrentTime + apl.unit.ReactionTime

		// A look during the GCD goes to its end, where the major cooldowns go ahead of the spell queued for 1 ns
		// later. A rotation that moves looks every reaction time until then, so a walk timed to a swing timer
		// starts when its condition turns true, as a player watching the timer starts it.
		if gcdEnd := apl.unit.NextGCDAt(); gcdEnd > sim.CurrentTime && (gcdEnd < nextEvaluation || !apl.unit.Moving && !apl.hasMove()) {
			nextEvaluation = gcdEnd
		}

		// Under a hardcast that holds the rotation, the next look is at its end, where the pick is made.
		if hardcastHoldsRotation {
			nextEvaluation = apl.unit.Hardcast.Expires
		}

		if waitsOnCast {
			apl.unit.SetRotationTimer(sim, nextEvaluation)
		} else {
			apl.unit.WaitUntil(sim, nextEvaluation)
		}
	}
}

// Whether the pass left the next look of a unit that moves or whose rotation has a Move line at the GCD's end, as an
// instant it casts or a GCD it extends (an item swap, Feral Charge) does. Such a unit keeps looking every reaction
// time through the GCD, as after a queued instant.
func (apl *APLRotation) looksThroughGCD(sim *Simulation) bool {
	unit := apl.unit
	return (unit.Moving || apl.hasMove()) && len(apl.controllingActions) == 0 && unit.Hardcast.Expires <= sim.CurrentTime &&
		!unit.IsChanneling() && unit.NextGCDAt() > sim.CurrentTime && unit.NextRotationActionAt() == unit.NextGCDAt()
}

func (apl *APLRotation) getNextAction(sim *Simulation) *APLAction {
	apl.evalGeneration++

	apl.lookLine = -1
	if len(apl.controllingActions) != 0 {
		return apl.controllingActions[len(apl.controllingActions)-1].GetNextAction(sim)
	}

	held := apl.unit.queuedSpellHoldsCasts(sim)
	for i, action := range apl.priorityList {
		apl.lookLine = i
		if !(held && action.heldByQueuedSpell(sim)) && action.IsReady(sim) {
			return action
		}
	}

	apl.lookLine = -1
	return nil
}

// The pass's first action. With the spell queued after a hardcast due and no major cooldown ready to go
// ahead of it, there is none, and the spell goes off without a look at the priority list.
func (apl *APLRotation) firstAction(sim *Simulation) *APLAction {
	if apl.unit.queuedSpellDue(sim) && len(apl.controllingActions) == 0 {
		apl.evalGeneration++ // The variable refs in the major cooldowns' conditions read the state after the cast landed.
		if !apl.majorCooldownMayGo(sim) {
			return nil
		}
	}
	return apl.getNextAction(sim)
}

// Whether an action of the priority list that can be a major cooldown is ready.
func (apl *APLRotation) majorCooldownMayGo(sim *Simulation) bool {
	if !apl.majorCooldownLinesKnown {
		apl.majorCooldownLinesKnown = true
		for i, action := range apl.priorityList {
			if canBeMajorCooldown(action) {
				apl.majorCooldownLines = append(apl.majorCooldownLines, i)
			}
		}
	}
	// A Strict Sequence asked whether it is ready marks the rotation as in a sequence. Nothing asked here
	// runs, so the mark and the look line are put back.
	inSequence, lookLine := apl.inSequence, apl.lookLine
	mayGo := slices.ContainsFunc(apl.majorCooldownLines, func(line int) bool {
		apl.lookLine = line
		return apl.priorityList[line].IsReady(sim)
	})
	apl.inSequence, apl.lookLine = inSequence, lookLine
	return mayGo
}

// Whether isMajorCooldown can accept the action: an autocast, a cast of the stat buff cooldowns, a cast of a
// major cooldown, a group or a Sequence holding one of these, or a Strict Sequence whose first step is one.
// The two must agree, or a major cooldown misses its turn ahead of the spell queued after a hardcast.
func canBeMajorCooldown(action *APLAction) bool {
	switch impl := action.impl.(type) {
	case *APLActionAutocastOtherCooldowns, *APLActionCastAllStatBuffCooldowns:
		return true
	case *APLActionCastSpell:
		return impl.spell.Flags.Matches(SpellFlagMCD)
	case *APLActionCastFriendlySpell:
		return impl.spell.Flags.Matches(SpellFlagMCD)
	case *APLActionChannelSpell:
		return impl.spell.Flags.Matches(SpellFlagMCD)
	case *APLActionGroupReference:
		return impl.group != nil && slices.ContainsFunc(impl.group.actions, canBeMajorCooldown)
	case *APLActionSequence:
		return slices.ContainsFunc(impl.subactions, canBeMajorCooldown)
	case *APLActionStrictSequence:
		return canBeMajorCooldown(impl.subactions[0])
	}
	return false
}

// A major cooldown, a group whose first ready action is one, or a sequence whose next step is one; a Strict
// Sequence asked here has not started, so its next step is its first. canBeMajorCooldown must accept every
// action this accepts.
func (apl *APLRotation) isMajorCooldown(sim *Simulation, action *APLAction) bool {
	switch impl := action.impl.(type) {
	case *APLActionAutocastOtherCooldowns, *APLActionCastAllStatBuffCooldowns:
		return true
	case *APLActionCastSpell:
		return impl.spell.Flags.Matches(SpellFlagMCD)
	case *APLActionCastFriendlySpell:
		return impl.spell.Flags.Matches(SpellFlagMCD)
	case *APLActionChannelSpell:
		return impl.spell.Flags.Matches(SpellFlagMCD)
	case *APLActionGroupReference:
		if impl.group == nil {
			return false
		}
		for _, groupAction := range impl.group.actions {
			if groupAction.IsReady(sim) {
				return apl.isMajorCooldown(sim, groupAction)
			}
		}
	case *APLActionSequence:
		return impl.curIdx < len(impl.subactions) && apl.isMajorCooldown(sim, impl.subactions[impl.curIdx])
	case *APLActionStrictSequence:
		return apl.isMajorCooldown(sim, impl.subactions[0])
	}
	return false
}

// HasBlockingControllingAction reports whether the rotation is currently parked
// in a controlling action that has set the rotation timer to a specific wake
// time and must not be cut short by reaction-time-based shrinks (Wait, WaitUntil).
// Cooperative controllers like StrictSequence return false.
func (apl *APLRotation) HasBlockingControllingAction() bool {
	if apl == nil || len(apl.controllingActions) == 0 {
		return false
	}
	switch apl.controllingActions[len(apl.controllingActions)-1].(type) {
	case *APLActionWait, *APLActionWaitUntil:
		return true
	}
	return false
}

func (apl *APLRotation) pushControllingAction(ca APLActionImpl) {
	apl.controllingActions = append(apl.controllingActions, ca)
}

func (apl *APLRotation) popControllingAction(ca APLActionImpl) {
	if len(apl.controllingActions) == 0 || apl.controllingActions[len(apl.controllingActions)-1] != ca {
		panic("Wrong APL controllingAction in pop()")
	}
	apl.controllingActions = apl.controllingActions[:len(apl.controllingActions)-1]
}

// Whether the first action the rotation would run casts the channel's spell. Read inside withChannelEnded.
func (apl *APLRotation) firstActionRecasts(sim *Simulation, channeled *Spell) bool {
	if step, controlled := apl.controlledStep(); controlled {
		return step != nil && step.IsReady(sim) && step.casts(channeled)
	}
	_, recasts := apl.firstActionIn(sim, apl.priorityList, channeled)
	return recasts
}

// The current step of the strict sequence that controls the rotation, read without moving the sequence
// on; nil under any other controlling action, which runs on its own. controlled says one controls it.
func (apl *APLRotation) controlledStep() (step *APLAction, controlled bool) {
	n := len(apl.controllingActions)
	if n == 0 {
		return nil, false
	}
	if sequence, ok := apl.controllingActions[n-1].(*APLActionStrictSequence); ok {
		return sequence.current(), true
	}
	return nil, true
}

// Walks actions as the rotation would, a referenced group's actions in the reference's place and a
// sequence's current step in the sequence's, to the first one that would run: found says there is one,
// recasts that it casts the channel's spell. A cast or channel is read with CanCast rather than
// CanCastOrQueue, so a spell queued for the GCD's end does not end the channel before then; it fires
// after the channel's next tick. Autocast Other Cooldowns fires its cooldowns beside the rotation and is
// passed over.
func (apl *APLRotation) firstActionIn(sim *Simulation, actions []*APLAction, channeled *Spell) (found, recasts bool) {
	for _, action := range actions {
		if action.condition != nil && !action.condition.GetBool(sim) {
			continue
		}

		var inner []*APLAction
		var canCast bool
		switch impl := action.impl.(type) {
		case *APLActionAutocastOtherCooldowns:
			continue
		case *APLActionGroupReference:
			if impl.group == nil {
				continue
			}
			inner = impl.group.actions
		case *APLActionSequence:
			if impl.curIdx == len(impl.subactions) {
				continue
			}
			inner = impl.subactions[impl.curIdx : impl.curIdx+1]
		case *APLActionStrictSequence:
			if !impl.IsReady(sim) {
				continue
			}
			inner = impl.subactions[impl.curIdx : impl.curIdx+1]
		case *APLActionCastSpell:
			canCast = impl.spell.CanCast(sim, impl.target.Get()) && !impl.spell.majorCooldownWaits(sim)
		case *APLActionCastFriendlySpell:
			canCast = impl.spell.CanCast(sim, impl.target.Get()) && !impl.spell.majorCooldownWaits(sim)
		case *APLActionChannelSpell:
			canCast = impl.spell.CanCast(sim, impl.target.Get())
		default:
			canCast = action.impl.IsReady(sim)
		}

		if inner != nil {
			if found, recasts := apl.firstActionIn(sim, inner, channeled); found {
				return true, recasts
			}
			continue
		}
		if action.casts(channeled) {
			return true, canCast
		}
		if canCast {
			return true, false
		}
	}

	return false, false
}

func (apl *APLRotation) shouldInterruptChannel(sim *Simulation) bool {
	channeledDot := apl.unit.ChanneledDot

	if channeledDot == nil || !channeledDot.ChannelCanBeInterrupted(sim) {
		return false
	}

	var recasts bool
	apl.withChannelEnded(func() {
		recasts = apl.firstActionRecasts(sim, channeledDot.Spell)
	})

	if recasts {
		return apl.allowChannelRecastOnInterrupt
	}

	return true
}

// Runs evaluate as if the channel had ended, with no ChanneledDot and the channel's aura read as down,
// which it restores after. A variable read while the channel was up reads again. A sequence asked
// whether it is ready marks the rotation as in a sequence; nothing asked here runs, so the mark is put
// back.
func (apl *APLRotation) withChannelEnded(evaluate func()) {
	dot, inSequence := apl.unit.ChanneledDot, apl.inSequence
	apl.unit.ChanneledDot = nil
	apl.unit.endedChannel = dot
	apl.evalGeneration++
	evaluate()
	apl.unit.endedChannel = nil
	apl.unit.ChanneledDot = dot
	apl.inSequence = inSequence
}

func APLRotationFromJsonString(jsonString string) *proto.APLRotation {
	apl := &proto.APLRotation{}
	data := []byte(jsonString)
	if err := protojson.Unmarshal(data, apl); err != nil {
		panic(err)
	}
	return apl
}

// Add newAPLActionWithGroupVars to propagate groupVars to action condition and impl
func (rot *APLRotation) newAPLActionWithGroupVars(config *proto.APLAction, groupVars map[string]*proto.APLValue) *APLAction {
	if config == nil {
		return nil
	}

	condition := rot.coerceTo(rot.newAPLValueWithContext(config.Condition, groupVars), proto.APLValueType_ValueTypeBool)
	if config.Condition != nil && config.Condition.Value != nil && condition == nil {
		rot.ValidationMessage(proto.LogLevel_Warning, "Condition could not be resolved and will be treated as always true. Add an 'Aura Known' check if this action should be skipped when the aura is absent.")
	}

	impl := rot.newAPLActionImpl(config)
	if impl == nil {
		return nil
	}
	return newAPLActionEntry(condition, impl)
}

// Re-resolve variable references in an APLValue with updated group variables
func (rot *APLRotation) reResolveVariableRefs(value APLValue, groupVars map[string]*proto.APLValue) APLValue {
	if value == nil {
		return nil
	}

	// Check if this is a variable reference that needs re-resolving
	if varRef, ok := value.(*APLValueVariableRef); ok {
		// Re-resolve the variable reference with the updated group variables
		if groupVars != nil {
			if val, ok := groupVars[varRef.name]; ok {
				resolved := rot.newAPLValue(val)
				if resolved != nil {
					// Group override: update resolved value and use a private cache
					// (not shared with global variable refs)
					varRef.resolved = resolved
					varRef.cache = &variableCache{}
					return varRef
				}
			}
		}

		// Fall back to global value variables
		for _, condVar := range rot.valueVariables {
			if condVar.name == varRef.name {
				resolved := rot.newAPLValue(condVar.value)
				if resolved != nil {
					varRef.resolved = resolved
					return varRef
				}
			}
		}
	}

	// For other value types, recursively re-resolve their inner values
	innerValues := value.GetInnerValues()
	if len(innerValues) > 0 {
		for i, innerValue := range innerValues {
			innerValues[i] = rot.reResolveVariableRefs(innerValue, groupVars)
		}
	}

	return value
}

// orphanValue collects a value and all its descendants into orphanedValues
// so they still get Finalize() called even though they've been removed from
// the active APL tree by compile-time constant folding.
func (rot *APLRotation) orphanValue(value APLValue) {
	if value == nil {
		return
	}
	rot.orphanedValues = append(rot.orphanedValues, value)
	for _, inner := range value.GetInnerValues() {
		rot.orphanValue(inner)
	}
}

// The rows of the rotation by their JSON paths in the APL. A group referenced twice is parsed twice, and both
// copies carry the path of the one in the APL.
func (rot *APLRotation) RowPaths() map[*APLAction]string {
	paths := map[*APLAction]string{}
	for i, action := range rot.prepullActions {
		paths[action] = PrepullRowPath(rot.prepullIdxMap[i])
	}
	for i, action := range rot.priorityList {
		paths[action] = PriorityRowPath(rot.priorityListIdxMap[i])
	}
	for g, group := range rot.groups {
		inAPL := slices.IndexFunc(rot.groups, func(other *APLGroup) bool { return other.name == group.name })
		for i, action := range group.actions {
			paths[action] = GroupRowPath(inAPL, rot.groupListIdxMap[g][i])
		}
	}
	return paths
}

// The JSON path of a row in the APL.
func PrepullRowPath(i int) string  { return fmt.Sprintf("prepullActions/%d", i) }
func PriorityRowPath(i int) string { return fmt.Sprintf("priorityList/%d", i) }
func GroupRowPath(group, i int) string {
	return fmt.Sprintf("groups/%d/actions/%d", group, i)
}

// A condition's value when it is a constant: a const, a variable holding one, or its negation.
func constBool(value APLValue) (val, isConst bool) {
	switch value := value.(type) {
	case *APLValueConst:
		return value.GetBool(nil), value.valType == proto.APLValueType_ValueTypeBool
	case *APLValueVariableRef:
		if value.resolved != nil {
			return constBool(value.resolved)
		}
	case *APLValueNot:
		val, isConst := constBool(value.val)
		return !val, isConst
	}
	return false, false
}
