import { usePlayer } from '@sim/context/SimHostContext';
import { useEffect, useState } from 'react';

import { progressOf, subscribeProgress } from '../model/progress_channel';
import type { RunProgressView } from '../model/run_progress';

export const useRunProgress = (): RunProgressView | null => {
	const player = usePlayer();
	const [progress, setProgress] = useState<RunProgressView | null>(() => progressOf(player));

	useEffect(() => {
		setProgress(progressOf(player));
		return subscribeProgress(player, setProgress);
	}, [player]);

	return progress;
};
