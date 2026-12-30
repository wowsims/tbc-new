import type { UIItem } from '@generated/proto/ui';
import type { Sim } from '@sim/sim';
import { memo, type Ref } from 'react';

import type { RankedItem } from '../../model/engine/rank';
import { ilvlOf } from '../../model/pool_source';
import type { DpsSortKey } from '../../model/results_columns';
import type { RankingContext } from '../../model/set_bonus_popover';
import type { RowBadge } from '../../model/settings_pool';
import { slotLabel } from '../../utils/format';
import { BatchToggle, FavoriteToggle } from '../RowToggles';
import { DeltaCell } from './DeltaCell';
import { ItemNameCell } from './ItemNameCell';
import { SourceCell } from './SourceCell';

export type RowContext = {
	itemOf: (itemId: number) => UIItem | undefined;
	sim: Sim;
	rankingContext: RankingContext;
	gearSetBadgesOf: (itemId: number) => readonly RowBadge[];
	bisHeadingsOf: (itemId: number) => readonly string[];
	dpsKey?: DpsSortKey;
	hiddenSources?: readonly string[];
};

export interface ResultRowProps {
	row: RankedItem;
	position: number;
	context: RowContext;
	notUpgrade?: boolean;
	ref?: Ref<HTMLTableRowElement>;
}

export const ResultRow = memo(({ row, position, context, notUpgrade = false, ref }: ResultRowProps) => {
	const item = context.itemOf(row.itemId);
	return (
		<tr
			ref={ref}
			className="border-b border-b-border data-worn:text-muted"
			data-testid="upgrades-result-row"
			data-index={position - 1}
			data-item-id={row.itemId}
			data-worn={row.owned ? 'true' : undefined}
			data-not-upgrade={notUpgrade ? 'true' : undefined}>
			<td className="py-1 pr-3 tabular-nums">{position}</td>
			<ItemNameCell
				row={row}
				quality={item?.quality}
				gearSetBadges={context.gearSetBadgesOf(row.itemId)}
				bisHeadings={context.bisHeadingsOf(row.itemId)}
				notUpgrade={notUpgrade}
				ilvl={item && ilvlOf(item)}
			/>
			<DeltaCell row={row} context={context} />
			<td className="py-1 pr-3">{slotLabel(row)}</td>
			<SourceCell row={row} item={item} sim={context.sim} hiddenSources={context.hiddenSources} />
			<td className="py-1">
				<FavoriteToggle itemId={row.itemId} />
			</td>
			<td className="py-1">
				<BatchToggle itemId={row.itemId} randomSuffix={row.randomSuffix} />
			</td>
		</tr>
	);
});
