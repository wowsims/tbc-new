package core

import (
	"fmt"
	"math"
	"strconv"
	"time"

	"golang.org/x/exp/constraints"

	"github.com/wowsims/tbc/sim/core/proto"
)

const NeverExpires = time.Duration(math.MaxInt64)

type OnInit func(aura *Aura, sim *Simulation)
type OnReset func(aura *Aura, sim *Simulation)
type OnDoneIteration func(aura *Aura, sim *Simulation)
type OnGain func(aura *Aura, sim *Simulation)
type OnExpire func(aura *Aura, sim *Simulation)
type OnStacksChange func(aura *Aura, sim *Simulation, oldStacks int32, newStacks int32)
type OnEncounterStart func(aura *Aura, sim *Simulation)

// Callback for after a spell hits the target and after damage is calculated. Use it for proc effects
// or anything that comes from the final result of the spell.
type OnSpellHit func(aura *Aura, sim *Simulation, spell *Spell, result *SpellResult)

// OnPeriodicDamage is called when dots tick, after damage is calculated. Use it for proc effects
// or anything that comes from the final result of a tick.
type OnPeriodicDamage func(aura *Aura, sim *Simulation, spell *Spell, result *SpellResult)

// Callback for an enemy target's death, while its auras are still on it.
type OnTargetDeath func(aura *Aura, sim *Simulation, target *Unit)

const Inactive = -1

// The lists a unit keeps of its active auras: those that can expire, then one per callback.
type auraList uint8

const (
	auraListExpiring auraList = iota
	auraListApplyEffects
	auraListCastComplete
	auraListSpellHitDealt
	auraListSpellHitTaken
	auraListPeriodicDamageDealt
	auraListPeriodicDamageTaken
	auraListHealDealt
	auraListHealTaken
	auraListPeriodicHealDealt
	auraListPeriodicHealTaken
	auraListEncounterStart
	auraListTargetDies
	auraListKill
	numAuraLists
)

// Aura lifecycle:
//
// myAura := unit.RegisterAura(myAuraConfig)
// myAura.Activate(sim)
// myAura.SetStacks(sim, 3)
// myAura.Refresh(sim)
// myAura.Deactivate(sim)
type Aura struct {
	// String label for this Aura. Guaranteed to be unique among the Auras for a single Unit.
	Label string

	// For easily grouping auras.
	Tag string

	ActionID        ActionID     // If set, metrics will be tracked for this aura.
	ActionIDForProc ActionID     // If set, indicates that this aura is a trigger aura for the specified proc.
	Source          ActionSource // Left unset, registration fills in the phase it runs in.

	MenuGroup string // A manual APL menu group, a rotation_tab.apl.submenus key.

	isRaidDebuff bool // Registered by the Debuffs panel on a target (Target.registerRaidDebuffs).

	Icd *Cooldown           // The internal cooldown if any
	Dpm *DynamicProcManager // Dynamic Proc manager for proc trigger auras if any

	Duration time.Duration // Duration of aura, upon being applied.

	startTime time.Duration // Time at which the aura was applied.
	expires   time.Duration // Time at which aura will be removed.
	fadeTime  time.Duration // Time at which the aura was actually removed.

	// The unit this aura is attached to.
	Unit *Unit

	active    bool
	listIndex [numAuraLists]int32 // The aura's position in each of the unit's lists, Inactive where it is not on it.

	// The number of stacks, or charges, of this aura. If this aura doesn't care
	// about charges, is just 0.
	stacks    int32
	MaxStacks int32

	ExclusiveEffects []*ExclusiveEffect

	// Lifecycle callbacks.
	OnInit          OnInit
	OnReset         OnReset
	OnDoneIteration OnDoneIteration
	OnGain          OnGain
	OnExpire        OnExpire
	OnStacksChange  OnStacksChange // Invoked when the number of stacks of this aura changes.

	OnApplyEffects        OnApplyEffects   // Invoked when a spell cast is completing, before apply effects are called
	OnCastComplete        OnCastComplete   // Invoked when a spell cast completes casting, after apply effects.
	OnSpellHitDealt       OnSpellHit       // Invoked when a spell hits and this unit is the caster.
	OnSpellHitTaken       OnSpellHit       // Invoked when a spell hits and this unit is the target.
	OnPeriodicDamageDealt OnPeriodicDamage // Invoked when a dot tick occurs and this unit is the caster.
	OnPeriodicDamageTaken OnPeriodicDamage // Invoked when a dot tick occurs and this unit is the target.
	OnHealDealt           OnSpellHit       // Invoked when a heal hits and this unit is the caster.
	OnHealTaken           OnSpellHit       // Invoked when a heal hits and this unit is the target.
	OnPeriodicHealDealt   OnPeriodicDamage // Invoked when a hot tick occurs and this unit is the caster.
	OnPeriodicHealTaken   OnPeriodicDamage // Invoked when a hot tick occurs and this unit is the target.
	OnEncounterStart      OnEncounterStart // Invoked at the start of each encounter, after the pre-pull.
	OnTargetDies          OnTargetDeath    // Invoked when an enemy target dies, whoever kills it.
	OnKill                OnTargetDeath    // Invoked when an enemy target dies as the kill of this unit's player (its own or its pet's).

	// If non-default, stat bonuses from the OnGain callback of this aura will be
	// included in Character Stats in the UI.
	BuildPhase CharacterBuildPhase

	// Metrics for this aura.
	metrics AuraMetrics

	initialized bool
}

