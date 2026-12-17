package rounds

import (
	"math/rand/v2"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

func TestSumsAddIsBlocksOfOne(t *testing.T) {
	rng := rand.New(rand.NewPCG(3, 4))
	var byValue, byBlock Sums
	for range 1000 {
		v := rng.NormFloat64() * 1e3
		byValue.Add(v)
		byBlock = byBlock.merge(SumsOfMetric(&proto.DistributionMetrics{Avg: v, AggregatorData: &proto.AggregatorData{N: 1, SumSq: v * v}}))
	}
	if byValue != byBlock {
		t.Fatalf("Add gives %+v, the sums of one-value blocks %+v", byValue, byBlock)
	}
}
