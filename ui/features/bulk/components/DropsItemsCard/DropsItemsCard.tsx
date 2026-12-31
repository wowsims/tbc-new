import { getEmptySlotIconUrl } from '@features/gear/model/empty_slot_icons';
import i18n from '@i18n/config';
import { translateBulkSlotName } from '@i18n/localization';
import type { BulkSimItemSlot } from '@sim/bulk/utils';
import { Button } from '@ui-kit/Button';
import { Meter } from '@ui-kit/Meter';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { useId } from 'react';

import { type DropsItem, type DropsItemList, dropsItemsBySlot, dropsSelectedCount } from '../../model/drops/items';
import { selectionState } from '../../model/drops/sources';
import { bulkGroupItemSlots } from '../../model/gear/gear_data';

export interface DropsItemsCardViewProps {
	list: DropsItemList;
	/** The ids of the listed items the dialog's filters hide. A selected one still runs. */
	hidden: ReadonlySet<number>;
	/** Opens the items dialog, on the slot's group when a slot tile was pressed. */
	onChoose: (slot?: BulkSimItemSlot) => void;
	/** Opens the items dialog on All with its hidden sheet open. */
	onShowHidden: () => void;
	/** Deselects every listed item. */
	onClear: () => void;
}

const t = (key: string, values: Record<string, unknown> = {}) => i18n.t(`bulk_tab.drops.setup.${key}`, values);

// One tile per slot the list reaches: its empty-slot icon over a strip with its selected count, edged in the
// accent when every item is selected and dimmed when none are. Every count holds the items the filters hide, and
// the hidden line and a tile's tooltip say how many of them those are.
export const DropsItemsCardView = ({ list, hidden, onChoose, onShowHidden, onClear }: DropsItemsCardViewProps) => {
	const tooltipId = useId();
	const { selected, total } = dropsSelectedCount(list.items);
	const hiddenOf = (items: readonly DropsItem[]) => dropsSelectedCount(items.filter(entry => hidden.has(entry.item.id)));
	const hiddenCount = hiddenOf(list.items);
	const slots = dropsItemsBySlot(list)
		.map(({ slot, items }) => ({ slot, ...dropsSelectedCount(items), hidden: hiddenOf(items).total }))
		.filter(slot => slot.total > 0);

	return (
		<div className="grid content-start gap-2">
			<div className="flex flex-wrap items-center gap-2">
				<h5 className="mr-auto mb-0">{t('items_title')}</h5>
				<Button size="sm" disabled={list.items.length === 0} onClick={() => onChoose()}>
					{t('choose_items')}
				</Button>
				<Button variant="link" size="sm" aria-label={t('clear_items')} disabled={selected === 0} onClick={onClear}>
					{i18n.t('common.clear')}
				</Button>
			</div>
			{list.items.length === 0 ? (
				<p className="mb-0 text-sm text-gray-400">{t('empty')}</p>
			) : (
				<>
					<p className="mb-0 text-sm" data-testid="drops-items-selected">
						{t('items_selected', { selected, total })}
					</p>
					<Meter value={selected} max={total} track="gray" />
					{hiddenCount.total > 0 && (
						<p className="mb-0 flex flex-wrap items-center gap-x-2 text-sm text-gray-400" data-testid="drops-items-hidden">
							<span>
								{t('hidden_items', { count: hiddenCount.total })}
								{hiddenCount.selected > 0 && ` · ${t('hidden_still_simmed', { selected: hiddenCount.selected })}`}
							</span>
							<Button variant="link" size="sm" onClick={onShowHidden}>
								{t('show_hidden')}
							</Button>
						</p>
					)}
					<ul className="mb-0 flex list-none flex-wrap gap-2 p-0">
						{slots.map(slot => {
							const count = `${translateBulkSlotName(slot.slot)} ${slot.selected}/${slot.total}`;
							const label = slot.hidden > 0 ? `${count} · ${t('hidden_items', { count: slot.hidden })}` : count;
							return (
								<li key={slot.slot}>
									<Button
										variant="unstyled"
										aria-label={label}
										data-state={selectionState(slot.selected, slot.total)}
										data-testid="drops-items-slot"
										className="relative block size-12 cursor-pointer border border-border bg-cover p-0 hover:border-primary-hover focus-visible:focus-ring data-[state=checked]:border-primary data-[state=unchecked]:opacity-40"
										style={{ backgroundImage: `url(${getEmptySlotIconUrl(bulkGroupItemSlots(slot.slot, list.hands)[0])})` }}
										onClick={() => onChoose(slot.slot)}
										{...tooltipAnchorProps(tooltipId, label)}>
										<span
											className="absolute inset-x-0 bottom-0 bg-black py-px text-center text-2xs leading-none text-white tabular-nums"
											aria-hidden>
											{slot.selected}
										</span>
									</Button>
								</li>
							);
						})}
					</ul>
					<Tooltip id={tooltipId} />
				</>
			)}
		</div>
	);
};