func (aura *Aura) init(sim *Simulation) {
	if aura.initialized {
		return
	}
	aura.initialized = true

	if aura.OnInit != nil {
		aura.OnInit(aura, sim)
	}
}

func (aura *Aura) reset(sim *Simulation) {
	aura.init(sim)

	if aura.IsActive() {
		panic("Active aura during reset: " + aura.Label + " on " + aura.Unit.Label)
	}
	if aura.stacks != 0 {
		panic("Aura nonzero stacks during reset: " + aura.Label)
	}
	aura.metrics.reset()
	aura.fadeTime = -NeverExpires

	if aura.OnReset != nil && !aura.isHeldRaidDebuff() {
		aura.OnReset(aura, sim)
	}

	if aura.Dpm != nil {
		aura.Dpm.Reset()
	}
}

func (aura *Aura) doneIteration(sim *Simulation) {
	if aura.IsActive() {
		panic("Active aura during doneIter: " + aura.Label)
	}
	if aura.stacks != 0 {
		panic("Aura nonzero stacks during doneIter: " + aura.Label)
	}

	aura.startTime = 0
	aura.expires = 0

	if aura.OnDoneIteration != nil {
		aura.OnDoneIteration(aura, sim)
	}
}

func (aura *Aura) IsActive() bool {
	if aura == nil {
		return false
	}
	return aura.active
}

func (aura *Aura) Refresh(sim *Simulation) {
	if aura.Duration == NeverExpires {
		aura.expires = NeverExpires
	} else {
		aura.expires = sim.CurrentTime + aura.Duration
		if aura.expires < aura.Unit.minExpires {
			aura.Unit.minExpires = aura.expires
			sim.rescheduleTracker(aura.expires)
		}
	}
}

func (aura *Aura) GetStacks() int32 {
	if aura == nil {
		return 0
	}
	return aura.stacks
}

func (aura *Aura) SetStacks(sim *Simulation, newStacks int32) {
	if !aura.IsActive() && newStacks != 0 {
		panic("Trying to set non-zero stacks on inactive aura!")
	}
	if newStacks < 0 {
		panic("SetStacks newStacks cannot be negative but is " + strconv.Itoa(int(newStacks)))
	}
	if aura.MaxStacks == 0 {
		panic("MaxStacks required to set Aura stacks: " + aura.Label)
	}
	oldStacks := aura.stacks
	newStacks = min(newStacks, aura.MaxStacks)

	if oldStacks == newStacks {
		return
	}

	if sim.Log != nil && !aura.ActionID.IsEmptyAction() {
		aura.Unit.Log(sim, "%s stacks: %d --> %d", aura.ActionID, oldStacks, newStacks)
	}
	aura.stacks = newStacks
	if aura.OnStacksChange != nil {
		aura.OnStacksChange(aura, sim, oldStacks, newStacks)
	}
	if aura.stacks == 0 {
		aura.Deactivate(sim)
	}
}
func (aura *Aura) AddStack(sim *Simulation) {
	aura.SetStacks(sim, aura.stacks+1)
}
func (aura *Aura) AddStacks(sim *Simulation, stacks int32) {
	aura.SetStacks(sim, aura.stacks+stacks)
}
func (aura *Aura) RemoveStack(sim *Simulation) {
	aura.SetStacks(sim, max(0, aura.stacks-1))
}
func (aura *Aura) RemoveStacks(sim *Simulation, stacks int32) {
	aura.SetStacks(sim, max(0, aura.stacks-stacks))
}

