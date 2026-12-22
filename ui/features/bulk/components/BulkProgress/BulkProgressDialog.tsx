import i18n from '@i18n/config';
import { useSimHost } from '@sim/context/SimHostContext';
import { bulkState } from '@sim/settings/bulk_settings';
import type { ProgressTrackerHandle } from '@ui-kit/ProgressTrackerDialog';
import { ProgressTrackerDialog, TimeLeft } from '@ui-kit/ProgressTrackerDialog';
import { useEffect, useRef, useState } from 'react';

import { bulkRunMode } from '../../model/mode';
import { batchSecondsRemaining } from '../../model/run/progress';
import { bulkProgress, cancelBulkBatch, subscribeBulkProgress } from '../../model/run/run';
import { BulkIterations } from './BulkIterations';
import { type BulkProgressStepsHandle, HandleBulkProgressSteps } from './BulkProgressSteps';
import { type DropsProgressStepsHandle, HandleDropsProgressSteps } from './DropsProgressSteps';

/** One element, so an iterations tick commits only the leaf. */
const ITERATIONS = <BulkIterations />;

/** Mounted only while a batch is in flight, the way the reforge tracker is: at rest there is nothing here. */
export const BulkProgressDialog = () => {
	const host = useSimHost();

	const [state, setState] = useState({ stage: 'preparing', hasIterations: false });
	// The run emits its first progress before it is marked running, so the encounter list is complete at mount.
	const [rows] = useState(() => bulkProgress(host.player)?.steps.rows ?? []);
	const [dropsPhases] = useState(() => bulkProgress(host.player)?.steps.drops?.phases ?? []);
	// The mode the run started in. A Drops run lists its phases instead, and its bar keeps its own iterations and time left.
	const [mode] = useState(() => bulkRunMode(host.sim.getShowPowerTools(), bulkState(host.player).mode));
	const stepTable = mode !== 'drops' && rows.length > 1;
	const barRef = useRef<ProgressTrackerHandle>(null);
	const stepsRef = useRef<BulkProgressStepsHandle>(null);
	const dropsStepsRef = useRef<DropsProgressStepsHandle>(null);
	const secondsRemaining = () => {
		const steps = bulkProgress(host.player)?.steps;
		return steps && batchSecondsRemaining(steps);
	};

	useEffect(
		() =>
			subscribeBulkProgress(host.player, progress => {
				const hasIterations = !stepTable && !!progress.iterations;
				setState(previous =>
					previous.stage === progress.stage && previous.hasIterations === hasIterations ? previous : { stage: progress.stage, hasIterations },
				);
				// A batch of one step, which a Gear-mode batch always is, has no finished step to estimate from, so its bar
				// shows the stage's own time left, as a Drops run's does. A step table's batch shows its estimate beside the
				// elapsed time.
				barRef.current?.setProgress({
					title: progress.title,
					current: progress.current,
					total: progress.total,
					readout: progress.readout,
					secondsRemaining: stepTable ? undefined : (progress.secondsRemaining ?? null),
				});
				stepsRef.current?.setSteps(progress.steps);
				if (progress.steps.drops) dropsStepsRef.current?.setSteps(progress.steps.drops);
			}),
		[host, stepTable],
	);

	return (
		<ProgressTrackerDialog
			open
			testId="bulk-sim-progress-tracker"
			title={i18n.t(`bulk_tab.progress.titles.${mode}`)}
			state={{ stage: state.stage, message: state.hasIterations ? ITERATIONS : undefined }}
			hasProgressBar
			belowBar={
				stepTable ? (
					<HandleBulkProgressSteps ref={stepsRef} rows={rows} />
				) : (
					dropsPhases.length > 1 && <HandleDropsProgressSteps ref={dropsStepsRef} phases={dropsPhases} />
				)
			}
			afterElapsed={<TimeLeft secondsRemaining={secondsRemaining} />}
			onCancel={() => void cancelBulkBatch(host)}
			ref={barRef}
		/>
	);
};
