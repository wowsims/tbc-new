package core

import (
	"slices"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	googleProto "google.golang.org/protobuf/proto"
)

// A presim is a full simulation run with multiple iterations, as a preparation
// step for testing out settings before starting the recorded iterations.
//
// To use this, just implement this interface on your Agent.
//
// If you don't know what this is, you probably don't need it.
type Presimmer interface {
	GetPresimOptions(*proto.Player) *PresimOptions
}

// Controls the presim behavior for 1 Agent.
type PresimOptions struct {
	// Called once before each presim round.
	//
	// Modify the player parameter to use whatever player options are desired
	// for the presim.
	SetPresimPlayerOptions func(player *proto.Player)

	// Called once after each presim round to provide the results.
	//
	// Should return true if this Agent is done running presims, and false otherwise.
	OnPresimResult func(presimResult *proto.UnitMetrics, iterations int32, duration time.Duration) bool

	// Called once OnPresimResult reported this Agent done, when the presims are
	// resolved once for a whole run.
	//
	// Writes the presim's outcome into the player config, so a later sim of that
	// config needs no presim. Nil when the Agent has nothing to write.
	ApplyToConfig func(player *proto.Player)
}

// Runs the request's presims once, for the wasm worker call. The result's request is a clone with each presimmer's
// outcome written into its player config, and a health fight's duration estimate into its SimOptions, so sims of the
// clone run no presim. A request with nothing to presim comes back unchanged, and no sim runs. An outcome of 0 healing
// is written too, marked presimmed, so no sim of the clone presims again. A failed presim, or a panic, comes back as
// the result's error, as a sim's does. HasPresim tells whether a presim ran.
func ResolvePresims(request *proto.RaidSimRequest) (result *proto.PresimResolveResult) {
	defer func() {
		if err := recover(); err != nil {
			result = &proto.PresimResolveResult{Error: RecoveredError(err)}
		}
	}()
	ran := false
	resolved, err := resolveRequestPresims(request, simsignals.CreateSignals(), func() { ran = true })
	if err != nil {
		return &proto.PresimResolveResult{Error: err}
	}
	return &proto.PresimResolveResult{Request: resolved, HasPresim: ran}
}

// Whether a player config of the request presims, or the request is a health fight with no duration estimate, read
// before any sim is built. Every presimmer is a Character, so this is GetPresimOptions' own test.
func requestNeedsPresim(request *proto.RaidSimRequest) bool {
	if healthFightNeedsPresim(request) {
		return true
	}
	for _, party := range request.Raid.GetParties() {
		if slices.ContainsFunc(party.Players, healingModelNeedsPresim) {
			return true
		}
	}
	return false
}

// A health fight (NewEncounter's EndFightAtHealth above 0) estimates its duration with a presim, unless the request
// carries the estimate.
func healthFightNeedsPresim(request *proto.RaidSimRequest) bool {
	return request.Encounter.GetUseHealth() && request.SimOptions.GetHealthFightEstimate() == nil
}

// The presims read the request only before their rounds and change only their own copy, so the request is cloned the
// first time an outcome is written.
func resolveRequestPresims(request *proto.RaidSimRequest, signals simsignals.Signals, onStart func()) (resolved *proto.RaidSimRequest, err *proto.ErrorOutcome) {
	if !requestNeedsPresim(request) {
		return request, nil
	}
	// A runner resolves a lane where no sim's recover stands, on its own goroutine or a block's, so a panic of the
	// environment or of a presim round is the lane's error, as a sim's is.
	if !request.SimOptions.IsTest {
		defer func() {
			if recovered := recover(); recovered != nil {
				resolved, err = request, RecoveredError(recovered)
			}
		}()
	}
	resolved = request
	writable := func() *proto.RaidSimRequest {
		if resolved == request {
			resolved = googleProto.Clone(request).(*proto.RaidSimRequest)
		}
		return resolved
	}
	sim := NewSim(request, signals)
	result := sim.runPresims(request, onStart, func(partyIdx, playerIdx int, options *PresimOptions) {
		if options.ApplyToConfig != nil {
			options.ApplyToConfig(writable().Raid.Parties[partyIdx].Players[playerIdx])
		}
	})
	if result != nil && result.Error != nil {
		return request, result.Error
	}
	// The estimate is the last presim round's, as runIterations takes it.
	if healthFightNeedsPresim(request) && result != nil {
		writable().SimOptions.HealthFightEstimate = &proto.HealthFightEstimate{AvgIterationDuration: result.AvgIterationDuration}
	}
	return resolved, nil
}