func (aura *Aura) UpdateExpires(newExpires time.Duration) {
	aura.expires = newExpires
}

// The amount of time this aura has been active.
func (aura *Aura) TimeActive(sim *Simulation) time.Duration {
	if aura.IsActive() {
		return sim.CurrentTime - aura.startTime
	} else {
		return 0
	}
}

// The amount of elapsed time since this aura was last active.
func (aura *Aura) TimeInactive(sim *Simulation) time.Duration {
	if aura.IsActive() {
		return 0
	} else if (aura == nil) || (aura.fadeTime < 0) {
		return NeverExpires
	} else {
		return sim.CurrentTime - aura.fadeTime
	}
}

func (aura *Aura) RemainingDuration(sim *Simulation) time.Duration {
	if !aura.IsActive() {
		return 0
	}
	if aura.expires == NeverExpires {
		return NeverExpires
	} else {
		return aura.expires - sim.CurrentTime
	}
}

func (aura *Aura) StartedAt() time.Duration {
	return aura.startTime
}

func (aura *Aura) ExpiresAt() time.Duration {
	return aura.expires
}

// Both handlers in turn, or the added one alone where there is none yet.
func chainHandlers(current, added func(*Aura, *Simulation)) func(*Aura, *Simulation) {
	if current == nil {
		return added
	}
	return func(aura *Aura, sim *Simulation) {
		current(aura, sim)
		added(aura, sim)
	}
}

// Adds a handler to be called OnInit, in addition to any current handlers.
// We then return the Aura for chaining
func (aura *Aura) ApplyOnInit(newOnInit OnInit) *Aura {
	if aura != nil {
		aura.OnInit = chainHandlers(aura.OnInit, newOnInit)
	}
	return aura
}

// Adds a handler to be called OnGain, in addition to any current handlers.
func (aura *Aura) ApplyOnGain(newOnGain OnGain) *Aura {
	if aura != nil {
		aura.OnGain = chainHandlers(aura.OnGain, newOnGain)
	}
	return aura
}

func (aura *Aura) AttachDependentAura(sibling *Aura) *Aura {
	if aura == nil {
		return nil
	}

	return aura.ApplyOnGain(func(aura *Aura, sim *Simulation) {
		sibling.Activate(sim)
	}).ApplyOnExpire(func(aura *Aura, sim *Simulation) {
		sibling.Deactivate(sim)
	}).ApplyOnStacksChange(func(aura *Aura, sim *Simulation, oldStacks, newStacks int32) {
		if sibling.MaxStacks == 0 {
			return
		}

		sibling.SetStacks(sim, newStacks)
	})
}

// Adds a handler to be called OnExpire, in addition to any current handlers.
func (aura *Aura) ApplyOnExpire(newOnExpire OnExpire) *Aura {
	if aura != nil {
		aura.OnExpire = chainHandlers(aura.OnExpire, newOnExpire)
	}
	return aura
}

// Adds a handler to be called OnReset, in addition to any current handlers.
func (aura *Aura) ApplyOnReset(newOnReset OnReset) *Aura {
	if aura != nil {
		aura.OnReset = chainHandlers(aura.OnReset, newOnReset)
	}
	return aura
}

// Adds a handler to be called OnStacksChange, in addition to any current handlers.
// We then return the Aura for chaining
func (aura *Aura) ApplyOnStacksChange(newOnStacksChange OnStacksChange) *Aura {
	if aura == nil {
		return nil
	}

	oldOnStacksChange := aura.OnStacksChange
	if oldOnStacksChange == nil {
		aura.OnStacksChange = newOnStacksChange
	} else {
		aura.OnStacksChange = func(aura *Aura, sim *Simulation, oldStacks int32, newStacks int32) {
			oldOnStacksChange(aura, sim, oldStacks, newStacks)
			newOnStacksChange(aura, sim, oldStacks, newStacks)
		}
	}

	return aura
}

func (aura *Aura) ApplyOnEncounterStart(newOnEncounterStart OnEncounterStart) *Aura {
	if aura != nil {
		aura.OnEncounterStart = chainHandlers(aura.OnEncounterStart, newOnEncounterStart)
	}
	return aura
}

