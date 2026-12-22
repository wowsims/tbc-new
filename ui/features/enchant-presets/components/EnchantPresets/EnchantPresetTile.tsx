import { useEnchantDescription } from '@features/gear/hooks/useEnchantDescription';
import { enchantActionId } from '@features/gear/model/item_data';
import type { ItemQuality, ItemSlot } from '@generated/proto/common';
import type { UIEnchant as Enchant } from '@generated/proto/ui';
import { BooleanPickerBox } from '@ui-kit/BooleanPicker';
import { GameAnchor } from '@ui-kit/GameAnchor';
import { GameIcon } from '@ui-kit/GameIcon';
import { useActionId } from '@ui-kit/hooks/useActionId';
import { itemQualityClassName } from '@ui-kit/utils/css';
import clsx from 'clsx';
import { memo, useCallback, useMemo } from 'react';

export interface EnchantPresetTileViewProps {
	name: string;
	/** The name's color, as a row of the gear picker's Enchants tab gives it. */
	quality?: ItemQuality;
	effect?: string;
	iconUrl?: string;
	href?: string;
	checked: boolean;
	onToggle: () => void;
}

// The whole tile is the checkbox and the enchant's link, whose tooltip it shows, so it draws the kit box itself rather than
// holding a `CheckTile`, whose box is a checkbox of its own.
export const EnchantPresetTileView = ({ name, quality, effect, iconUrl, href, checked, onToggle }: EnchantPresetTileViewProps) => (
	<GameAnchor
		className="flex min-w-0 items-center gap-2 border border-border p-2 text-foreground hover:bg-surface-hover hover:text-foreground aria-checked:border-primary"
		testId="bulk-enchant-tile"
		href={href || undefined}
		role="checkbox"
		aria-checked={checked}
		onActivate={onToggle}>
		<BooleanPickerBox checked={checked} size="xs" />
		<GameIcon as="div" className="size-8 shrink-0" iconUrl={iconUrl || undefined} />
		<span className="flex min-w-0 flex-col">
			<span className={clsx('truncate', itemQualityClassName(quality))}>{name}</span>
			{effect && <span className="truncate text-xs text-gray-400">{effect}</span>}
		</span>
	</GameAnchor>
);

export interface EnchantPresetTileProps {
	slot: ItemSlot;
	enchant: Enchant;
	checked: boolean;
	onToggle: (slot: ItemSlot, effectId: number) => void;
}

export const EnchantPresetTile = memo(({ slot, enchant, checked, onToggle }: EnchantPresetTileProps) => {
	const actionId = useMemo(() => enchantActionId(enchant), [enchant]);
	// The link opens the spell's or item's own tooltip, reagents included, as a row of the picker's Enchants tab does.
	const { iconUrl, href } = useActionId(actionId);
	const description = useEnchantDescription(enchant);
	const toggle = useCallback(() => onToggle(slot, enchant.effectId), [onToggle, slot, enchant]);

	return (
		<EnchantPresetTileView
			name={enchant.name}
			quality={enchant.quality}
			effect={description === enchant.name ? undefined : description}
			iconUrl={iconUrl}
			href={href}
			checked={checked}
			onToggle={toggle}
		/>
	);
});
