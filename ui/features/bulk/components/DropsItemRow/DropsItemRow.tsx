import i18n from '@i18n/config';
import { CheckTile } from '@ui-kit/CheckTile';
import { Pill } from '@ui-kit/Pill';
import { itemQualityClassName } from '@ui-kit/utils/css';
import clsx from 'clsx';

import { type DropsItem, dropsSelected } from '../../model/drops/items';
import { formatBulkItemName } from '../../model/results/format';
import { DropsBoePill } from '../DropsBoePill';
import { DropsItemIcon } from '../DropsItemIcon';
import { DropsSourceList } from '../DropsSourceList';

export interface DropsItemRowProps {
	entry: DropsItem;
	/** The item's sources but the one its rail entry names. */
	sources: readonly string[];
	onItemsSelectedChange: (ids: readonly number[], selected: boolean) => void;
	/** From md up the sources sit beside the name, and below it under the name. */
	medium: boolean;
}

// A press anywhere on the row selects it, but on the icon's link or the sources' `+N`, and the box is the keyboard's
// way in. A worn row dims its box, icon and name and selects nothing.
export const DropsItemRow = ({ entry, sources, onItemsSelectedChange, medium }: DropsItemRowProps) => {
	const { item, randomSuffix, worn, tags } = entry;
	const name = formatBulkItemName(item, randomSuffix);
	const sourceList = !worn && sources.length > 0 && (
		<span className="flex min-w-0 text-xs text-gray-400 md:max-w-2/5">
			<DropsSourceList sources={sources} />
		</span>
	);

	return (
		<CheckTile
			className="h-full px-1 hover:bg-gray-800 in-data-[stripe=even]:not-hover:bg-table-odd in-data-[stripe=odd]:not-hover:bg-table-even"
			testId="drops-item-row"
			size="xs"
			value={dropsSelected(entry)}
			disabled={worn}
			onChange={checked => onItemsSelectedChange([item.id], checked)}
			aria-label={name}
			leading={<DropsItemIcon id={item.id} item={item} randomSuffixId={randomSuffix?.id} name={name} size="sm" navigate={false} tabIndex={-1} />}
			title={
				<>
					<span className={clsx('min-w-0 truncate text-base', itemQualityClassName(item.quality))}>{name}</span>
					{tags.map(tag => (
						<Pill key={tag} size="xs" rounded="xs" testId="drops-item-tag" className="shrink-0">
							{i18n.t(`bulk_tab.drops.items.tags.${tag}`)}
						</Pill>
					))}
					<DropsBoePill item={item} />
				</>
			}
			meta={!medium && sourceList}
			trailing={
				<>
					{medium && sourceList}
					{worn && <span className="max-w-2/5 min-w-0 truncate text-xs text-gray-400">{i18n.t('bulk_tab.drops.worn')}</span>}
				</>
			}
		/>
	);
};
