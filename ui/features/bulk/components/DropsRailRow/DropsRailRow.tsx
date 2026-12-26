import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { Button } from '@ui-kit/Button';
import { DisclosureChevron } from '@ui-kit/Icon';
import clsx from 'clsx';

import { selectionState } from '../../model/drops/sources';

export interface DropsRailRowProps {
	label: string;
	/** The row's selected items of its non-worn ones, which its counts show. */
	selected: number;
	total: number;
	/** The same counts over the items the filters pass, which the box reads. A row with none has its box off. */
	box: { selected: number; total: number };
	onSelectedChange: (all: boolean) => void;
	/** Set on a parent: the chevron at the end shows whether its children are expanded. */
	expanded?: boolean;
	onClick: () => void;
	active?: boolean;
}

const ROW = clsx('group flex items-center gap-2 border-e-2 border-transparent ps-2 hover:bg-gray-800 data-active:border-primary data-active:bg-gray-800');
const BUTTON = clsx(
	'flex min-w-0 grow cursor-pointer items-center gap-2 border border-transparent py-1 pe-2 text-left text-sm leading-normal text-gray-400 select-none group-data-active:text-white focus-visible:focus-ring-inset',
);

// A compact box that selects the items `box` counts, then one button named by its text, which holds the
// grey, truncated label, the counts and a parent's chevron. A partly selected row passes `value={false}` with
// `indeterminate`, so pressing the box reports `true` and selects the rest.
export const DropsRailRow = ({ label, selected, total, box, onSelectedChange, expanded, onClick, active }: DropsRailRowProps) => {
	const state = selectionState(box.selected, box.total);
	return (
		<div data-active={active ? '' : undefined} className={ROW}>
			<BooleanPicker
				aria-label={label}
				density="compact"
				value={state === 'checked'}
				indeterminate={state === 'mixed'}
				disabled={box.total === 0}
				onChange={onSelectedChange}
			/>
			<Button variant="unstyled" aria-current={active ? 'true' : undefined} aria-expanded={expanded} className={BUTTON} onClick={onClick}>
				<span className="min-w-0 grow truncate">{label}</span>
				<span className="shrink-0 tabular-nums">
					{selected}/{total}
				</span>
				{expanded !== undefined && <DisclosureChevron open={expanded} className="size-4 shrink-0" />}
			</Button>
		</div>
	);
};
