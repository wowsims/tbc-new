import { useRunProgress } from '../../hooks/useRunProgress';
import { progressLabel, progressStageOf, timeLeftText } from '../../utils/format';

export const RunProgressMessage = () => {
	const progress = useRunProgress();
	const timeLeft = progress ? timeLeftText(progress) : undefined;

	return (
		<>
			<div>{progressLabel(progressStageOf(progress))}</div>
			{timeLeft && <div data-testid="upgrades-run-time-left">{timeLeft}</div>}
		</>
	);
};