type AuraFactory func(*Simulation) *Aura

// Callback for doing something on reset.
type ResetEffect func(*Simulation)

// auraTracker is a centralized implementation of CD and Aura tracking.
//
//	This is used by all Units.
type auraTracker struct {
	// Effects to invoke on every sim reset.
	resetEffects []ResetEffect

	*ExclusiveEffectManager

	// All registered auras, both active and inactive.
	auras []*Aura

	aurasByTag map[string][]*Aura

	// The active auras on each list, in no particular order.
	activeLists [numAuraLists][]*Aura

	// caches the minimum expires time of all active auras; might be stale (too low) after Deactivate().
	minExpires time.Duration

	dispatchBuffers [][]*Aura // One copy of a callback list per event being handled, nested events included.
	dispatchDepth   int
}

func newAuraTracker() auraTracker {
	return auraTracker{
		resetEffects:           []ResetEffect{},
		ExclusiveEffectManager: &ExclusiveEffectManager{},
		aurasByTag:             make(map[string][]*Aura),
	}
}

func (at *auraTracker) GetAura(label string) *Aura {
	for _, aura := range at.auras {
		if aura.Label == label {
			return aura
		}
	}
	return nil
}
func (at *auraTracker) GetAuras() []*Aura {
	return at.auras
}
func (at *auraTracker) GetAuraByID(actionID ActionID) *Aura {
	for _, aura := range at.auras {
		if aura.ActionID.SameAction(actionID) {
			return aura
		}
	}
	return nil
}
func (at *auraTracker) GetIcdAuraByID(actionID ActionID) *Aura {
	for _, aura := range at.auras {
		if (aura.ActionID.SameAction(actionID) || aura.ActionIDForProc.SameAction(actionID)) && aura.Icd != nil {
			return aura
		}
	}
	return nil
}
func (at *auraTracker) HasAura(label string) bool {
	aura := at.GetAura(label)
	return aura != nil
}
func (at *auraTracker) HasActiveAura(label string) bool {
	aura := at.GetAura(label)
	return aura != nil && aura.IsActive()
}

func (at *auraTracker) registerAura(unit *Unit, aura Aura) *Aura {
	unit.refuseOnceFinalized("Tried to add new aura in a finalized environment!")
	if unit == nil {
		panic("Aura unit is required!")
	}
	if aura.Label == "" {
		panic("Aura label is required!")
	}
	if at.GetAura(aura.Label) != nil {
		panic(fmt.Sprintf("Aura %s already registered!", aura.Label))
	}
	if len(at.auras) > 200 {
		panic(fmt.Sprintf("Over 200 registered auras when registering %s! There is probably an aura being registered every iteration.", aura.Label))
	}

	newAura := &Aura{}
	*newAura = aura
	newAura.Unit = unit
	newAura.Icd = aura.Icd
	if newAura.Source == SourceUnset {
		newAura.Source = unit.currentSource()
	}
	newAura.metrics.ID = aura.ActionID
	for list := range newAura.listIndex {
		newAura.listIndex[list] = Inactive
	}

	at.auras = append(at.auras, newAura)
	if newAura.Tag != "" {
		at.aurasByTag[newAura.Tag] = append(at.aurasByTag[newAura.Tag], newAura)
	}

	return newAura
}
func (unit *Unit) RegisterAura(aura Aura) *Aura {
	return unit.auraTracker.registerAura(unit, aura)
}

func (unit *Unit) GetOrRegisterAura(aura Aura) *Aura {
	curAura := unit.GetAura(aura.Label)
	if curAura == nil {
		return unit.RegisterAura(aura)
	} else {
		curAura.Icd = aura.Icd
		curAura.OnCastComplete = aura.OnCastComplete
		curAura.OnSpellHitDealt = aura.OnSpellHitDealt
		curAura.OnSpellHitTaken = aura.OnSpellHitTaken
		curAura.OnPeriodicDamageDealt = aura.OnPeriodicDamageDealt
		curAura.OnPeriodicDamageTaken = aura.OnPeriodicDamageTaken
		curAura.OnHealDealt = aura.OnHealDealt
		curAura.OnHealTaken = aura.OnHealTaken
		curAura.OnPeriodicHealDealt = aura.OnPeriodicHealDealt
		curAura.OnPeriodicHealTaken = aura.OnPeriodicHealTaken
		curAura.OnEncounterStart = aura.OnEncounterStart
		curAura.OnTargetDies = aura.OnTargetDies
		curAura.OnKill = aura.OnKill
		return curAura
	}
}

