import i18n from '@i18n/config';
import type { ReactNode } from 'react';

import { BulkRankingBox } from '../BulkRankingList';

export interface DropsSlotSectionProps<T> {
	label: string;
	/** Its items with a proven upgrade. */
	upgrades: number;
	/** Its rows, best gain first: each entry one row, or the rows of a tie group. */
	chains: readonly (readonly T[])[];
	renderRow: (row: T) => ReactNode;
}

const t = (key: string, options: { count?: number } = {}) => i18n.t(`bulk_tab.drops.results.${key}`, options);

/** A slot group in the Items view by slot: its name and count of upgrades, then its rows, each row alone or tie group in its own box. */
export const DropsSlotSection = <T,>({ label, upgrades, chains, renderRow }: DropsSlotSectionProps<T>) => (
	<section className="flex flex-col gap-2" data-testid="drops-slot-section">
		<div className="flex items-baseline justify-between gap-4">
			<h6 className="mb-0" data-testid="drops-slot-section-label">
				{label}
			</h6>
			<span
				className="text-sm text-gray-400 data-upgrade:text-success"
				data-upgrade={upgrades > 0 ? '' : undefined}
				data-testid="drops-slot-section-upgrades">
				{upgrades > 0 ? t('slot_upgrades', { count: upgrades }) : t('no_upgrade')}
			</span>
		</div>
		{chains.map((chain, index) => (
			<BulkRankingBox key={index} chain={chain} renderRow={renderRow} />
		))}
	</section>
);
