import type { PrecisionMetric } from '@generated/proto/api';
import { useUiStore } from '@sim/hooks/useUiStore';
import { useMemo } from 'react';

import { otherMetricsOf } from '../model/run/metric';
import { useRankingMetric } from './useRankingMetric';

/** The metrics the shown results list beside the run's `ranked` one (`otherMetricsOf`). Builds lists none. */
export const useOtherMetrics = (ranked: PrecisionMetric | undefined): PrecisionMetric[] => {
	const { runMode, offered } = useRankingMetric();
	const damage = useUiStore('showDamageMetrics');
	return useMemo(() => (ranked === undefined || runMode === 'builds' ? [] : otherMetricsOf(ranked, offered, damage)), [ranked, runMode, offered, damage]);
};
