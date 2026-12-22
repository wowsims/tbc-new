import { PrecisionMetric } from '@generated/proto/api';

import type { Sim } from '../sim';
import type { StatSweepMetric } from '../state/sim_store';

export interface DisplayMetrics {
	damage: boolean;
	threat: boolean;
	healing: boolean;
}

/** The three metric columns the results tables and the shell root agree on. */
export const displayMetricsOf = (sim: Sim): DisplayMetrics => ({
	damage: sim.getShowDamageMetrics(),
	healing: sim.getShowHealingMetrics(),
	threat: sim.getShowThreatMetrics(),
});

export const PRECISION_METRICS: Record<StatSweepMetric, PrecisionMetric> = {
	dps: PrecisionMetric.PrecisionMetricDps,
	hps: PrecisionMetric.PrecisionMetricHps,
	tps: PrecisionMetric.PrecisionMetricTps,
	dtps: PrecisionMetric.PrecisionMetricDtps,
	tmi: PrecisionMetric.PrecisionMetricTmi,
};

/** The metric's key in `PRECISION_METRICS`, DPS for one it does not name. */
export const metricKeyOf = (metric: PrecisionMetric): StatSweepMetric =>
	(Object.keys(PRECISION_METRICS) as StatSweepMetric[]).find(key => PRECISION_METRICS[key] === metric) ?? 'dps';
