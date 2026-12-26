package rounds

import "github.com/wowsims/tbc/sim/core/proto"

// The single sim's rule for a fixed count: every block up to the count, combined in block order.
type Fixed struct {
	count           int32
	blockIterations int32
	Combine         func(*proto.RaidSimResult) // Hears every block of the decided rounds, in block order.
}

func NewFixed(count, blockIterations int32) *Fixed {
	return &Fixed{count: count, blockIterations: blockIterations}
}

func (f *Fixed) Extract(_ int32, result *proto.RaidSimResult) *proto.RaidSimResult {
	return result
}

func (f *Fixed) Decide(round int32, _ []int32, blocks []*proto.RaidSimResult) Decision {
	f.Combine(blocks[0])
	if int64(round+1)*int64(f.blockIterations) >= int64(f.count) {
		return Decision{End: true}
	}
	return Decision{ProjectedIterations: int64(f.count)}
}
