import i18n from '@i18n/config';
import clsx from 'clsx';
import type { ReactNode } from 'react';

export interface BulkResultTieGroupProps {
	/** The result rows that cannot be told apart from the first of them. */
	children: ReactNode;
	/** Among boxed rows that space themselves, as in the Drops Items view: no margin, and the border and padding of a row's `Box`. */
	boxed?: boolean;
}

/* The rows inside line up with the rows outside. Boxed, the group has a row box's border and padding, and its warning bar sits outside the border. Unboxed, the group reaches into the page gutter by its own padding: by the whole gutter below `lg`, where its border meets the screen edges. */
export const BulkResultTieGroup = ({ children, boxed = false }: BulkResultTieGroupProps) => (
	<div
		className={clsx(
			'relative flex flex-col py-2 before:absolute before:border-l-2 before:border-warning',
			boxed
				? 'border border-border px-2 before:-inset-y-px before:left-[-3px]'
				: '-mx-page mb-6 px-page ring-1 ring-border before:inset-y-0 before:left-0 lg:-mx-4 lg:px-4',
		)}
		data-testid="bulk-results-tie-group">
		<span className="mb-6 text-sm text-muted">{i18n.t('bulk_tab.results.tied_group')}</span>
		{children}
	</div>
);
