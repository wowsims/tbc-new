import { useSim } from '@sim/context/SimHostContext';
import { useDisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import { useMemo } from 'react';

import { useSimResult } from '../../hooks/useSimResult';
import { showsOutOfMana, toplineResultMetrics } from '../../model/topline_metrics';
import { ResultMetricList } from '../ResultMetricList';

export const ToplineResults = () => {
	const resultData = useSimResult();
	const displayMetrics = useDisplayMetrics(useSim());

	const metrics = useMemo(() => {
		if (!resultData) return null;
		const { result, filter } = resultData;

		return toplineResultMetrics(result, filter, { showOutOfMana: showsOutOfMana(result, filter), displayMetrics });
	}, [resultData, displayMetrics]);

	return (
		<div data-testid="topline-results-root" className="pb-6">
			{metrics && <ResultMetricList metrics={metrics} layout="row" />}
		</div>
	);
};
