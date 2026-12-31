package core

import (
	"fmt"
	"math"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
)

// Whether a sim runs Target ±: it has a precision. Batch reads it from its base request.
func IsPrecisionRun(options *proto.SimOptions) bool {
	return options.GetPrecision() != nil
}

// Why a precision cannot run: a target of 0 or below, or one that is not a number. Nil for one that can.
func ValidateSimPrecision(precision *proto.SimPrecision) *proto.ErrorOutcome {
	return validateTarget(precision.GetTargetErrorPct(), "run", "SimPrecision.target_error_pct")
}

func validateTarget(target float64, run, field string) *proto.ErrorOutcome {
	if !(target > 0) {
		return &proto.ErrorOutcome{Message: fmt.Sprintf(UserError+"A Target ± %s needs a %s above 0, not %v.", run, field, target)}
	}
	return nil
}

// A Target ± run's cap: Max thousand iterations, the unit the stat sweep's Max counts too. Without a Max, the
// request's iterations, where a request without the field carries its cap. With neither, the int32 range.
func simMaxIterations(options *proto.SimOptions) int32 {
	if multiplier := options.GetPrecision().GetMaxIterationMultiplier(); multiplier > 0 {
		return maxIterationsOf(multiplier, rounds.FloorIterations)
	}
	if iterations := options.GetIterations(); iterations > 0 {
		return iterations
	}
	return math.MaxInt32
}

// Max times unit iterations, within the int32 range. Without a Max, the int32 range.
func maxIterationsOf(multiplier int32, unit int64) int32 {
	if multiplier <= 0 {
		return math.MaxInt32
	}
	return int32(min(int64(multiplier)*unit, math.MaxInt32))
}

// Whether stat weights run Target ±: the request has a target.
func isStatWeightsPrecisionRun(request *proto.StatWeightsRequest) bool {
	return request.GetTarget() != nil
}

// Why a stat weights target cannot run: an ep_ci of 0 or below, or one that is not a number. Nil for no target or one
// that can.
func validateStatWeightsTarget(target *proto.StatWeightsTarget) *proto.ErrorOutcome {
	if target == nil {
		return nil
	}
	return validateTarget(target.EpCi, "stat weights run", "StatWeightsTarget.ep_ci")
}

// Whether a stat sweep runs Target ±: the request has a target.
func isStatSweepPrecisionRun(request *proto.StatSweepRequest) bool {
	return request.GetTarget() != nil
}

// Why a stat sweep target cannot run: a ci of 0 or below, or one that is not a number. Nil for no target or one that can.
func validateStatSweepTarget(target *proto.StatSweepTarget) *proto.ErrorOutcome {
	if target == nil {
		return nil
	}
	return validateTarget(target.Ci, "stat sweep", "StatSweepTarget.ci")
}
