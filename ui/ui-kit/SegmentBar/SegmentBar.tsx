import clsx from 'clsx';
import type { ReactNode } from 'react';

export type SegmentTone = 'warning' | 'danger';

export interface SegmentBarSegment {
	/** Percent of the bar's width. */
	left: number;
	width: number;
	tone: SegmentTone;
	/** Gives the segment an entry in the legend, in segment order. */
	label?: ReactNode;
}

export interface SegmentBarTick {
	/** Percent of the bar's width. */
	left: number;
	label: ReactNode;
}

export interface SegmentBarProps {
	/** Sits above the bar's left end, across from the legend: the length the bar stands for, say. */
	summary?: ReactNode;
	segments: ReadonlyArray<SegmentBarSegment>;
	ticks: ReadonlyArray<SegmentBarTick>;
	testId?: string;
}

const TONE_CLASSES: Record<SegmentTone, string> = {
	warning: 'bg-warning/75',
	danger: 'bg-danger/85',
};

// The first tick label starts at its mark and the last ends at it, so neither runs past the bar's ends.
const tickAlign = (index: number, count: number) => index > 0 && (index === count - 1 ? '-translate-x-full' : '-translate-x-1/2');

export const SegmentBar = ({ summary, segments, ticks, testId = 'segment-bar' }: SegmentBarProps) => {
	const legend = segments.filter(segment => segment.label !== undefined);
	return (
		<div data-testid={testId} className="text-2xs text-muted tabular-nums">
			{(summary !== undefined || legend.length > 0) && (
				<div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
					<span>{summary}</span>
					{legend.length > 0 && (
						<span className="flex flex-wrap items-center gap-x-2 gap-y-1">
							{legend.map((segment, index) => (
								<span key={index} className="flex items-center gap-1">
									<span className={clsx('inline-block size-2', TONE_CLASSES[segment.tone])} />
									{segment.label}
								</span>
							))}
						</span>
					)}
				</div>
			)}
			<div className="relative h-2 overflow-hidden rounded-xs bg-surface">
				{segments.map(({ left, width, tone }, index) => (
					<div key={index} className={clsx('absolute inset-y-0', TONE_CLASSES[tone])} style={{ left: `${left}%`, width: `${width}%` }} />
				))}
			</div>
			<div className="relative mt-1 h-4">
				{ticks.map((tick, index) => (
					<span key={index} className={clsx('absolute top-0', tickAlign(index, ticks.length))} style={{ left: `${tick.left}%` }}>
						{tick.label}
					</span>
				))}
			</div>
		</div>
	);
};
