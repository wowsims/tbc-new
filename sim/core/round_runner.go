package core

import (
	"fmt"
	"runtime"
	"sync"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	"github.com/wowsims/tbc/sim/core/simsignals"
	googleProto "google.golang.org/protobuf/proto"
)

// The error of a run whose count or cap is 0 or below.
const noIterations = "Iterations can't be 0 or negative!"

type RunLanesOptions[B any] struct {
	LaneCount       int32
	LaneRequest     func(lane int32) *proto.RaidSimRequest // A lane's request, built when a block or a presim needs it, a new one on every call that the run may change. The run holds no request per lane but lane 0's.
	MaxIterations   int32                                  // Per lane.
	BlockIterations int32                                  // A block's iterations; 0 is rounds.BlockIterations.
	Workers         int
	Rule            rounds.Rule[B]
	OnProgress      func(rounds.Progress)
	InitialTotal    int64                            // As rounds.RunOptions.InitialTotal.
	Forecast        func(dps, hps rounds.Sums) int64 // As rounds.RunOptions.Forecast.
	OnPresim        func(running bool)               // Hears true before lane 0's presim runs and false once it is done; nothing when there is nothing to presim.
	Signals         simsignals.Signals
}

// Runs each lane in blocks of the run's BlockIterations, block k at seed RandomSeed + k·BlockIterations, and lets the
// rule decide after every round. Every lane runs at lane 0's seed, and a seed of 0 is drawn once for the run.
func RunLanes[B any](options RunLanesOptions[B]) *proto.ErrorOutcome {
	if options.LaneCount <= 0 {
		return &proto.ErrorOutcome{Message: "A run needs at least one lane."}
	}
	if options.MaxIterations <= 0 {
		return &proto.ErrorOutcome{Message: noIterations}
	}
	blockIterations := options.BlockIterations
	if blockIterations <= 0 {
		blockIterations = rounds.BlockIterations
	}
	first := options.LaneRequest(0)
	seed := first.SimOptions.RandomSeed
	if seed == 0 {
		seed = time.Now().UnixNano()
	}

	presimRan := false
	base, presimErr := resolveRequestPresims(first, options.Signals, func() {
		presimRan = true
		if options.OnPresim != nil {
			options.OnPresim(true)
		}
	})
	if presimErr != nil {
		return presimErr
	}
	if presimRan && options.OnPresim != nil {
		options.OnPresim(false)
	}

	// The lanes differ by gear or bonus stats alone, and the presims read only the healing model and the encounter, so
	// without a presim in lane 0 no lane has one. With one, each other lane resolves once, on the goroutine that takes
	// its first block, and its later blocks wait for that. A presim writes only the healing model (ApplyToConfig in
	// health.go) and a health fight's duration estimate, so the lane keeps the models and the estimate it resolved to and
	// builds its request for each block. A failed presim fails each of the lane's blocks.
	type lanePresim struct {
		once     sync.Once
		err      *proto.ErrorOutcome
		models   [][]*proto.HealingModel // By party and player.
		estimate *proto.HealthFightEstimate
	}
	lanePresims := make([]lanePresim, options.LaneCount)
	block := func(lane, round int32, abort simsignals.Signals, report func(done int32, dps, hps rounds.Sums)) *proto.RaidSimResult {
		var request *proto.RaidSimRequest
		if lane == 0 {
			request = googleProto.Clone(base).(*proto.RaidSimRequest)
		} else {
			presim := &lanePresims[lane]
			if presimRan {
				presim.once.Do(func() {
					resolved, err := resolveRequestPresims(options.LaneRequest(lane), abort, nil)
					if presim.err = err; err != nil {
						return
					}
					presim.estimate = resolved.SimOptions.GetHealthFightEstimate()
					for _, party := range resolved.Raid.Parties {
						models := make([]*proto.HealingModel, len(party.Players))
						for i, player := range party.Players {
							models[i] = player.HealingModel
						}
						presim.models = append(presim.models, models)
					}
				})
				if presim.err != nil {
					return &proto.RaidSimResult{Error: presim.err}
				}
			}
			request = options.LaneRequest(lane)
			for partyIndex, models := range presim.models {
				for playerIndex, model := range models {
					if model != nil {
						request.Raid.Parties[partyIndex].Players[playerIndex].HealingModel = googleProto.Clone(model).(*proto.HealingModel)
					}
				}
			}
			if presim.estimate != nil {
				request.SimOptions.HealthFightEstimate = googleProto.Clone(presim.estimate).(*proto.HealthFightEstimate)
			}
		}
		start := round * blockIterations
		request.SimOptions.Iterations = min(blockIterations, options.MaxIterations-start)
		request.SimOptions.RandomSeed = seed + int64(start)
		request.SimOptions.DebugFirstIteration = lane == 0 && round == 0 && request.SimOptions.DebugFirstIteration
		return runIterations(request, nil, false, abort, nil, report)
	}
	return rounds.Run(rounds.RunOptions[B]{
		LaneCount:       options.LaneCount,
		MaxRounds:       int32(rounds.CeilDiv(int64(options.MaxIterations), int64(blockIterations))),
		BlockIterations: blockIterations,
		Workers:         options.Workers,
		Rule:            options.Rule,
		Block:           block,
		OnProgress:      options.OnProgress,
		InitialTotal:    options.InitialTotal,
		Forecast:        options.Forecast,
		Signals:         options.Signals,
		InWasm:          IsRunningInWasm(),
	})
}

