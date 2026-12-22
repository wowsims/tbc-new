import { Progress } from '@base-ui/react/progress';
import i18n from '@i18n/config';
import { formatDurationSeconds } from '@sim/utils/format';
import { type Ref, useImperativeHandle, useState } from 'react';

import { MeasuredProgressBar, type MeasuredProgressBarProps } from './MeasuredProgressBar';
import type { ProgressTrackerHandle, ProgressTrackerProgress } from './types';

interface HandleBarProps {
	running: boolean;
	ref?: Ref<ProgressTrackerHandle>;
}

/** One shared object, so resetting an already-unmeasured bar bails out instead of committing. */
const UNMEASURED: ProgressTrackerProgress = {};

/** `setProgress` is called from a worker progress callback, so it stays out of the store: a tick renders this leaf, never the dialog. */
const HandleBar = ({ running, ref }: HandleBarProps) => {
	const [{ title, current, total, readout, secondsRemaining }, setProgress] = useState<ProgressTrackerProgress>(UNMEASURED);
	// Cleared while rendering, not in an effect: an effect runs after the ref attaches, so it would wipe a push made as the handle attaches.
	const [wasRunning, setWasRunning] = useState(running);
	if (running !== wasRunning) {
		setWasRunning(running);
		if (running) setProgress(UNMEASURED);
	}

	useImperativeHandle(ref, () => ({ setProgress }), [setProgress]);

	const measured = current !== undefined && total !== undefined;
	const rounded = measured ? Math.ceil(current) : null;

	return (
		<div className="ui-progress">
			{title && (
				<div className="mb-2" data-testid="progress-tracker-modal-progress-title">
					{title}
				</div>
			)}
			<Progress.Root value={rounded} max={total}>
				<Progress.Track className="ui-progress-track">
					<Progress.Indicator className="ui-progress-indicator" data-testid="progress-tracker-bar-indicator" />
				</Progress.Track>
			</Progress.Root>
			{(measured || readout) && (
				<div className="text-right text-xs text-border" data-testid="progress-tracker-modal-progress-text">
					{readout ?? `${rounded}/${total}`}
				</div>
			)}
			{secondsRemaining !== undefined && (
				<div className="mt-2 tabular-nums" data-testid="progress-tracker-time-remaining">
					{secondsRemaining === null
						? '\u00a0'
						: i18n.t('sidebar.results.progress.time_remaining', { time: formatDurationSeconds(secondsRemaining) })}
				</div>
			)}
		</div>
	);
};

/** Without `ref` the caller measures: `progress`, `label`, `variant` or `pulse` draw what it says. With one, the handle pushes. */
export type ProgressTrackerBarProps = HandleBarProps | MeasuredProgressBarProps;

const MEASURED_PROPS = ['progress', 'label', 'variant', 'pulse', 'readout', 'secondsRemaining', 'title'];

export const ProgressTrackerBar = (props: ProgressTrackerBarProps) =>
	MEASURED_PROPS.some(key => key in props) ? <MeasuredProgressBar {...(props as MeasuredProgressBarProps)} /> : <HandleBar {...(props as HandleBarProps)} />;
