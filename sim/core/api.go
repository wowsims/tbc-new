// Proto-based function interface for the simulator
package core

import (
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

/**
 * Returns character stats taking into account gear / buffs / consumes / etc
 */
func ComputeStats(csr *proto.ComputeStatsRequest) *proto.ComputeStatsResult {
	encounter := csr.Encounter
	if encounter == nil {
		encounter = &proto.Encounter{}
	}

	_, raidStats, encounterStats := NewEnvironment(csr.Raid, encounter, !csr.SkipRotation, csr.SkipRotation)

	return &proto.ComputeStatsResult{
		RaidStats:      raidStats,
		EncounterStats: encounterStats,
	}
}

// The character stats, with a panic as the result's error.
func ComputeStatsRecovered(request *proto.ComputeStatsRequest) (result *proto.ComputeStatsResult) {
	defer RecoverUnlessTest(false, func(err *proto.ErrorOutcome) { result = &proto.ComputeStatsResult{ErrorResult: err.Message} })
	return ComputeStats(request)
}

// ComputeStatDependencies builds a character from the request and returns its finalized
// StatDependencyManager. Lightweight compared to ComputeStats — builds the character and
// resolves all stat dependencies but does not run the simulation.
func ComputeStatDependencies(request *proto.ComputeStatsRequest) *stats.StatDependencyManager {
	_, sdm := ComputeStatsAndDeps(request)
	return sdm
}

// ComputeStatsAndDeps combines a skip-rotation ComputeStats with ComputeStatDependencies
// in a single NewEnvironment call. Use this when both are needed for the same raid to
// avoid building the character environment twice.
func ComputeStatsAndDeps(request *proto.ComputeStatsRequest) (*proto.ComputeStatsResult, *stats.StatDependencyManager) {
	encounter := request.Encounter
	if encounter == nil {
		encounter = &proto.Encounter{}
	}
	env, raidStats, encounterStats := NewEnvironment(request.Raid, encounter, false, true)
	result := &proto.ComputeStatsResult{
		RaidStats:      raidStats,
		EncounterStats: encounterStats,
	}
	if len(env.Raid.Parties) == 0 || len(env.Raid.Parties[0].Players) == 0 {
		return result, &stats.StatDependencyManager{}
	}
	character := env.Raid.Parties[0].Players[0].GetCharacter()
	// FillPlayerStats activates build-phase auras to compute FinalStats then clears them.
	// Re-apply the build-phase dependencies used when resolving stat deltas. Talent-phase
	// dependencies are intentionally handled separately by the reforge optimizer.
	character.applyBuildPhaseAuras(CharacterBuildPhaseBase | CharacterBuildPhaseGear | CharacterBuildPhaseBuffs)
	sdm := character.StatDependencyManager
	return result, &sdm
}

/**
 * Returns stat weights and EP values, with standard deviations, for all stats.
 */
func StatWeights(request *proto.StatWeightsRequest) *proto.StatWeightsResult {
	return runStatWeights(request, nil, simsignals.CreateSignals())
}

// Runs run on its own goroutine with requestId's signals, or sends unregistered's message where the id does not register.
func RunWithRequestId(requestId string, progress chan *proto.ProgressMetrics, unregistered func(*proto.ErrorOutcome) *proto.ProgressMetrics, run func(simsignals.Signals)) {
	signals, err := simsignals.RegisterWithId(requestId)
	if err != nil {
		progress <- unregistered(&proto.ErrorOutcome{Message: "Couldn't register for signal API: " + err.Error()})
		return
	}
	go func() {
		defer simsignals.UnregisterId(requestId)
		run(signals)
	}()
}

// Aborts the run registered under the request's id, and answers whether there was one.
func Abort(request *proto.AbortRequest) *proto.AbortResponse {
	return &proto.AbortResponse{RequestId: request.RequestId, WasTriggered: simsignals.AbortById(request.RequestId)}
}

func StatWeightsAsync(request *proto.StatWeightsRequest, progress chan *proto.ProgressMetrics, requestId string) {
	RunWithRequestId(requestId, progress, func(err *proto.ErrorOutcome) *proto.ProgressMetrics {
		return &proto.ProgressMetrics{FinalWeightResult: &proto.StatWeightsResult{Error: err}}
	}, func(signals simsignals.Signals) {
		// A panic outside every sim's recover, in the setup or in the rule's decision, ends the run with its error.
		result := func() (result *proto.StatWeightsResult) {
			defer RecoverUnlessTest(request.GetSimOptions().GetIsTest(), func(err *proto.ErrorOutcome) { result = &proto.StatWeightsResult{Error: err} })
			return runStatWeights(request, progress, signals)
		}()
		progress <- &proto.ProgressMetrics{FinalWeightResult: result}
	})
}

// Get data for all requests needed for stat weights.
func StatWeightRequests(request *proto.StatWeightsRequest) *proto.StatWeightRequestsData {
	return buildStatWeightRequests(request)
}

func StatWeightCompute(request *proto.StatWeightsCalcRequest) *proto.StatWeightsResult {
	return computeStatWeights(request)
}

func StatSweepAsync(request *proto.StatSweepRequest, progress chan *proto.ProgressMetrics, requestId string) {
	RunWithRequestId(requestId, progress, func(err *proto.ErrorOutcome) *proto.ProgressMetrics {
		return &proto.ProgressMetrics{FinalSweepResult: &proto.StatSweepResult{Error: err}}
	}, func(signals simsignals.Signals) {
		// A panic outside every sim's recover, in the setup or in the rule's decision, ends the run with its error.
		result := func() (result *proto.StatSweepResult) {
			defer RecoverUnlessTest(request.GetBaseRequest().GetSimOptions().GetIsTest(), func(err *proto.ErrorOutcome) { result = &proto.StatSweepResult{Error: err} })
			return runStatSweep(request, progress, signals)
		}()
		progress <- &proto.ProgressMetrics{FinalSweepResult: result}
	})
}

// The lanes and rule of one stat's sweep, for a run the browser schedules.
func StatSweepRequests(request *proto.StatSweepRequest) *proto.StatSweepRequestsData {
	data, err := buildStatSweepRequests(request)
	if err != nil {
		return &proto.StatSweepRequestsData{Error: err}
	}
	return data
}

/**
 * Runs multiple iterations of the sim with a full raid.
 */
func RunRaidSim(request *proto.RaidSimRequest) *proto.RaidSimResult {
	return RunSim(request, nil, simsignals.CreateSignals())
}

func raidSimUnregistered(err *proto.ErrorOutcome) *proto.ProgressMetrics {
	return &proto.ProgressMetrics{FinalRaidResult: &proto.RaidSimResult{Error: err}}
}

func RunRaidSimAsync(request *proto.RaidSimRequest, progress chan *proto.ProgressMetrics, requestId string) {
	RunWithRequestId(requestId, progress, raidSimUnregistered, func(signals simsignals.Signals) {
		RunSim(request, progress, signals)
	})
}

// The sim on SimWorkers goroutines, one in wasm.
func RunRaidSimConcurrent(request *proto.RaidSimRequest) *proto.RaidSimResult {
	return dispatchSim(request, nil, simsignals.CreateSignals(), SimWorkers(request.SimOptions))
}

// The sim on SimWorkers goroutines, one in wasm.
func RunRaidSimConcurrentAsync(request *proto.RaidSimRequest, progress chan *proto.ProgressMetrics, requestId string) {
	RunWithRequestId(requestId, progress, raidSimUnregistered, func(signals simsignals.Signals) {
		dispatchSim(request, progress, signals, SimWorkers(request.SimOptions))
	})
}

var runningInWasm = false

func SetRunningInWasm() {
	runningInWasm = true
}

func IsRunningInWasm() bool {
	return runningInWasm
}