func (at *auraTracker) GetAurasWithTag(tag string) []*Aura {
	return at.aurasByTag[tag]
}

func (at *auraTracker) HasAuraWithTag(tag string) bool {
	return len(at.aurasByTag[tag]) > 0
}

func (at *auraTracker) GetActiveAuraWithTag(tag string) *Aura {
	for _, aura := range at.aurasByTag[tag] {
		if aura.active {
			return aura
		}
	}
	return nil
}
func (at *auraTracker) NumActiveAurasWithTag(tag string) int32 {
	count := int32(0)
	for _, aura := range at.aurasByTag[tag] {
		if aura.active {
			count++
		}
	}
	return count
}
func (at *auraTracker) HasActiveAuraWithTag(tag string) bool {
	for _, aura := range at.aurasByTag[tag] {
		if aura.active {
			return true
		}
	}
	return false
}
func (at *auraTracker) HasActiveAuraWithTagExcludingAura(tag string, excludeAura *Aura) bool {
	for _, aura := range at.aurasByTag[tag] {
		if aura.active && aura != excludeAura {
			return true
		}
	}
	return false
}

// Registers a callback to this Character which will be invoked on
// every Sim reset.
func (at *auraTracker) RegisterResetEffect(resetEffect ResetEffect) {
	at.resetEffects = append(at.resetEffects, resetEffect)
}

func (at *auraTracker) reset(sim *Simulation) {
	for list := range at.activeLists {
		at.activeLists[list] = at.activeLists[list][:0]
	}

	for _, resetEffect := range at.resetEffects {
		resetEffect(sim)
	}

	at.minExpires = NeverExpires

	for _, aura := range at.auras {
		aura.reset(sim)
	}
}

// inlineable stub for advance
func (at *auraTracker) tryAdvance(sim *Simulation) time.Duration {
	if sim.CurrentTime < at.minExpires {
		return at.minExpires
	}
	return at.advance(sim)
}

func (at *auraTracker) advance(sim *Simulation) time.Duration {
restart:
	at.minExpires = NeverExpires
	for _, aura := range at.activeLists[auraListExpiring] {
		if aura.expires <= sim.CurrentTime {
			aura.Deactivate(sim)
			goto restart // the list has changed
		}
		at.minExpires = min(at.minExpires, aura.expires)
	}
	return at.minExpires
}

func (at *auraTracker) expireAll(sim *Simulation) {
restart:
	for _, aura := range at.activeLists[auraListExpiring] {
		aura.Deactivate(sim)
		goto restart
	}
	at.minExpires = NeverExpires
}

func (at *auraTracker) doneIteration(sim *Simulation) {
	// deactivate all auras, even permanent ones
restart:
	for _, aura := range at.auras {
		if aura.active {
			aura.Deactivate(sim)
			goto restart
		}
	}

	for _, aura := range at.auras {
		aura.doneIteration(sim)
	}

	for _, aura := range at.auras {
		aura.metrics.doneIteration()
	}
}

