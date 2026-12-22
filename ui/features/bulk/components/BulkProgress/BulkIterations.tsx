import i18n from '@i18n/config';
import { usePlayer } from '@sim/context/SimHostContext';
import { useEffect, useState } from 'react';
import { Trans } from 'react-i18next';

import type { BulkProgress } from '../../model/run/progress';
import { bulkProgress, subscribeBulkProgress } from '../../model/run/run';

type BulkIterationsViewProps = Pick<BulkProgress, 'iterations' | 'precision'>;

/** Two lines high either way, so the dialog holds still when the ± replaces the iterations. */
export const BulkIterationsView = ({ iterations, precision }: BulkIterationsViewProps) => {
	if (!iterations) return null;
	return (
		<p className="mb-0 min-h-[2lh] text-center" data-testid="results-sim">
			{precision ?? (
				<Trans i18n={i18n} i18nKey="bulk_tab.progress.iterations_complete" values={{ completed: iterations.completed, total: iterations.total }} />
			)}
		</p>
	);
};

/** Subscribes to the run's own ticks, so a tick commits this leaf and never the dialog. */
export const BulkIterations = () => {
	const player = usePlayer();
	const [readout, setReadout] = useState<BulkIterationsViewProps>(() => ({
		iterations: bulkProgress(player)?.iterations,
		precision: bulkProgress(player)?.precision,
	}));

	useEffect(() => subscribeBulkProgress(player, ({ iterations, precision }: BulkProgress) => setReadout({ iterations, precision })), [player]);

	return <BulkIterationsView {...readout} />;
};
