package rounds

import (
	"math"

	"github.com/wowsims/tbc/sim/core/proto"
)

// Every product that feeds a sum is wrapped in float64(...), which Go defines as a rounding point, so no platform
// fuses it into a multiply-add and native and wasm fold the same values to the same bits.
type Sums struct {
	N     int32
	Sum   float64
	SumSq float64
}

func (s *Sums) Add(v float64) {
	s.N++
	s.Sum += v
	s.SumSq += float64(v * v)
}

func (s *Sums) AddDifferences(values, base []float64) {
	for i, value := range values {
		s.Add(value - base[i])
	}
}

func (s Sums) Mean() float64 {
	return s.Sum / float64(s.N)
}

// Not floored at 0, so a sample's stdev keeps a plain sim's bits.
func (s Sums) Variance() float64 {
	mean := s.Mean()
	return s.SumSq/float64(s.N) - float64(mean*mean)
}

func (s Sums) Stdev() float64 {
	return math.Sqrt(math.Max(0, s.Variance()))
}

func (s Sums) HalfWidth(z float64) float64 {
	return HalfWidth(z, s.Stdev(), float64(s.N))
}

func HalfWidth(z, sd, n float64) float64 {
	return z * sd / math.Sqrt(n)
}

func CeilDiv(a, b int64) int64 {
	return (a + b - 1) / b
}

func WholeBlocks(x float64) float64 {
	return math.Ceil(x/BlockIterations) * BlockIterations
}

func (s Sums) Proto() *proto.MetricSums {
	return &proto.MetricSums{N: s.N, Sum: s.Sum, SumSq: s.SumSq}
}

// A finished run's metric as sums, or empty for a metric that is not there.
func SumsOfMetric(metric *proto.DistributionMetrics) Sums {
	n := metric.GetAggregatorData().GetN()
	return Sums{N: n, Sum: float64(metric.GetAvg() * float64(n)), SumSq: metric.GetAggregatorData().GetSumSq()}
}

func SumsOf(p *proto.MetricSums) Sums {
	return Sums{N: p.GetN(), Sum: p.GetSum(), SumSq: p.GetSumSq()}
}