// Adds a new aura to the simulation. If an aura with the same ID already
// exists it will be replaced with the new one.
func (aura *Aura) Activate(sim *Simulation) {
	if aura == nil {
		return
	}

	aura.metrics.Procs++
	if aura.IsActive() {
		if sim.Log != nil && !aura.ActionID.IsEmptyAction() {
			aura.Unit.Log(sim, "Aura refreshed: %s", aura.ActionID)
		}
		aura.Refresh(sim)
		return
	}

	if aura.Duration == 0 {
		panic("Aura with 0 duration")
	}

	// Activate exclusive effects.
	// If there is already an active aura stronger than this one, then this one
	// will be blocked.
	for i, ee := range aura.ExclusiveEffects {
		if !ee.Activate(sim) {
			// Go back and deactivate the effects.
			if i > 0 {
				for j := range i {
					aura.ExclusiveEffects[j].Deactivate(sim)
				}
			}
			return
		}
	}

	aura.active = true
	aura.startTime = sim.CurrentTime
	aura.Refresh(sim)

	if aura.Duration != NeverExpires {
		aura.joinList(auraListExpiring)
	}

	if aura.OnApplyEffects != nil {
		aura.joinList(auraListApplyEffects)
	}

	if aura.OnCastComplete != nil {
		aura.joinList(auraListCastComplete)
	}

	if aura.OnSpellHitDealt != nil {
		aura.joinList(auraListSpellHitDealt)
	}

	if aura.OnSpellHitTaken != nil {
		aura.joinList(auraListSpellHitTaken)
	}

	if aura.OnPeriodicDamageDealt != nil {
		aura.joinList(auraListPeriodicDamageDealt)
	}

	if aura.OnPeriodicDamageTaken != nil {
		aura.joinList(auraListPeriodicDamageTaken)
	}

	if aura.OnHealDealt != nil {
		aura.joinList(auraListHealDealt)
	}

	if aura.OnHealTaken != nil {
		aura.joinList(auraListHealTaken)
	}

	if aura.OnPeriodicHealDealt != nil {
		aura.joinList(auraListPeriodicHealDealt)
	}

	if aura.OnPeriodicHealTaken != nil {
		aura.joinList(auraListPeriodicHealTaken)
	}

	if aura.OnEncounterStart != nil {
		aura.joinList(auraListEncounterStart)
	}

	if aura.OnTargetDies != nil {
		aura.joinList(auraListTargetDies)
	}

	if aura.OnKill != nil {
		aura.joinList(auraListKill)
	}

	if sim.Log != nil && !aura.ActionID.IsEmptyAction() {
		aura.Unit.Log(sim, "Aura gained: %s", aura.ActionID)
	}

	// don't invoke possible callbacks until the internal state is consistent
	if aura.OnGain != nil {
		aura.OnGain(aura, sim)
	}
}

// Remove an aura by its ID
func (aura *Aura) Deactivate(sim *Simulation) {
	if !aura.IsActive() {
		return
	}
	aura.active = false

	if !aura.ActionID.IsEmptyAction() {
		// Uptime counts from the pull, so a stretch that ends before it adds nothing.
		aura.metrics.Uptime += max(min(sim.CurrentTime, aura.expires), 0) - max(aura.startTime, 0)
	}

	if sim.Log != nil && !aura.ActionID.IsEmptyAction() {
		// fix logging timestamps for lazy aura expiration
		oldTime := sim.CurrentTime
		sim.CurrentTime = min(sim.CurrentTime, aura.expires)
		if sim.Log != nil {
			aura.Unit.Log(sim, "Aura faded: %s", aura.ActionID)
		}
		sim.CurrentTime = oldTime
	}

	aura.expires = 0
	aura.fadeTime = sim.CurrentTime
	aura.leaveLists()

	// don't invoke possible callbacks until the internal state is consistent
	if aura.stacks != 0 {
		aura.SetStacks(sim, 0)
	}

	// Deactivate exclusive effects.
	for _, ee := range aura.ExclusiveEffects {
		ee.Deactivate(sim)
	}

	if aura.OnExpire != nil {
		aura.OnExpire(aura, sim)
	}
}

func (aura *Aura) joinList(list auraList) {
	members := &aura.Unit.activeLists[list]
	aura.listIndex[list] = int32(len(*members))
	*members = append(*members, aura)
}

func (aura *Aura) leaveLists() {
	for list := range numAuraLists {
		index := aura.listIndex[list]
		if index == Inactive {
			continue
		}
		members := removeBySwappingToBack(aura.Unit.activeLists[list], index)
		aura.Unit.activeLists[list] = members
		if index < int32(len(members)) {
			members[index].listIndex[list] = index
		}
		aura.listIndex[list] = Inactive
	}
}

// Constant-time removal from slice by swapping with the last element before removing.
func removeBySwappingToBack[T any, U constraints.Integer](arr []T, removeIdx U) []T {
	arr[removeIdx] = arr[len(arr)-1]
	return arr[:len(arr)-1]
}

// The auras an event reaches: those in the list when it fires that are still active when their
// turn comes. An aura gained while the event is handled first hears the next one. Callbacks
// deactivate auras, which reorders the list, and fire events of their own, so each event walks
// its own copy.
func (at *auraTracker) beginDispatch(auras []*Aura) []*Aura {
	if at.dispatchDepth == len(at.dispatchBuffers) {
		at.dispatchBuffers = append(at.dispatchBuffers, nil)
	}
	buffer := append(at.dispatchBuffers[at.dispatchDepth][:0], auras...)
	at.dispatchBuffers[at.dispatchDepth] = buffer
	at.dispatchDepth++
	return buffer
}

