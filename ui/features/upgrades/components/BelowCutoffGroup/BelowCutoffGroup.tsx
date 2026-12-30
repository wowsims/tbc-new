import { Collapsible } from '@base-ui/react/collapsible';
import i18n from '@i18n/config';
import { Icon } from '@ui-kit/Icon';
import type { ReactNode } from 'react';

import type { ResultsTableModel } from '../../hooks/useResultsTable';
import { ResultRows, ResultsTable, type RowContext } from '../ResultsTable';

export interface BelowCutoffGroupProps {
	head: ReactNode;
	table: ResultsTableModel;
	rowContext: RowContext;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export const BelowCutoffGroup = ({ head, table, rowContext, open, onOpenChange }: BelowCutoffGroupProps) => {
	const count = table.options.data.length;
	const cutoff = rowContext.rankingContext.ranking?.cutoff;
	const title =
		cutoff === undefined
			? count === 1
				? i18n.t('upgrades_tab.results.below_cutoff_group_singular', { ns: 'upgrades' })
				: i18n.t('upgrades_tab.results.below_cutoff_group_count', { ns: 'upgrades', amount: count })
			: count === 1
				? i18n.t('upgrades_tab.results.below_cutoff_group_title_singular', { ns: 'upgrades', abs: String(cutoff.absDps) })
				: i18n.t('upgrades_tab.results.below_cutoff_group_title_count', { ns: 'upgrades', amount: count, abs: String(cutoff.absDps) });

	return (
		<Collapsible.Root open={open} onOpenChange={onOpenChange} className="mt-4" data-testid="upgrades-below-cutoff">
			<h3 className="m-0 text-(length:--h6-font-size)">
				<Collapsible.Trigger
					className="group inline-flex interactive items-center gap-2 pb-3 text-left font-bold text-foreground hover:text-link-hover"
					data-testid="upgrades-below-cutoff-trigger">
					{title}
					<Icon name="chevron-down" className="-rotate-90 transition-transform duration-150 group-data-panel-open:rotate-0" />
				</Collapsible.Trigger>
			</h3>
			<Collapsible.Panel className="pb-4">
				<ResultsTable>
					{head}
					<ResultRows table={table} rowContext={rowContext} />
				</ResultsTable>
			</Collapsible.Panel>
		</Collapsible.Root>
	);
};
