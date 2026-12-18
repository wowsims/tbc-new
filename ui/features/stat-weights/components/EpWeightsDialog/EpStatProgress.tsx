import { Progress } from '@base-ui/react/progress';
import type { StatWeightsStatProgress } from '@generated/proto/api';
import i18n from '@i18n/config';
import { Icon } from '@ui-kit/Icon';
import { Spinner } from '@ui-kit/Spinner';
import { type Ref, useImperativeHandle, useState } from 'react';

interface EpStatProgressRow {
	/** Go's index of the stat, which keys the row. */
	unitStat: number;
	name: string;
	done: boolean;
	/** How far the stat is toward leaving the run, 0 to 1. */
	progress: number;
}

interface EpStatProgressProps {
	rows: readonly EpStatProgressRow[];
}

/**
 * A run's stats, which all run in the same rounds: through the count, in step. A row shows a spinner while its stat runs,
 * a mark once it is done, and its own progress as a thin bar.
 */
export const EpStatProgress = ({ rows }: EpStatProgressProps) =>
	rows.length ? (
		<ul className="flex w-full max-w-62.5 flex-col gap-1 self-center text-left text-xs" data-testid="ep-stat-progress">
			{rows.map(({ unitStat, name, done, progress }) => (
				<li key={unitStat} className="flex items-center gap-2" data-state={done ? 'done' : 'running'} data-testid="ep-stat-progress-row">
					<span className="w-24 truncate">{name}</span>
					<Progress.Root
						value={progress}
						max={1}
						aria-label={i18n.t('sidebar.buttons.stat_weights.modal.progress.stat_progress', { stat: name })}
						className="flex-1"
						data-testid="ep-stat-progress-line">
						<Progress.Track className="ui-progress-track h-1">
							<Progress.Indicator className="ui-progress-indicator" />
						</Progress.Track>
					</Progress.Root>
					{done ? <Icon name="check" className="w-3 text-success" data-testid="ep-stat-progress-done" /> : <Spinner size="sm" className="w-3" />}
				</li>
			))}
		</ul>
	) : null;

export interface EpStatProgressHandle {
	setStats: (stats: readonly StatWeightsStatProgress[]) => void;
}

/** Takes the run's stats through `ref`, so a progress tick renders this leaf and never the dialog. */
export const HandleEpStatProgress = ({ nameOf, ref }: { nameOf: (unitStat: number) => string; ref?: Ref<EpStatProgressHandle> }) => {
	const [rows, setRows] = useState<readonly EpStatProgressRow[]>([]);
	useImperativeHandle(
		ref,
		() => ({
			setStats: stats =>
				// The rule's progress is an estimate and can fall from one round to the next. A row holds what it has shown.
				setRows(last =>
					stats.map(({ unitStat, progress, done }, stat) => ({
						unitStat,
						name: nameOf(unitStat),
						done,
						progress: Math.max(last[stat]?.progress ?? 0, progress),
					})),
				),
		}),
		[nameOf],
	);
	return <EpStatProgress rows={rows} />;
};