func (at *auraTracker) endDispatch() {
	at.dispatchDepth--
}

// Invokes the OnApplyEffects event for all tracked Auras.
func (at *auraTracker) OnApplyEffects(sim *Simulation, target *Unit, spell *Spell) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListApplyEffects]) {
		if !aura.active {
			continue
		}
		aura.OnApplyEffects(aura, sim, target, spell)
	}
	at.endDispatch()
}

// Invokes the OnCastComplete event for all tracked Auras.
func (at *auraTracker) OnCastComplete(sim *Simulation, spell *Spell) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListCastComplete]) {
		if !aura.active {
			continue
		}
		aura.OnCastComplete(aura, sim, spell)
	}
	at.endDispatch()
}

// Invokes the OnSpellHit event for all tracked Auras.
func (at *auraTracker) OnSpellHitDealt(sim *Simulation, spell *Spell, result *SpellResult) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListSpellHitDealt]) {
		// this check is to handle a case where auras are deactivated during iteration.
		if !aura.active {
			continue
		}
		aura.OnSpellHitDealt(aura, sim, spell, result)
	}
	at.endDispatch()
}
func (at *auraTracker) OnSpellHitTaken(sim *Simulation, spell *Spell, result *SpellResult) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListSpellHitTaken]) {
		// this check is to handle a case where auras are deactivated during iteration.
		if !aura.active {
			continue
		}
		aura.OnSpellHitTaken(aura, sim, spell, result)
	}
	at.endDispatch()
}

// Invokes the OnPeriodicDamage
//
//	As a debuff when target is being hit by dot.
//	As a buff when caster's dots are ticking.
func (at *auraTracker) OnPeriodicDamageDealt(sim *Simulation, spell *Spell, result *SpellResult) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListPeriodicDamageDealt]) {
		if !aura.active {
			continue
		}
		aura.OnPeriodicDamageDealt(aura, sim, spell, result)
	}
	at.endDispatch()
}
func (at *auraTracker) OnPeriodicDamageTaken(sim *Simulation, spell *Spell, result *SpellResult) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListPeriodicDamageTaken]) {
		if !aura.active {
			continue
		}
		aura.OnPeriodicDamageTaken(aura, sim, spell, result)
	}
	at.endDispatch()
}

// Invokes the OnHeal event for all tracked Auras.
func (at *auraTracker) OnHealDealt(sim *Simulation, spell *Spell, result *SpellResult) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListHealDealt]) {
		// this check is to handle a case where auras are deactivated during iteration.
		if !aura.active {
			continue
		}
		aura.OnHealDealt(aura, sim, spell, result)
	}
	at.endDispatch()
}
func (at *auraTracker) OnHealTaken(sim *Simulation, spell *Spell, result *SpellResult) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListHealTaken]) {
		// this check is to handle a case where auras are deactivated during iteration.
		if !aura.active {
			continue
		}
		aura.OnHealTaken(aura, sim, spell, result)
	}
	at.endDispatch()
}

// Invokes the OnPeriodicHeal
//
//	As a debuff when target is being hit by dot.
//	As a buff when caster's dots are ticking.
func (at *auraTracker) OnPeriodicHealDealt(sim *Simulation, spell *Spell, result *SpellResult) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListPeriodicHealDealt]) {
		if !aura.active {
			continue
		}
		aura.OnPeriodicHealDealt(aura, sim, spell, result)
	}
	at.endDispatch()
}
func (at *auraTracker) OnPeriodicHealTaken(sim *Simulation, spell *Spell, result *SpellResult) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListPeriodicHealTaken]) {
		if !aura.active {
			continue
		}
		aura.OnPeriodicHealTaken(aura, sim, spell, result)
	}
	at.endDispatch()
}

func (at *auraTracker) OnEncounterStart(sim *Simulation) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListEncounterStart]) {
		if !aura.active {
			continue
		}
		aura.OnEncounterStart(aura, sim)
	}
	at.endDispatch()
}

func (at *auraTracker) OnTargetDies(sim *Simulation, target *Unit) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListTargetDies]) {
		if !aura.active {
			continue
		}
		aura.OnTargetDies(aura, sim, target)
	}
	at.endDispatch()
}

