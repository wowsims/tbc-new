package core

import (
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	"github.com/wowsims/tbc/sim/core/simsignals"
	googleProto "google.golang.org/protobuf/proto"
)

// The lanes of one stat's sweep, each the base request with its step's bonus stats and every iteration's values kept,
// and the rule they run by. With a target a lane runs at least FloorIterations and at most Max times it, or the int32
// range without a Max. Without a target every lane runs the base request's count.
func buildStatSweepRequests(request *proto.StatSweepRequest) (*proto.StatSweepRequestsData, *proto.ErrorOutcome) {
	if err := validateStatSweepTarget(request.Target); err != nil {
		return nil, err
	}
	lanes := int32(len(request.BonusStats))
	parties := request.BaseRequest.GetRaid().GetParties()
	if request.BaseRequest.GetSimOptions() == nil || len(parties) == 0 || len(parties[0].GetPlayers()) == 0 || lanes == 0 {
		return nil, &proto.ErrorOutcome{Message: "A stat sweep needs a request with a player and at least one step."}
	}
	if request.UpwardLanes <= 0 || request.UpwardLanes > lanes {
		return nil, &proto.ErrorOutcome{Message: "A stat sweep's upward steps start with change 0 and are among its steps."}
	}
	maxIterations := request.BaseRequest.SimOptions.Iterations
	precision := &proto.StatSweepRule{Metric: request.Metric, Lanes: lanes, UpwardLanes: request.UpwardLanes}
	if isStatSweepPrecisionRun(request) {
		target := request.Target
		precision.TargetCi = target.Ci
		maxIterations = maxIterationsOf(target.MaxIterationMultiplier, rounds.FloorIterations)
	}
	data := &proto.StatSweepRequestsData{Rule: &proto.RoundRule{MaxIterations: maxIterations, Sweep: precision}}
	for _, bonusStats := range request.BonusStats {
		lane := googleProto.Clone(request.BaseRequest).(*proto.RaidSimRequest)
		lane.SimOptions.SaveAllValues = true
		lane.SimOptions.Precision = nil
		lane.Raid.Parties[0].Players[0].BonusStats = bonusStats
		data.Lanes = append(data.Lanes, lane)
	}
	return data, nil
}

// Runs one stat's steps as lanes of one run and returns every lane's result, the lanes that left before an abort or a
// failure included. Each progress message carries the lanes that have left so far.
func runStatSweep(request *proto.StatSweepRequest, progress chan *proto.ProgressMetrics, signals simsignals.Signals) *proto.StatSweepResult {
	data, err := buildStatSweepRequests(request)
	if err != nil {
		return &proto.StatSweepResult{Error: err}
	}
	rule := rounds.NewSweep(data.Rule)
	err = runRequestsAsLanes(data.Lanes, data.Rule.MaxIterations, request.BaseRequest.SimOptions, rule, rule.IsPrecisionRun(), progress, func(message *proto.ProgressMetrics) {
		message.SweepLanes, message.PrecisionError, message.PrecisionTarget = rule.Result(), rule.ErrorCi, data.Rule.Sweep.TargetCi
	}, signals)
	result := rule.Result()
	result.Error = err
	return result
}
