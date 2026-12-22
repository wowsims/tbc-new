import { EnchantLabel } from '@features/gear/components/GearPicker/EnchantLabel';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { itemQualityClassName } from '@ui-kit/utils/css';
import clsx from 'clsx';

import { formatBulkItemName } from '../../model/results/format';
import { DropsBoePill } from '../DropsBoePill';
import { DropsSourceList } from '../DropsSourceList';

export interface DropsItemLabelProps {
	/** The item the row adds to the worn gear. */
	item: EquippedItem;
	slot: string;
	/** The run's sources of the item, empty when none drops it. */
	sources: readonly string[];
}

/**
 * A Drops result row's new item: its name, marked when it binds on equip, its enchant under it as the gear tab shows one,
 * then its slot and first source, with every source behind a `+N`.
 */
export const DropsItemLabel = ({ item, slot, sources }: DropsItemLabelProps) => (
	<div className="flex min-w-0 flex-col gap-1 text-sm" data-testid="drops-item-label">
		<span className="flex flex-wrap items-center gap-2">
			<span className={clsx('wrap-break-word', itemQualityClassName(item.item.quality))}>{formatBulkItemName(item.item, item.randomSuffix)}</span>
			<DropsBoePill item={item.item} />
		</span>
		<EnchantLabel className="ui-item-picker-label-muted tracking-normal" testId="drops-item-enchant" enchant={item.enchant} />
		<span className="flex min-w-0 items-center gap-1 text-xs text-muted">
			<span className="shrink-0">
				{slot}
				{sources.length > 0 && ' · '}
			</span>
			<DropsSourceList sources={sources} />
		</span>
	</div>
);
