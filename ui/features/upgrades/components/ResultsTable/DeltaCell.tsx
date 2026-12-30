import i18n from '@i18n/config';
import { memo } from 'react';

import type { RankedItem } from '../../model/engine/rank';
import { setBonusPopoverLines } from '../../model/set_bonus_popover';
import { formatDelta, simSlotLabel } from '../../utils/format';
import { setBonusSubLineText } from '../../utils/set_bonus_labels';
import { SetBonusPopover } from '../SetBonusPopover';
import type { RowContext } from './ResultRow';

export interface DeltaCellProps {
	row: RankedItem;
	context: RowContext;
}

export const DeltaCell = memo(({ row, context }: DeltaCellProps) => {
	const popover = setBonusPopoverLines(row, context.rankingContext);
	const figure = formatDelta(context.dpsKey?.(row) ?? row.deltaDps, context.rankingContext.ranking?.cutoff.absDps);

	return (
		<td className="py-1 pr-3 text-right whitespace-nowrap tabular-nums" data-testid="upgrades-delta-cell">
			<span className="grid justify-items-end">
				{popover ? <SetBonusPopover content={popover}>{figure}</SetBonusPopover> : figure}
				{popover && (
					<small className="text-muted" data-testid="upgrades-set-bonus">
						{setBonusSubLineText(popover.subLine)}
					</small>
				)}
				{row.removedItems?.map(removed => (
					<small key={`${removed.itemId}:${removed.slot}`} className="text-right whitespace-normal text-muted" data-testid="upgrades-removed-items">
						{i18n.t('upgrades_tab.results.removes_worn', {
							ns: 'upgrades',
							name: context.itemOf(removed.itemId)?.name ?? String(removed.itemId),
							slot: simSlotLabel(removed.slot),
						})}
					</small>
				))}
			</span>
		</td>
	);
});
