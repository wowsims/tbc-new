package core

import (
	"slices"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

type EnvironmentState int

const (
	Created EnvironmentState = iota
	Constructed
	Initialized
	Finalized
)

// Callback for doing something after finalization.
type PostFinalizeEffect func()

// Callback for doing something on prepull.
type PrepullAction struct {
	DoAt   time.Duration
	Action func(*Simulation)
}

type Environment struct {
	State EnvironmentState

	// Whether stats are currently being measured. Used to disable some validation
	// checks which are otherwise helpful.
	MeasuringStats bool

	Raid      *Raid
	Encounter Encounter
	AllUnits  []*Unit

	BaseDuration      time.Duration // base duration
	DurationVariation time.Duration // variation per duration

	// Effects to invoke when the Env is finalized.
	preFinalizeEffects  []PostFinalizeEffect
	postFinalizeEffects []PostFinalizeEffect

	prepullActions []PrepullAction

	// Used to model variation in pet stat inheritance
	heartbeatOffset time.Duration

	actionSource ActionSource // Stamped on the auras and spells registered while it is set.
}

func NewEnvironment(raidProto *proto.Raid, encounterProto *proto.Encounter, runFakePrepull bool, skipRotation bool) (*Environment, *proto.RaidStats, *proto.EncounterStats) {
	env := &Environment{
		State: Created,
	}

	env.construct(raidProto, encounterProto)
	raidStats := env.initialize(raidProto, encounterProto)
	env.finalize(raidProto, encounterProto, raidStats, runFakePrepull, skipRotation)

	encounterStats := &proto.EncounterStats{}
	for _, target := range env.Encounter.AllTargets {
		encounterStats.Targets = append(encounterStats.Targets, &proto.TargetStats{
			Metadata: target.GetMetadata(),
		})
	}

	return env, raidStats, encounterStats
}

// The construction phase.
func (env *Environment) construct(raidProto *proto.Raid, encounterProto *proto.Encounter) {
	env.Encounter = NewEncounter(encounterProto)
	env.BaseDuration = env.Encounter.Duration
	env.DurationVariation = env.Encounter.DurationVariation
	env.Raid = NewRaid(raidProto)

	env.Raid.updatePlayersAndPets()

	env.AllUnits = append(env.Encounter.AllTargetUnits, env.Raid.AllUnits...)

	for unitIndex, unit := range env.AllUnits {
		unit.Env = env
		unit.UnitIndex = int32(unitIndex)
	}

	firstTarget := env.Encounter.AllTargetUnits[0]
	if preferred := env.Encounter.preferredActiveTarget(); preferred != nil {
		firstTarget = &preferred.Unit
	}
	for _, unit := range env.Raid.AllUnits {
		unit.CurrentTarget = firstTarget
	}

	// Apply extra debuffs from raid.
	if raidProto.Debuffs != nil && len(env.Encounter.AllTargetUnits) > 0 {
		for targetIdx, targetUnit := range env.Encounter.AllTargetUnits {
			env.Encounter.AllTargets[targetIdx].registerRaidDebuffs(func() {
				env.withSource(SourceExternalDebuff, func() {
					applyDebuffEffects(targetUnit, targetIdx, raidProto.Debuffs, raidProto)
				})
			})
		}
	}

	tankFirstTarget := map[*Unit]*Target{}
	// Assign target-of-target using Tanks field.
	for _, target := range env.Encounter.AllTargets {
		if target.Index < int32(len(encounterProto.Targets)) {
			targetProto := encounterProto.Targets[target.Index]
			env.setupTankTarget(target, targetProto.TankIndex, raidProto.Tanks, true, tankFirstTarget)

			if targetProto.SecondTankIndex != targetProto.TankIndex {
				env.setupTankTarget(target, targetProto.SecondTankIndex, raidProto.Tanks, false, tankFirstTarget)
			}
		}
	}
	for tankUnit, target := range tankFirstTarget {
		tankUnit.CurrentTarget = &target.Unit
	}

	env.State = Constructed
}

// The initialization phase.
func (env *Environment) initialize(raidProto *proto.Raid, encounterProto *proto.Encounter) *proto.RaidStats {
	for _, target := range env.Encounter.AllTargets {
		if target.Index < int32(len(encounterProto.Targets)) {
			target.initialize(encounterProto.Targets[target.Index])
		} else {
			target.initialize(nil)
		}
	}

	for _, party := range env.Raid.Parties {
		for _, playerOrPet := range party.PlayersAndPets {
			playerOrPet.GetCharacter().initialize(playerOrPet)
		}
	}

	raidStats := env.Raid.applyCharacterEffects(raidProto)

	for _, party := range env.Raid.Parties {
		for _, playerOrPet := range party.PlayersAndPets {
			playerOrPet.Initialize()
		}
	}

	env.State = Initialized
	return raidStats
}

// The finalization phase.
func (env *Environment) finalize(raidProto *proto.Raid, _ *proto.Encounter, raidStats *proto.RaidStats, runFakePrepull bool, skipRotation bool) {
	for _, finalizeEffect := range env.preFinalizeEffects {
		finalizeEffect()
	}
	env.preFinalizeEffects = nil

	for _, target := range env.Encounter.AllTargets {
		target.finalize()
		if target.AI != nil {
			target.Rotation = target.newCustomRotation()
		}
	}

	for _, party := range env.Raid.Parties {
		for _, player := range party.Players {
			character := player.GetCharacter()
			character.Finalize()
			for _, pet := range character.Pets {
				pet.Finalize()
				pet.Rotation = pet.newCustomRotation()
			}
		}
	}

	if !skipRotation {
		for partyIdx, party := range env.Raid.Parties {
			partyProto := raidProto.Parties[partyIdx]
			for _, player := range party.Players {
				if _, isTargetDummy := player.(*TargetDummy); isTargetDummy {
					continue
				}
				char := player.GetCharacter()
				playerProto := partyProto.Players[char.PartyIndex]

				for _, rotationTransformation := range char.rotationTransformations {
					rotationTransformation(raidProto, playerProto.Rotation)
				}

				char.Rotation = char.newAPLRotation(playerProto.Rotation)
			}
		}
	}

	env.setupAttackTables()

	// Use a traditional for loop here to accomodate callback chains that
	// queue up additional delayed evaluations.
	for i := 0; i < len(env.postFinalizeEffects); i++ {
		env.postFinalizeEffects[i]()
	}
	env.postFinalizeEffects = nil

	slices.SortStableFunc(env.prepullActions, func(a1, a2 PrepullAction) int {
		return int(a1.DoAt - a2.DoAt)
	})

	env.State = Finalized

	for partyIdx, party := range env.Raid.Parties {
		for _, player := range party.Players {
			character := player.GetCharacter()
			character.FillPlayerStats(raidStats.Parties[partyIdx].Players[character.PartyIndex], raidProto.Debuffs)
		}
	}

	if !skipRotation && runFakePrepull {
		env.fakePrepull()
		for partyIdx, party := range env.Raid.Parties {
			for _, player := range party.Players {
				character := player.GetCharacter()
				if playerStats := raidStats.Parties[partyIdx].Players[character.PartyIndex]; playerStats != nil && playerStats.RotationStats != nil {
					playerStats.RotationStats.PrepullActions = character.Rotation.prepullStats()
				}
			}
		}
	}
}

// Runs prepull only, for a single iteration. This lets us detect misconfigured
// prepull spells (e.g. GCD not available) in APL.
func (env *Environment) fakePrepull() {
	sim := newSimWithEnv(env, &proto.SimOptions{
		Iterations: 1,
	}, simsignals.CreateSignals())
	sim.isInPrepull = true
	sim.reset()
	sim.PrePull()
	sim.isInPrepull = false
	// Stops before the pull, the first event at 0, which starts the rotations and the auto attacks.
	sim.endOfCombatDuration = -1
	func() {
		// A panic in a prepull action or in Cleanup is the sim run's to report. The stats still come back.
		defer func() { _ = recover() }()
		sim.runPendingActions()
		sim.Cleanup()
	}()
}

func (env *Environment) setupTankTarget(npc *Target, tankIndex int32, tankList []*proto.UnitReference, isFirstTank bool, tankFirstTarget map[*Unit]*Target) {
	if (tankIndex < 0) || (tankIndex >= int32(len(tankList))) {
		return
	}

	tankRef := tankList[tankIndex]

	if tankRef == nil {
		return
	}

	tankUnit := env.GetUnit(tankRef, nil)

	if tankUnit == nil {
		return
	}

	if isFirstTank {
		npc.CurrentTarget = tankUnit
	} else {
		npc.SecondaryTarget = tankUnit
	}

	// The tank's target is the first enabled unit it tanks, or the first unit it tanks when every one
	// of them starts disabled.
	if first, ok := tankFirstTarget[tankUnit]; !ok || (!first.IsEnabled() && npc.IsEnabled()) {
		tankFirstTarget[tankUnit] = npc
	}
}

func (env *Environment) setupAttackTables() {
	raidUnits := env.Raid.AllUnits
	if len(raidUnits) == 0 {
		return
	}

	for _, attacker := range env.AllUnits {
		attacker.AttackTables = make([]*AttackTable, len(env.AllUnits))
		for idx, defender := range env.AllUnits {
			attacker.AttackTables[idx] = NewAttackTable(attacker, defender)
		}
	}
}

func (env *Environment) IsFinalized() bool {
	return env.State >= Finalized
}

func (env *Environment) reset(sim *Simulation) {
	// Randomize heartbeat timer for pet stat inheritance.
	env.heartbeatOffset = env.PrepullStartTime() - PetUpdateInterval + DurationFromSeconds(PetUpdateInterval.Seconds()*sim.RandomFloat("Pet Stat Inheritance"))

	// Targets need to be reset before the raid, so that players can check for
	// the presence of permanent target auras in their Reset handlers.
	env.Encounter.strandedSwings = env.Encounter.strandedSwings[:0]
	// Cleared before any landing of the raid's debuffs reads them: a landing before the target's own reset only releases
	// the hold, and a target AI that resets first holds another target's debuffs before that target's own reset.
	for _, target := range env.Encounter.AllTargets {
		target.aurasReset = false
		target.raidDebuffsHeld = false
	}
	for _, target := range env.Encounter.AllTargets {
		target.Reset(sim)
	}

	env.Raid.reset(sim)
}

// The maximum possible duration for any iteration.
func (env *Environment) GetMaxDuration() time.Duration {
	return env.BaseDuration + env.DurationVariation
}

func (env *Environment) ActiveTargetCount() int32 {
	return int32(len(env.Encounter.ActiveTargets))
}
func (env *Environment) TotalTargetCount() int32 {
	return int32(len(env.Encounter.AllTargets))
}

func (env *Environment) GetTargetByIndex(index int32) *Target {
	return env.Encounter.AllTargets[index]
}
func (env *Environment) GetTargetUnitByIndex(index int32) *Unit {
	return env.Encounter.AllTargetUnits[index]
}
func (env *Environment) NextActiveTarget(target *Unit) *Target {
	return env.Encounter.AllTargets[target.Index].NextActiveTarget()
}

// The next active target's unit, or target itself when no target is active, so a unit reference
// never comes back nil.
func (env *Environment) NextActiveTargetUnit(target *Unit) *Unit {
	if next := env.NextActiveTarget(target); next != nil {
		return &next.Unit
	}
	return target
}
func (env *Environment) PreviousActiveTarget(target *Unit) *Target {
	return env.Encounter.AllTargets[target.Index].PreviousActiveTarget()
}

// The previous active target's unit, or target itself when no target is active, so a unit reference
// never comes back nil.
func (env *Environment) PreviousActiveTargetUnit(target *Unit) *Unit {
	if prev := env.PreviousActiveTarget(target); prev != nil {
		return &prev.Unit
	}
	return target
}
func (env *Environment) GetActiveTargetUnits() []*Unit {
	return env.Encounter.ActiveTargetUnits
}

func (env *Environment) GetAgentFromUnit(unit *Unit) Agent {
	raidAgent := env.Raid.GetPlayerFromUnit(unit)
	if raidAgent != nil {
		return raidAgent
	}

	for _, target := range env.Encounter.AllTargets {
		if unit == &target.Unit {
			return target
		}
	}

	return nil
}

func (env *Environment) GetUnit(ref *proto.UnitReference, contextUnit *Unit) *Unit {
	if ref == nil {
		return nil
	}

	switch ref.Type {
	case proto.UnitReference_Player:
		raidIndex := ref.Index
		partyIndex := int(raidIndex / 5)
		if partyIndex < 0 || partyIndex >= len(env.Raid.Parties) {
			return nil
		}

		party := env.Raid.Parties[partyIndex]
		for _, player := range party.Players {
			if player.GetCharacter().Index == raidIndex {
				return &player.GetCharacter().Unit
			}
		}
	case proto.UnitReference_Pet:
		ownerAgent := env.Raid.GetPlayerFromUnit(env.GetUnit(ref.Owner, contextUnit))
		if ownerAgent == nil {
			return nil
		}
		pets := ownerAgent.GetCharacter().PetAgents
		if int(ref.Index) < len(pets) {
			return &pets[ref.Index].GetCharacter().Unit
		} else {
			return nil
		}
	case proto.UnitReference_Target:
		if int(ref.Index) < len(env.Encounter.AllTargetUnits) {
			return env.Encounter.AllTargetUnits[ref.Index]
		} else {
			return nil
		}
	case proto.UnitReference_Self:
		return contextUnit
	case proto.UnitReference_CurrentTarget:
		if contextUnit == nil {
			return nil
		}
		return contextUnit.CurrentTarget
	case proto.UnitReference_PreviousTarget:
		if contextUnit == nil {
			return nil
		}
		return env.PreviousActiveTargetUnit(contextUnit.CurrentTarget)
	case proto.UnitReference_NextTarget:
		if contextUnit == nil {
			return nil
		}
		return env.NextActiveTargetUnit(contextUnit.CurrentTarget)
	}

	return nil
}

// Registers a callback to this Character which will be invoked BEFORE all Units
// are finalized, but after they are all initialized and have other effects applied.
func (env *Environment) RegisterPreFinalizeEffect(preFinalizeEffect PostFinalizeEffect) {
	if env.IsFinalized() {
		panic("Pre-Finalize effects may not be added once finalized!")
	}

	env.preFinalizeEffects = append(env.preFinalizeEffects, preFinalizeEffect)
}

// Registers a callback to this Character which will be invoked AFTER all Units
// are finalized.
func (env *Environment) RegisterPostFinalizeEffect(postFinalizeEffect PostFinalizeEffect) {
	if env.IsFinalized() {
		panic("Post-Finalize effects may not be added once finalized!")
	}

	env.postFinalizeEffects = append(env.postFinalizeEffects, postFinalizeEffect)
}

// Registers a callback to this Unit which will be invoked on the prepull at the specified
// negative time.
func (unit *Unit) RegisterPrepullAction(doAt time.Duration, action func(*Simulation)) {
	env := unit.Env
	if env.IsFinalized() {
		panic("Prepull actions may not be added once finalized!")
	}
	if doAt > 0 {
		panic("Prepull DoAt must not be positive!")
	}

	env.prepullActions = append(env.prepullActions, PrepullAction{
		DoAt:   doAt,
		Action: action,
	})
}

func (env *Environment) PrepullStartTime() time.Duration {
	if !env.IsFinalized() {
		panic("Env not yet finalized")
	}

	if len(env.prepullActions) == 0 {
		return 0
	} else {
		return env.prepullActions[0].DoAt
	}
}
