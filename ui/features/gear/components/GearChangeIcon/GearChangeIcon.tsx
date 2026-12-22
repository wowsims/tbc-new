import type { ItemSlot } from '@generated/proto/common';
import { translateSlotName } from '@i18n/localization';
import { useActionId } from '@sim/hooks/useActionId';
import { useActionIdTooltip } from '@sim/hooks/useActionIdTooltip';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { getEmptyGemSocketIconUrl } from '@sim/proto/gems';
import type { TooltipAttributes } from '@sim/proto/tooltips';
import type { ResolvedIcon } from '@ui-kit/Field';
import { GameAnchor } from '@ui-kit/GameAnchor';
import { Icon } from '@ui-kit/Icon';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { useId, useMemo } from 'react';

import { useEquippedItemTooltip } from '../../hooks/useEquippedItemTooltip';
import { getEmptySlotIconUrl } from '../../model/empty_slot_icons';
import { enchantActionId } from '../../model/item_data';
import { enchantChanged as hasEnchantChanged, type GearChangeSocket, gearChangeSockets } from './utils';

export interface GearChangeIconViewProps {
	slot: ItemSlot;
	/** False draws the empty frame, which is what an unfilled slot looks like. */
	equipped: boolean;
	iconUrl: string;
	href: string;
	tooltip?: TooltipAttributes;
	/** The item's enchant. An empty iconUrl falls back to a glyph. */
	enchant?: ResolvedIcon;
	enchantChanged?: boolean;
	enchantTooltip?: TooltipAttributes;
	sockets?: ReadonlyArray<GearChangeSocket>;
}

/** Parameterises the slot and the before/after pair, and fixes the frame and the change markers of the enchant and the sockets. */
export const GearChangeIconView = ({
	slot,
	equipped,
	iconUrl,
	href,
	tooltip,
	enchant,
	enchantChanged,
	enchantTooltip,
	sockets = [],
}: GearChangeIconViewProps) => {
	const slotName = translateSlotName(slot);
	const tooltipId = useId();
	return (
		<div className="ui-item-picker-root" data-testid="gear-change-icon">
			<div className="relative w-fit">
				<div
					className="ui-item-picker-icon-wrapper"
					data-testid="item-picker-icon-wrapper"
					style={{ backgroundImage: `url('${(equipped && iconUrl) || getEmptySlotIconUrl(slot)}')` }}
				/>
				<GameAnchor
					className="absolute inset-0"
					testId="gear-change-icon-link"
					href={equipped ? href || undefined : undefined}
					data-whtticon={equipped ? 'false' : undefined}
					{...tooltip}
				/>
				{enchant && (
					<GameAnchor
						className="ui-gear-change-icon-enchant"
						testId="gear-change-icon-enchant"
						href={enchant.href || undefined}
						aria-label={enchant.name}
						data-changed={enchantChanged ? '' : undefined}
						data-whtticon="false"
						style={enchant.iconUrl ? { backgroundImage: `url('${enchant.iconUrl}')` } : undefined}
						{...enchantTooltip}>
						{!enchant.iconUrl && <Icon name="circle-exclamation" className="ml-px block text-danger" />}
					</GameAnchor>
				)}
				<div className="ui-item-picker-sockets-container" data-testid="item-picker-sockets-container">
					{sockets.map(({ socketColor, gemName, changed }, gemIdx) => (
						<div
							key={gemIdx}
							className="ui-gear-change-icon-gem-socket relative size-(--gem-width) shrink-0 not-last:mr-px"
							data-testid="gem-socket-container"
							data-interactive={changed || undefined}
							style={{ backgroundImage: `url(${getEmptyGemSocketIconUrl(socketColor)})` }}
							{...(changed && gemName ? tooltipAnchorProps(`${tooltipId}-socket-${gemIdx}`) : {})}>
							{changed && <Icon name="circle-exclamation" className="ui-gear-change-icon-gem-marker block" />}
						</div>
					))}
				</div>
			</div>
			{sockets.map(({ gemName, changed }, gemIdx) =>
				changed && gemName ? (
					<Tooltip
						key={gemIdx}
						id={`${tooltipId}-socket-${gemIdx}`}
						content={
							<>
								<strong>
									{slotName} - Socket {gemIdx + 1}
								</strong>
								<br />
								{gemName}
							</>
						}
					/>
				) : null,
			)}
		</div>
	);
};

export interface GearChangeIconProps {
	slot: ItemSlot;
	/** The slot after the run. Undefined renders the empty frame, which is what an unfilled slot looks like. */
	item?: EquippedItem;
	previousItem?: EquippedItem;
	/** Draws the item's enchant marker, bordered when the enchant changed. */
	showEnchant?: boolean;
}

export const GearChangeIcon = ({ slot, item, previousItem, showEnchant = false }: GearChangeIconProps) => {
	const actionId = useMemo(() => item?.asActionId(), [item]);
	const { iconUrl, href } = useActionId(actionId);
	const tooltip = useEquippedItemTooltip(item);

	const itemEnchant = showEnchant ? (item?.enchant ?? undefined) : undefined;
	const enchantActionIdOf = useMemo(() => (showEnchant && item?.enchant ? enchantActionId(item.enchant) : undefined), [showEnchant, item]);
	const { iconUrl: enchantIconUrl, href: enchantHref } = useActionId(enchantActionIdOf);
	const enchantTooltip = useActionIdTooltip(enchantActionIdOf);
	const enchant = itemEnchant ? { name: itemEnchant.name, iconUrl: enchantIconUrl, href: enchantHref } : undefined;
	const sockets = useMemo(() => gearChangeSockets(item, previousItem), [item, previousItem]);

	return (
		<GearChangeIconView
			slot={slot}
			equipped={!!item}
			iconUrl={iconUrl}
			href={href}
			tooltip={tooltip}
			enchant={enchant}
			enchantChanged={hasEnchantChanged(item, previousItem)}
			enchantTooltip={enchantTooltip}
			sockets={sockets}
		/>
	);
};