func (at *auraTracker) OnKill(sim *Simulation, target *Unit) {
	for _, aura := range at.beginDispatch(at.activeLists[auraListKill]) {
		if !aura.active {
			continue
		}
		aura.OnKill(aura, sim, target)
	}
	at.endDispatch()
}

func (at *auraTracker) GetMetricsProto() []*proto.AuraMetrics {
	metrics := make([]*proto.AuraMetrics, 0, len(at.auras))

	for _, aura := range at.auras {
		if !aura.metrics.ID.IsEmptyAction() {
			metrics = append(metrics, aura.metrics.ToProto())
		}
	}

	return metrics
}

type AuraArray []*Aura

func (auras AuraArray) Get(target *Unit) *Aura {
	if auras == nil {
		return nil
	}
	return auras[target.UnitIndex]
}

func (auras AuraArray) IsEmpty() bool {
	for _, aura := range auras {
		if aura != nil {
			return false
		}
	}

	return true
}

func (auras AuraArray) FindLabel() string {
	for _, aura := range auras {
		if aura != nil {
			return aura.Label
		}
	}

	panic("No valid auras in array!")
}

// Activates all auras in the array on all enabled targets in the environment.
func (auras AuraArray) ActivateAll(sim *Simulation) {
	auras.activateAllInternal(sim, sim.Environment.AllUnits)
}

// Activates all auras in the array on all enabled player units in the environment.
func (auras AuraArray) ActivateAllPlayers(sim *Simulation) {
	auras.activateAllInternal(sim, sim.Environment.Raid.AllPlayerUnits)
}

func (auras AuraArray) DeactivateAll(sim *Simulation) {
	auras.deactivateAllInternal(sim, sim.Environment.AllUnits)
}

func (auras AuraArray) activateAllInternal(sim *Simulation, units []*Unit) {
	for _, target := range units {
		if target.IsEnabled() && (auras[target.UnitIndex] != nil) {
			auras[target.UnitIndex].Activate(sim)
		}
	}
}

func (auras AuraArray) deactivateAllInternal(sim *Simulation, units []*Unit) {
	for _, target := range units {
		if target.IsEnabled() && (auras[target.UnitIndex] != nil) {
			auras[target.UnitIndex].Deactivate(sim)
		}
	}
}

func (auras AuraArray) ApplyOnExpire(onExpire OnExpire) {
	for _, aura := range auras {
		if aura != nil {
			aura.ApplyOnExpire(onExpire)
		}
	}
}

func (caster *Unit) NewAllyAuraArray(makeAura func(*Unit) *Aura) AuraArray {
	return newUnitArray(caster, false, makeAura)
}

func (caster *Unit) NewEnemyAuraArray(makeAura func(*Unit) *Aura) AuraArray {
	return newUnitArray(caster, true, makeAura)
}

type LabeledAuraArrays map[string]AuraArray

func (auras AuraArray) ToMap() LabeledAuraArrays {
	if auras.IsEmpty() {
		return nil
	} else {
		return LabeledAuraArrays{auras.FindLabel(): auras}
	}
}

func (auraArrays LabeledAuraArrays) AnyActive(target *Unit) bool {
	for _, auras := range auraArrays {
		if auras.Get(target).IsActive() {
			return true
		}
	}

	return false
}

func (auraArrays LabeledAuraArrays) Append(auras AuraArray) LabeledAuraArrays {
	if auras.IsEmpty() {
		return auraArrays
	}

	if auraArrays == nil {
		auraArrays = make(LabeledAuraArrays)
	}

	auraArrays[auras.FindLabel()] = auras
	return auraArrays
}

type AuraState struct {
	RemainingDuration time.Duration
	Stacks            int32
}

func (aura *Aura) SaveState(sim *Simulation) AuraState {
	if !aura.active {
		return AuraState{}
	}

	return AuraState{
		RemainingDuration: aura.expires - sim.CurrentTime,
		Stacks:            aura.stacks,
	}
}

func (aura *Aura) RestoreState(state AuraState, sim *Simulation) {
	if !aura.active {
		aura.Activate(sim)
	}

	aura.UpdateExpires(state.RemainingDuration + sim.CurrentTime)
	if aura.MaxStacks > 0 {
		aura.SetStacks(sim, state.Stacks)
	}
}
