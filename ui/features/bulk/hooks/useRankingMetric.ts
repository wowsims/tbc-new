import { usePlayer } from '@sim/context/SimHostContext';
import { useUiStore } from '@sim/hooks/useUiStore';
import type { BulkMode, StatSweepMetric } from '@sim/state/sim_store';
import { useMemo } from 'react';

import { BULK_MODE_FIELDS } from '../model/mode';
import { offeredRankingMetrics, shownRankingMetric } from '../model/run/metric';
import { useBulkMode } from './useBulkMode';
import { useBulkState } from './useBulkState';

/** The metrics the run mode offers and the one its run ranks on, as `rankingMetricOf` reads them. */
export const useRankingMetric = (): { runMode: BulkMode; offered: StatSweepMetric[]; shown: StatSweepMetric } => {
	const { runMode } = useBulkMode();
	const spec = usePlayer().getPlayerSpec();
	const healing = useUiStore('showHealingMetrics');
	const threat = useUiStore('showThreatMetrics');
	const stored = useBulkState(slice => slice[BULK_MODE_FIELDS[runMode].metric]);
	const offered = useMemo(
		() => offeredRankingMetrics({ healing, threat, healingSpec: spec.isHealingSpec, tankSpec: spec.isTankSpec }),
		[healing, threat, spec],
	);
	return { runMode, offered, shown: shownRankingMetric(stored, offered) };
};
