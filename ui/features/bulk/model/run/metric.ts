import { resultMetricLabel } from '@features/results/model/sim_results';
import type { PrecisionMetric } from '@generated/proto/api';
import { BulkRankingMetrics } from '@generated/proto/ui';
import type { Player } from '@sim/player/player';
import { bulkState, patchBulkState, storeBulkRankingMetrics } from '@sim/settings/bulk_settings';
import { metricKeyOf, PRECISION_METRICS } from '@sim/settings/display_metrics';
import type { IndividualSimHost } from '@sim/sim_host';
import type { BulkMode, StatSweepMetric } from '@sim/state/sim_store';

import { setDropsMetric } from '../drops/settings';
import { BULK_MODE_FIELDS } from '../mode';

/** The flags `offeredRankingMetrics` reads. `healing` is the sim's own flag, without the tank's healing that shows with its threat. */
interface RankingMetricFlags {
	healing: boolean;
	threat: boolean;
	healingSpec: boolean;
	tankSpec: boolean;
}

const RANKING_METRICS: readonly StatSweepMetric[] = ['dps', 'hps', 'tps', 'dtps', 'tmi'];

/**
 * The metrics a batch may rank on, in the picker's order: DPS always, HPS for a healing spec with the healing metrics
 * shown, TPS with the threat metrics shown, and DTPS and TMI for a tank spec with the threat metrics shown.
 */
export const offeredRankingMetrics = ({ healing, threat, healingSpec, tankSpec }: RankingMetricFlags): StatSweepMetric[] =>
	RANKING_METRICS.filter(metric => {
		if (metric === 'dps') return true;
		if (metric === 'hps') return healingSpec && healing;
		return threat && (metric === 'tps' || tankSpec);
	});

/** The metric the picker shows and a run ranks on: the stored one while it is offered, else DPS. */
export const shownRankingMetric = (stored: PrecisionMetric, offered: readonly StatSweepMetric[]): StatSweepMetric => {
	const key = metricKeyOf(stored);
	return offered.includes(key) ? key : 'dps';
};

/** The offered metrics but the one the run ranked on. DPS is one only while the damage metrics are shown. */
export const otherMetricsOf = (ranked: PrecisionMetric, offered: readonly StatSweepMetric[], damage: boolean): PrecisionMetric[] =>
	offered
		.filter(metric => metric !== 'dps' || damage)
		.map(metric => PRECISION_METRICS[metric])
		.filter(metric => metric !== ranked);

/** The metric a run in `mode` ranks on now. A stored metric that is not offered ranks as DPS and stays stored. */
export const rankingMetricOf = ({ sim, player }: IndividualSimHost<any>, mode: BulkMode): PrecisionMetric => {
	const spec = player.getPlayerSpec();
	const offered = offeredRankingMetrics({
		healing: sim.getShowHealingMetrics(),
		threat: sim.getShowThreatMetrics(),
		healingSpec: spec.isHealingSpec,
		tankSpec: spec.isTankSpec,
	});
	return PRECISION_METRICS[shownRankingMetric(bulkState(player)[BULK_MODE_FIELDS[mode].metric], offered)];
};

export const setRankingMetric = (player: Player<any>, mode: BulkMode, metric: PrecisionMetric) => {
	if (mode === 'drops') return setDropsMetric(player, metric);
	patchBulkState(player, mode === 'builds' ? { buildsMetric: metric } : { gearMetric: metric });
	const { gearMetric, buildsMetric } = bulkState(player);
	storeBulkRankingMetrics(player, BulkRankingMetrics.create({ gear: gearMetric, builds: buildsMetric }));
};

export const metricLabel = (metric: PrecisionMetric): string => resultMetricLabel(metricKeyOf(metric));