// onStart is called once before the first round when there is anything to presim, and onDone with each Agent's party
// and player index and options once that Agent is done.
func (sim *Simulation) runPresims(request *proto.RaidSimRequest, onStart func(), onDone func(partyIdx, playerIdx int, options *PresimOptions)) *proto.RaidSimResult {
	const numPresimIterations = 100

	// Run presims if requested.
	raidPresimOptions := make([]*PresimOptions, 25)
	remainingAgents := 0
	for _, party := range sim.Raid.Parties {
		for _, player := range party.Players {
			presimmer, ok := player.(Presimmer)
			if !ok {
				continue
			}

			partyConfig := request.Raid.Parties[player.GetCharacter().Party.Index]
			if player.GetCharacter().PartyIndex >= len(partyConfig.Players) {
				// This happens for target dummies.
				continue
			}
			playerConfig := partyConfig.Players[player.GetCharacter().PartyIndex]

			presimOptions := presimmer.GetPresimOptions(playerConfig)
			if presimOptions == nil {
				continue
			}

			raidPresimOptions[player.GetCharacter().Index] = presimOptions
			remainingAgents++
		}
	}

	// Nothing to presim: skip before cloning the request, which is otherwise paid
	// by every sim (including every bulk sim candidate) for no reason.
	doOne := sim.Encounter.EndFightAtHealth > 0 && request.SimOptions.GetHealthFightEstimate() == nil
	if !doOne && remainingAgents == 0 {
		return nil
	}
	if onStart != nil {
		onStart()
	}

	// Base presim request.
	// Define this outside the loop so that, as Agents iteratively update their
	// settings, we keep the most recent settings even after that Agent is
	// done with presims.
	presimRequest := googleProto.Clone(request).(*proto.RaidSimRequest)
	presimRequest.SimOptions.RandomSeed = 1
	presimRequest.SimOptions.Debug = false
	presimRequest.SimOptions.DebugFirstIteration = false
	presimRequest.SimOptions.Iterations = numPresimIterations
	duration := DurationFromSeconds(presimRequest.Encounter.Duration)

	var lastResult *proto.RaidSimResult

	for doOne || remainingAgents > 0 {
		// ** Run a presim round. **

		// Let each Agent modify their own settings.
		for partyIdx, party := range sim.Raid.Parties {
			partyConfig := presimRequest.Raid.Parties[partyIdx]
			for _, player := range party.Players {
				playerConfig := partyConfig.Players[player.GetCharacter().PartyIndex]

				presimOptions := raidPresimOptions[player.GetCharacter().Index]
				if presimOptions == nil {
					continue
				}

				presimOptions.SetPresimPlayerOptions(playerConfig)
			}
		}

		// Run the presim.
		presimResult := runIterations(presimRequest, nil, true, sim.Signals, nil, nil)
		lastResult = presimResult

		if presimResult.Error != nil {
			break
		}

		// Provide each Agent with their own results.
		for partyIdx, party := range sim.Raid.Parties {
			partyMetrics := presimResult.RaidMetrics.Parties[partyIdx]
			for _, player := range party.Players {
				playerMetrics := partyMetrics.Players[player.GetCharacter().PartyIndex]
				presimOptions := raidPresimOptions[player.GetCharacter().Index]
				if presimOptions != nil {
					done := presimOptions.OnPresimResult(playerMetrics, numPresimIterations, duration)
					if done {
						if onDone != nil {
							onDone(partyIdx, player.GetCharacter().PartyIndex, presimOptions)
						}
						raidPresimOptions[player.GetCharacter().Index] = nil
						remainingAgents--
					}
				}
			}
		}
		doOne = false
	}
	return lastResult
}
