import type { StatWeightsStatProgress } from '@generated/proto/api';
import i18n from '@i18n/config';
import { ProgressStatusCell, ProgressStatusHeaderCell } from '@ui-kit/ProgressStatusCell';
import { Table, TableCell, TableHeaderCell, TableRow } from '@ui-kit/Table';
import { type Ref, useImperativeHandle, useState } from 'react';

interface EpStatProgressRow {
	name: string;
	done: boolean;
	/** How far the stat is toward leaving the run, 0 to 1. */
	progress: number;
}

interface EpStatProgressProps {
	rows: readonly EpStatProgressRow[];
}

/**
 * A run's stats, which all run in the same rounds: with a Target ± until each is within the target and leaves the run,
 * without one through the count, in step. A row reads as a Batch step does: a spinner while it runs, a mark once it is
 * done, and its own progress as a hairline over its bottom border.
 */
export const EpStatProgress = ({ rows }: EpStatProgressProps) =>
	rows.length ? (
		<div className="w-full overflow-clip text-left">
			<Table dense flush size="sm" variant="rows" testId="ep-stat-progress">
				<thead>
					<TableRow>
						<TableHeaderCell scope="col" className="text-left">
							{i18n.t('sidebar.buttons.stat_weights.modal.column_headers.stat')}
						</TableHeaderCell>
						<ProgressStatusHeaderCell />
					</TableRow>
				</thead>
				<tbody>
					{rows.map(({ name, done, progress }) => (
						<TableRow key={name} className="relative" data-state={done ? 'done' : 'running'} testId="ep-stat-progress-row">
							<TableCell>{name}</TableCell>
							<ProgressStatusCell
								state={done ? 'done' : 'running'}
								progress={progress}
								label={i18n.t('sidebar.buttons.stat_weights.modal.progress.stat_progress', { stat: name })}
								doneTestId="ep-stat-progress-done"
								spinnerTestId="ep-stat-progress-spinner"
								lineTestId="ep-stat-progress-line"
							/>
						</TableRow>
					))}
				</tbody>
			</Table>
		</div>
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
				// The rule's progress is an estimate from the ± so far and can fall from one round to the next. A row's line
				// holds what it has shown.
				setRows(last =>
					stats.map(({ unitStat, progress, done }, stat) => ({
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
