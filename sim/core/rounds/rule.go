package rounds

import "github.com/wowsims/tbc/sim/core/proto"

const (
	BlockIterations = 100
	FloorIterations = 1000 // Below it the single sim and a stat sweep's lanes stop only at their cap; a sweep looks for its capped step at it and counts Max in it.
	Z95             = 1.96
	Z90             = 1.645
	Z50             = 0.674
	// The iterations the blocks of a single sim must have reported before their spread forecasts its total, ahead of
	// the first decided round: a total forecast too low is shown, and the bar then holds until the run catches up.
	ForecastFloorIterations = 200
)

const DefaultTargetErrorPct = 0.1 // The UI's default Target ±, and Batch's tie margin in a run with a count.

type Decision struct {
	Leave               []int32 // Lanes that take no block after this round, ascending.
	End                 bool    // No lane takes another block.
	ProjectedIterations int64   // The iterations the run is expected to reach, every lane together. Sizes the progress bar, and a one-lane run counts only the blocks that start below it; 0 counts every block.
}

type Rule[B any] interface {
	// What the rule keeps of one lane's block. Called as the block arrives, in any order, and never for a block that
	// holds an error.
	Extract(lane int32, result *proto.RaidSimResult) B
	// Folds round `round`: blocks holds block `round` of every lane in live, in the same ascending order.
	Decide(round int32, live []int32, blocks []B) Decision
}
