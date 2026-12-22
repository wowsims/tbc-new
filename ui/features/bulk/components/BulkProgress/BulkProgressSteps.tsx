import i18n from '@i18n/config';
import { usePlayer } from '@sim/context/SimHostContext';
import { Icon } from '@ui-kit/Icon';
import { Spinner } from '@ui-kit/Spinner';
import clsx from 'clsx';

import { useBulkProgress } from '../../hooks/useBulkProgress';
import { bulkRunSteps } from '../../model/run/run';

const COLUMNS = ['encounter', 'settings', 'talents', 'rotation'] as const;

// A Builds batch's steps, encounter outer and bundle group inner, the running one marked. Every row is there from the
// start, so the dialog keeps its height through the run. Subscribes to the run's ticks, which move the running step.
export const BulkProgressSteps = () => {
	const player = usePlayer();
	useBulkProgress();
	const { rows, running } = bulkRunSteps(player);
	if (rows.length <= 1) return null;
	return (
		<div className="max-h-64 w-full overflow-auto text-left text-sm" data-testid="bulk-progress-steps">
			<table className="w-full">
				<thead>
					<tr>
						{COLUMNS.map(column => (
							<th key={column} scope="col" className="pr-2 font-bold">
								{i18n.t(`bulk_tab.builds.parts.${column}`)}
							</th>
						))}
						<th scope="col" className="w-6">
							<span className="sr-only">{i18n.t('bulk_tab.progress.status')}</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((row, index) => {
						const state = index < running ? 'done' : index === running ? 'running' : 'pending';
						return (
							<tr
								key={index}
								className={clsx('border-t border-border', state === 'pending' && 'opacity-50')}
								data-state={state}
								aria-current={state === 'running' ? 'step' : undefined}
								data-testid="progress-step">
								{COLUMNS.map(column => (
									<td key={column} className="py-1 pr-2 align-top">
										{row[column]}
										{column === 'encounter' && <span className="block text-muted">{row.encounterSummary}</span>}
									</td>
								))}
								<td className="py-1 align-top">
									{state === 'done' && <Icon name="check" aria-label={i18n.t('bulk_tab.progress.done')} />}
									{state === 'running' && <Spinner size="sm" />}
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
};