// The goroutines a native run sims its lanes on: one in wasm, where goroutines only add overhead and make the worker
// less responsive, and three in tests.
func SimWorkers(options *proto.SimOptions) int {
	if IsRunningInWasm() {
		return 1
	}
	return TernaryInt(options.IsTest, 3, runtime.NumCPU())
}

func roundDecideError(format string, args ...any) *proto.RoundDecideResult {
	return &proto.RoundDecideResult{Error: &proto.ErrorOutcome{Message: fmt.Sprintf(format, args...)}}
}

func roundBlockResult(block *proto.RoundBlock) *proto.RaidSimResult {
	return &proto.RaidSimResult{RaidMetrics: &proto.RaidMetrics{Parties: []*proto.PartyMetrics{{Players: []*proto.UnitMetrics{block.Player}}}}}
}

// Decides one round of a run the browser schedules, by the single sim's rule. The rule is rebuilt from the request and
// its state loaded on every call, so it decides each round as the rule the Go runner holds does. As in the Ledger, the
// first block of the round that holds an error, in live order, ends the run.
func RoundDecide(request *proto.RoundDecideRequest) (result *proto.RoundDecideResult) {
	defer func() {
		if err := recover(); err != nil {
			result = &proto.RoundDecideResult{Error: RecoveredError(err)}
		}
	}()
	rule := request.GetRule()
	if rule.GetSim() == nil || rule.GetWeights() != nil {
		return roundDecideError("A round decision needs exactly one rule: the single sim's.")
	}
	if rule.MaxIterations <= 0 {
		return roundDecideError(noIterations)
	}
	if decided := request.GetState().GetRounds(); request.Round != decided {
		return roundDecideError("Round %d is out of order: %d rounds are decided.", request.Round, decided)
	}
	if len(request.Live) == 0 {
		return roundDecideError("Round %d has no live lane.", request.Round)
	}
	if len(request.Blocks) != len(request.Live) {
		return roundDecideError("Round %d has %d blocks for %d live lanes.", request.Round, len(request.Blocks), len(request.Live))
	}
	for i, block := range request.Blocks {
		if block.Lane != request.Live[i] {
			return roundDecideError("Round %d's block %d is lane %d's, where lane %d is live.", request.Round, i, block.Lane, request.Live[i])
		}
		if block.Error != nil {
			return &proto.RoundDecideResult{Error: block.Error}
		}
		if block.Player == nil {
			return roundDecideError("Round %d's block of lane %d has no player.", request.Round, block.Lane)
		}
	}
	return decidePrecisionTarget(request)
}

func roundDecideResult(request *proto.RoundDecideRequest, state *proto.RoundState, decision rounds.Decision, precisionError float64) *proto.RoundDecideResult {
	state.Rounds = request.Round + 1
	return &proto.RoundDecideResult{State: state, Leave: decision.Leave, End: decision.End, ProjectedIterations: decision.ProjectedIterations, PrecisionError: precisionError}
}

func decidePrecisionTarget(request *proto.RoundDecideRequest) *proto.RoundDecideResult {
	rule := request.Rule
	if err := ValidateSimPrecision(rule.Sim); err != nil {
		return &proto.RoundDecideResult{Error: err}
	}
	if len(request.Live) > 1 {
		return roundDecideError("The single sim's rule decides one lane, where round %d has %d.", request.Round, len(request.Live))
	}
	precisionTarget := rounds.NewPrecisionTarget(rule.Sim, rule.MaxIterations)
	block := request.Blocks[0]
	if precisionTarget.MetricOf(block.Player).GetAggregatorData() == nil {
		return roundDecideError("Round %d's block of lane %d has no %v.", request.Round, block.Lane, rule.Sim.Metric)
	}

	precisionTarget.Load(request.State)
	decision := precisionTarget.Decide(request.Round, request.Live, []rounds.PrecisionTargetBlock{precisionTarget.Extract(block.Lane, roundBlockResult(block))})
	return roundDecideResult(request, precisionTarget.Save(), decision, precisionTarget.ErrorPct)
}
