import type { ItemRandomSuffix } from '@generated/proto/common';
import type { UIItem } from '@generated/proto/ui';
import { translateProtoStatName } from '@i18n/localization';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { formatToNumber } from '@sim/utils/format';

// Always two decimals, so "776.30" lines up with "797.41" in a column of results.
export const formatBulkDps = (dps: number): string => formatToNumber(dps, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// A signed percentage with two decimals, "+3.40%".
export const formatBulkPct = (pct: number): string =>
	`${formatToNumber(pct, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' })}%`;

// "Item Suffix", as the gear tab names an item with its random suffix.
export const formatBulkItemName = (item: UIItem, randomSuffix: ItemRandomSuffix | null | undefined): string =>
	randomSuffix ? `${item.name} ${translateProtoStatName(randomSuffix.name)}` : item.name;

// "Item Suffix (Enchant)", as the result rows name it.
export const formatBulkItemLabel = (equipped: EquippedItem): string =>
	`${formatBulkItemName(equipped.item, equipped.randomSuffix)}${equipped.enchant ? ` (${equipped.enchant.name})` : ''}`;
