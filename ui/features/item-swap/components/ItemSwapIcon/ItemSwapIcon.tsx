import { GemSocket } from '@features/gear/components/ItemCell';
import { useEquippedItemTooltip } from '@features/gear/hooks/useEquippedItemTooltip';
import { useOpenSelectorModal } from '@features/gear/hooks/useSelectorModal';
import { getEmptySlotIconUrl } from '@features/gear/model/empty_slot_icons';
import { SelectorModalTabs } from '@features/gear/types';
import type { ItemSlot } from '@generated/proto/common';
import { translateSlotName } from '@i18n/localization';
import { useSimHost } from '@sim/context/SimHostContext';
import { useActionId } from '@sim/hooks/useActionId';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { GameAnchor } from '@ui-kit/GameAnchor';
import clsx from 'clsx';
import { useMemo } from 'react';

import { createItemSwapGearData } from '../../model/gear_data';

export interface ItemSwapIconProps {
	slot: ItemSlot;
}

export const ItemSwapIcon = ({ slot }: ItemSwapIconProps) => {
	const host = useSimHost();
	const openSelectorModal = useOpenSelectorModal();
	const player = host.player;

	const item = usePlayerStore('itemSwapGear').getEquippedItem(slot);

	const actionId = useMemo(() => item?.asActionId(), [item]);
	const { iconUrl, name, href } = useActionId(actionId);

	const wowheadProps = useEquippedItemTooltip(item);

	return (
		<div className="relative items-center" data-testid="icon-picker-root">
			<GameAnchor
				className={clsx(
					'ui-icon-picker-swatch size-16 focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-link',
					item ? 'filter-none' : 'grayscale',
				)}
				testId="icon-picker-button"
				data-active={item ? '' : undefined}
				aria-label={name || translateSlotName(slot) || undefined}
				href={href || undefined}
				data-whtticon={item ? 'false' : undefined}
				onActivate={() => openSelectorModal(slot, SelectorModalTabs.Items, createItemSwapGearData(player, slot))}
				style={{ backgroundImage: `url('${(item && iconUrl) || getEmptySlotIconUrl(slot)}')` }}
				{...wowheadProps}
			/>
			<div className="ui-item-picker-sockets-container" data-testid="item-picker-sockets-container">
				{item?.allSocketColors().map((socketColor, gemIdx) => (
					<GemSocket
						key={gemIdx}
						socketColor={socketColor}
						gem={item.gems[gemIdx] ?? null}
						className="focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-link"
					/>
				))}
			</div>
		</div>
	);
};
