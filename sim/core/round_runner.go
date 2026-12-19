package core

import (
	"fmt"
	"math"
	"runtime"
	"slices"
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

// The iteration counts a progress message of a run of many lanes carries as int32. Before its first round is decided a
// Target ± run's total is its cap, the int32 range without a Max, so it reports its count with no total. Past the int32
// range both counts scale by one factor, which a run of up to MaxInt32 iterations per lane reaches over two lanes.
func progressCounts(p rounds.Progress, beforeFirstDecision bool) (int32, int32) {
	if beforeFirstDecision {
		return int32(min(p.Completed, math.MaxInt32)), 0
	}
	if p.Total <= math.MaxInt32 {
		return int32(p.Completed), int32(p.Total)
	}
	return int32(float64(p.Completed) * math.MaxInt32 / float64(p.Total)), math.MaxInt32
}

// Runs the requests as lanes of one run on the rule, each lane's request a clone. A progress message carries the
// counts, a precision run's before its first decision with no total, and what describe adds.
func runRequestsAsLanes[B any](lanes []*proto.RaidSimRequest, maxIterations int32, options *proto.SimOptions, rule rounds.Rule[B], isPrecisionRun bool,
	progress chan *proto.ProgressMetrics, describe func(*proto.ProgressMetrics), signals simsignals.Signals) *proto.ErrorOutcome {
	var onProgress func(rounds.Progress)
	if progress != nil {
		onProgress = func(p rounds.Progress) {
			completed, total := progressCounts(p, isPrecisionRun && p.DecidedRounds == 0)
			message := &proto.ProgressMetrics{TotalIterations: total, CompletedIterations: completed, CompletedSims: p.LanesDone, TotalSims: p.Lanes}
			describe(message)
			progress <- message
		}
	}
	return RunLanes(RunLanesOptions[B]{
		LaneCount:     int32(len(lanes)),
		LaneRequest:   func(lane int32) *proto.RaidSimRequest { return googleProto.Clone(lanes[lane]).(*proto.RaidSimRequest) },
		MaxIterations: maxIterations,
		Workers:       SimWorkers(options),
		Rule:          rule,
		OnProgress:    onProgress,
		InitialTotal:  int64(len(lanes)) * int64(maxIterations), // Every lane at the cap, the most the run can reach.
		Signals:       signals,
	})
}

func roundDecideError(format string, args ...any) *proto.RoundDecideResult {
	return &proto.RoundDecideResult{Error: &proto.ErrorOutcome{Message: fmt.Sprintf(format, args...)}}
}

func roundBlockResult(block *proto.RoundBlock) *proto.RaidSimResult {
	return &proto.RaidSimResult{RaidMetrics: &proto.RaidMetrics{Parties: []*proto.PartyMetrics{{Players: []*proto.UnitMetrics{block.Player}}}}}
}

// Decides one round of a run the browser schedules, by the single sim's rule, the stat weights rule or the stat sweep
// rule, whichever the request names. The rule is rebuilt from the request and its state loaded on every call, so it
// decides each round as the rule the Go runner holds does. As in the Ledger, the first block of the round that holds an
// error, in live order, ends the run.
func RoundDecide(request *proto.RoundDecideRequest) (result *proto.RoundDecideResult) {
	defer func() {
		if err := recover(); err != nil {
			result = &proto.RoundDecideResult{Error: RecoveredError(err)}
		}
	}()
	rule := request.GetRule()
	named := 0
	for _, set := range []bool{rule.GetSim() != nil, rule.GetWeights() != nil, rule.GetSweep() != nil} {
		if set {
			named++
		}
	}
	if named != 1 {
		return roundDecideError("A round decision needs exactly one rule: single sim, stat weights or stat sweep.")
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
	if rule.Sim != nil {
		return decidePrecisionTarget(request)
	}
	if rule.Sweep != nil {
		return decideSweep(request)
	}
	return decideStatWeights(request)
}

func roundDecideResult(request *proto.RoundDecideRequest, state *proto.RoundState, decision rounds.Decision, precisionError float64) *proto.RoundDecideResult {
	state.Rounds = request.Round + 1
	return &proto.RoundDecideResult{State: state, Leave: decision.Leave, End: decision.End, ProjectedIterations: decision.ProjectedIterations, PrecisionError: precisionError}
}

// A round's live lanes are the lanes the state has not seen leave, ascending, and every block holds the round's
// iterations in each of the five metrics.
func decideSweep(request *proto.RoundDecideRequest) *proto.RoundDecideResult {
	precision := request.Rule.Sweep
	if precision.Lanes <= 0 || precision.UpwardLanes <= 0 || precision.UpwardLanes > precision.Lanes {
		return roundDecideError("The stat sweep rule has %d upward lanes of %d.", precision.UpwardLanes, precision.Lanes)
	}
	// 0 is the rule without a target, which buildStatSweepRequests writes for a request without one.
	if !(precision.TargetCi >= 0) {
		return roundDecideError("The stat sweep rule's StatSweepRule.target_ci is %v, where a target is above 0.", precision.TargetCi)
	}
	rule := rounds.NewSweep(request.Rule)
	if saved := int32(len(request.GetState().GetSweepLanes())); (request.Round > 0 || saved > 0) && saved != precision.Lanes {
		return roundDecideError("The state holds %d lanes, where the rule has %d.", saved, precision.Lanes)
	}
	for lane, saved := range request.GetState().GetSweepLanes() {
		if len(saved.GetMetrics()) != 5 {
			return roundDecideError("The state's lane %d holds %d metrics, where the rule folds 5.", lane, len(saved.GetMetrics()))
		}
	}
	rule.Load(request.State)
	if err := validateRoundLanes(request, rule.Live()); err != nil {
		return err
	}

	iterations := min(int64(rounds.BlockIterations), int64(request.Rule.MaxIterations)-int64(request.Round)*rounds.BlockIterations)
	blocks, err := extractRoundBlocks(request, rule.Extract, func(values rounds.MetricValues) rounds.MetricValues { return values }, iterations,
		"Round %d's block of lane %d holds %d values in a metric, where the round runs %d.")
	if err != nil {
		return err
	}

	decision := rule.Decide(request.Round, request.Live, blocks)
	result := roundDecideResult(request, rule.Save(), decision, rule.ErrorCi)
	result.Sweep = rule.Result()
	return result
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

func validateRoundLanes(request *proto.RoundDecideRequest, live []int32) *proto.RoundDecideResult {
	if !slices.Equal(request.Live, live) {
		return roundDecideError("Round %d decides lanes %v, where lanes %v are live.", request.Round, request.Live, live)
	}
	return nil
}

// The round's blocks as the rule extracts them, each with all five metrics and `iterations` values in every one. A
// count that differs fails with countError, formatted with the round, the lane, the count and `iterations`.
func extractRoundBlocks[B any](request *proto.RoundDecideRequest, extract func(int32, *proto.RaidSimResult) B, valuesOf func(B) rounds.MetricValues, iterations int64, countError string) ([]B, *proto.RoundDecideResult) {
	blocks := make([]B, len(request.Blocks))
	for i, block := range request.Blocks {
		if metrics := rounds.Metrics(block.Player); slices.Contains(metrics[:], nil) {
			return nil, roundDecideError("Round %d's block of lane %d lacks one of the five metrics.", request.Round, block.Lane)
		}
		blocks[i] = extract(block.Lane, roundBlockResult(block))
		for _, values := range valuesOf(blocks[i]) {
			if int64(len(values)) != iterations {
				return nil, roundDecideError(countError, request.Round, block.Lane, len(values), iterations)
			}
		}
	}
	return blocks, nil
}

// A round's live lanes are lane 0 and the lanes of every stat not done, ascending, as both runners send them, and
// every block of a round holds as many iterations as the baseline's in each of the five metrics. The round that ends
// the run also carries the weights' inputs.
func decideStatWeights(request *proto.RoundDecideRequest) *proto.RoundDecideResult {
	if slices.Contains(request.Rule.Weights.Stats, nil) {
		return roundDecideError("The stat weights rule names a stat with no data.")
	}
	if err := validateStatWeightsTarget(request.Rule.Weights.Target); err != nil {
		return &proto.RoundDecideResult{Error: err}
	}
	rule := newStatWeightRule(request.Rule)
	if request.Round > 0 && len(request.State.WeightLanes) != len(rule.lanes) {
		return roundDecideError("The state holds %d lanes, where the rule has %d.", len(request.State.WeightLanes), len(rule.lanes))
	}
	for _, stat := range request.GetState().GetDoneStats() {
		if stat < 0 || int(stat) >= len(rule.done) {
			return roundDecideError("The state names stat %d as done, where the rule has %d stats.", stat, len(rule.done))
		}
	}
	for _, metric := range request.GetState().GetDroppedMetrics() {
		if !slices.Contains(rule.metrics, metric) {
			return roundDecideError("The state names metric %v as dropped, where the target has %v.", metric, rule.metrics)
		}
	}
	rule.Load(request.State)
	live := []int32{0}
	for stat, lanes := range rule.statLanes {
		if !rule.done[stat] {
			live = append(live, lanes...)
		}
	}
	if err := validateRoundLanes(request, live); err != nil {
		return err
	}

	iterations := len(request.Blocks[0].Player.GetDps().GetAllValues())
	if iterations == 0 {
		return roundDecideError("Round %d's block of the baseline has no iterations.", request.Round)
	}
	blocks, err := extractRoundBlocks(request, rule.Extract, func(block statWeightBlock) rounds.MetricValues { return block.values }, int64(iterations),
		"Round %d's block of lane %d holds %d values in a metric, where the baseline's holds %d.")
	if err != nil {
		return err
	}

	decision := rule.Decide(request.Round, request.Live, blocks)
	result := roundDecideResult(request, rule.Save(), decision, rule.errorCi)
	result.WeightStats = rule.statProgress
	if decision.End {
		result.WeightsCalc = rule.calc()
	}
	return result
}
