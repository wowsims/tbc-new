import type { ItemQuality } from '@generated/proto/common';
import i18n from '@i18n/config';
import { ActionId } from '@sim/proto/action_id';
import { externalRel } from '@sim/utils/links';
import { useActionId } from '@ui-kit/hooks/useActionId';
import { itemQualityClassName } from '@ui-kit/utils/css';
import { WowheadIcon } from '@ui-kit/WowheadIcon';
import { memo } from 'react';

import type { RankedItem } from '../../model/engine/rank';
import { type RowBadge, withHeading } from '../../model/settings_pool';

export interface ItemNameCellProps {
	row: Pick<RankedItem, 'itemId' | 'randomSuffix' | 'name' | 'bisTags' | 'owned'>;
	quality: ItemQuality | undefined;
	gearSetBadges: readonly RowBadge[];
	bisHeadings: readonly string[];
	notUpgrade?: boolean;
	ilvl?: number;
}

const poolBisBadges = (bisTags: RankedItem['bisTags'], headings: readonly string[]): RowBadge[] => {
	if (!bisTags.includes('BiS')) return [];
	const label = i18n.t('upgrades_tab.results.bis_badge', { ns: 'upgrades' });
	return headings.length > 0 ? headings.map(heading => ({ key: `BiS:${heading}`, label: withHeading(label, heading) })) : [{ key: 'BiS', label }];
};

export const ItemNameCell = memo(({ row, quality, gearSetBadges, bisHeadings, notUpgrade = false, ilvl }: ItemNameCellProps) => {
	const { iconUrl, href } = useActionId(ActionId.fromItemId(row.itemId, undefined, row.randomSuffix));
	const badges = gearSetBadges.length > 0 ? gearSetBadges : poolBisBadges(row.bisTags, bisHeadings);

	return (
		<td className="py-1 pr-3">
			<span className="flex items-center gap-2">
				<WowheadIcon as="div" className="size-6 shrink-0" iconUrl={iconUrl} />
				<span className="grid min-w-0 gap-y-1 wrap-anywhere">
					<a
						href={href || undefined}
						target="_blank"
						rel={externalRel(href || undefined, undefined)}
						title={row.name}
						data-testid="upgrades-item-name"
						className={itemQualityClassName(quality)}>
						{row.name}
					</a>
					{(!!ilvl || badges.length > 0 || row.owned || notUpgrade) && (
						<span className="flex flex-wrap items-center gap-1 text-xs">
							{!!ilvl && <span data-testid="upgrades-item-ilvl">{i18n.t('upgrades_tab.results.item_level', { ns: 'upgrades', ilvl })}</span>}
							{badges.map(badge => (
								<span key={badge.key} className="rounded-full bg-warning px-1.5 text-black" data-testid="upgrades-row-badge">
									{badge.label}
								</span>
							))}
							{row.owned && <span>({i18n.t('upgrades_tab.results.owned', { ns: 'upgrades' })})</span>}
							{notUpgrade && <span>({i18n.t('upgrades_tab.results.not_upgrade', { ns: 'upgrades' })})</span>}
						</span>
					)}
				</span>
			</span>
		</td>
	);
});
