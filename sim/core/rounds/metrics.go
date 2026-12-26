package rounds

import "github.com/wowsims/tbc/sim/core/proto"

// A player's DPS, HPS, TPS, DTPS and TMI, the order every five-metric array of the rules keeps.
func Metrics(player *proto.UnitMetrics) [5]*proto.DistributionMetrics {
	return [5]*proto.DistributionMetrics{player.Dps, player.Hps, player.Threat, player.Dtps, player.Tmi}
}

// The metric's index in Metrics, or DPS for a metric it does not name.
func MetricIndex(metric proto.PrecisionMetric) int {
	switch metric {
	case proto.PrecisionMetric_PrecisionMetricHps:
		return 1
	case proto.PrecisionMetric_PrecisionMetricTps:
		return 2
	case proto.PrecisionMetric_PrecisionMetricDtps:
		return 3
	case proto.PrecisionMetric_PrecisionMetricTmi:
		return 4
	}
	return 0
}

// A block's per-iteration values of the first player's five metrics, in Metrics order.
type MetricValues [5][]float64

func MetricValuesOf(result *proto.RaidSimResult) MetricValues {
	var values MetricValues
	for i, metric := range Metrics(result.RaidMetrics.Parties[0].Players[0]) {
		values[i] = metric.AllValues
	}
	return values
}
