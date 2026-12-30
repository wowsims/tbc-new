import i18n from '@i18n/config';
import { usePlayer } from '@sim/context/SimHostContext';
import { ProgressTrackerDialog, type ProgressTrackerHandle } from '@ui-kit/ProgressTrackerDialog';
import { useEffect, useRef, useState } from 'react';

import { progressOf, subscribeProgress } from '../../model/progress_channel';
import { progressBarOf, progressStageOf } from '../../utils/format';
import { RunProgressMessage } from './RunProgressMessage';

const MESSAGE = <RunProgressMessage />;

export interface RunProgressDialogProps {
	onStop: () => void;
	stopping: boolean;
}

export const RunProgressDialog = ({ onStop, stopping }: RunProgressDialogProps) => {
	const player = usePlayer();
	const [stage, setStage] = useState(() => progressStageOf(progressOf(player)));
	const barRef = useRef<ProgressTrackerHandle>(null);

	useEffect(() => {
		const latest = progressOf(player);
		if (latest) {
			setStage(progressStageOf(latest));
			barRef.current?.setProgress(progressBarOf(latest));
		}
		return subscribeProgress(player, progress => {
			setStage(progressStageOf(progress));
			barRef.current?.setProgress(progressBarOf(progress));
		});
	}, [player]);

	return (
		<ProgressTrackerDialog
			open
			testId="upgrades-run-progress"
			title={i18n.t('upgrades_tab.run_progress.title', { ns: 'upgrades' })}
			state={{ stage, message: stopping ? i18n.t('upgrades_tab.status.stopping', { ns: 'upgrades' }) : MESSAGE }}
			hasProgressBar
			onCancel={onStop}
			ref={barRef}
		/>
	);
};
