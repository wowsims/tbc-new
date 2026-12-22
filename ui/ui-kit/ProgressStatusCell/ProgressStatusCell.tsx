import i18n from '@i18n/config';
import { Icon } from '@ui-kit/Icon';
import { ProgressTrackerBar } from '@ui-kit/ProgressTrackerDialog';
import { Spinner } from '@ui-kit/Spinner';
import { TableCell, TableHeaderCell } from '@ui-kit/Table';

export interface ProgressStatusCellProps {
	state: 'done' | 'running' | 'pending';
	/** How far the row is, 0 to 1. */
	progress: number;
	/** The progress line's accessible name. */
	label: string;
	/** Read out in place of a mark while the row is pending. */
	pendingLabel?: string;
	doneTestId?: string;
	spinnerTestId: string;
	lineTestId: string;
}

export const ProgressStatusHeaderCell = () => (
	<TableHeaderCell scope="col">
		<span className="sr-only">{i18n.t('common.progress.status')}</span>
	</TableHeaderCell>
);

/** The row's progress lies over its bottom border, so the row takes `className="relative"`. */
export const ProgressStatusCell = ({ state, progress, label, pendingLabel, doneTestId, spinnerTestId, lineTestId }: ProgressStatusCellProps) => (
	<TableCell className="w-6 text-right">
		{state === 'done' && <Icon name="circle-check" className="text-success" title={i18n.t('common.progress.done')} testId={doneTestId} />}
		{state === 'running' && <Spinner size="xs" tone="strong" className="ml-auto" label={i18n.t('common.progress.running')} testId={spinnerTestId} />}
		{state === 'pending' && pendingLabel && <span className="sr-only">{pendingLabel}</span>}
		<ProgressTrackerBar running variant="line" progress={progress} label={label} className="absolute inset-x-0 -bottom-px" testId={lineTestId} />
	</TableCell>
);
