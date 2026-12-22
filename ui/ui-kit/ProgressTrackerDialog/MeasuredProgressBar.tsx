import { Progress } from '@base-ui/react/progress';
import i18n from '@i18n/config';
import { formatDurationSeconds } from '@sim/utils/format';
import type { ClassValue } from 'clsx';
import clsx from 'clsx';
import { useState } from 'react';

export interface MeasuredProgressBarProps {
	/** While `false` the bar shows nothing measured, whatever else it is given. */
	running: boolean;
	/** Fraction done, 0 to 1. Omit while nothing is measured: the track stays and the fill hides. */
	progress?: number;
	/** The track pulses while the bar runs with no `progress`: work that has no fraction yet. */
	pulse?: boolean;
	/** `line` is the same bar as a full-width hairline, which can lie over a row's 1px separator: a row's own progress. */
	variant?: 'bar' | 'line';
	label?: string;
	title?: string;
	readout?: string;
	/**
	 * The time left, on a line under the bar. Null holds that line empty until there is an estimate. Omit for no
	 * line.
	 */
	secondsRemaining?: number | null;
	className?: ClassValue;
	testId?: string;
}

export const MeasuredProgressBar = ({
	running,
	progress,
	pulse,
	variant = 'bar',
	label,
	title,
	readout,
	secondsRemaining,
	className,
	testId = 'progress-tracker-bar',
}: MeasuredProgressBarProps) => {
	// Only a rising fill glides. One that falls, as a new stage or a raised total sets it, jumps.
	const [fill, setFill] = useState({ progress, falls: false });
	if (fill.progress !== progress) setFill({ progress, falls: (progress ?? 0) < (fill.progress ?? 0) });

	return (
		<div
			className={clsx('ui-progress', className)}
			data-variant={variant === 'line' ? variant : undefined}
			data-pulse={(pulse && running && progress === undefined) || undefined}
			data-testid={testId}>
			{running && title && (
				<div className="mb-2 self-center whitespace-nowrap" data-testid="progress-tracker-modal-progress-title">
					{title}
				</div>
			)}
			<Progress.Root value={running ? (progress ?? null) : null} max={1} aria-label={label}>
				<Progress.Track className="ui-progress-track">
					<Progress.Indicator className="ui-progress-indicator" data-falls={fill.falls || undefined} data-testid="progress-tracker-bar-indicator" />
				</Progress.Track>
			</Progress.Root>
			{running && readout && (
				<div className="text-right text-xs text-gray-400 tabular-nums" data-testid="progress-tracker-modal-progress-text">
					{readout}
				</div>
			)}
			{running && secondsRemaining !== undefined && (
				<div className="mt-2 tabular-nums" data-testid="progress-tracker-time-remaining">
					{secondsRemaining === null ? ' ' : i18n.t('sidebar.results.progress.time_remaining', { time: formatDurationSeconds(secondsRemaining) })}
				</div>
			)}
		</div>
	);
};
