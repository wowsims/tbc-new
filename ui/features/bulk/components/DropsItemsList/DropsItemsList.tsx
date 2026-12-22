import { Collapsible } from '@base-ui/react/collapsible';
import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { VirtualList } from '@ui-kit/VirtualList';
import { type KeyboardEvent, useId, useRef } from 'react';
import { useMeasure } from 'react-use';

import { type DropsItem, dropsSelectableIds, dropsSelectedCount } from '../../model/drops/items';
import { DropsItemRow, type DropsItemRowProps } from '../DropsItemRow';

export interface DropsItemsListProps {
	/** The open entry's items the filters pass. */
	shown: readonly DropsItem[];
	/** The open entry's items the filters hide, which the sheet lists. */
	hidden: readonly DropsItem[];
	sheetOpen: boolean;
	onSheetOpenChange: (open: boolean) => void;
	/** An item's sources but the one the rail entry names. */
	sourcesOf: (entry: DropsItem) => readonly string[];
	/** Called with one row's id, or with the hidden ids from Clear selected. */
	onItemsSelectedChange: DropsItemRowProps['onItemsSelectedChange'];
	medium: boolean;
}

// Below md a row puts its sources under the name. Both lines fit the same height.
const ROW_HEIGHT = 40;
// The list holds a column of items per this many pixels of its width, up to the limit, and fills them across.
const COLUMN_MIN_WIDTH = 480;
const MAX_COLUMNS = 3;

const t = (key: string, values: Record<string, unknown> = {}) => i18n.t(`bulk_tab.drops.setup.${key}`, values);

// A focused list scrolls with the arrow keys. From a row's box they reach the dialog, which steps the rail.
const keepArrows = (event: KeyboardEvent<HTMLDivElement>) => {
	if (event.target === event.currentTarget && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) event.stopPropagation();
};

interface HiddenBarProps {
	hidden: readonly DropsItem[];
	open: boolean;
	onItemsSelectedChange: DropsItemsListProps['onItemsSelectedChange'];
	/** The label's id, which names the sheet. */
	labelId: string;
}

// Pinned under the list, with Clear selected and the chevron at its end. Below md the message sits under the label. The
// label, the collapsible's trigger, stretches over the whole bar and Clear selected sits above it, so a press anywhere
// on the bar but Clear selected opens or closes the sheet. The bar lights up under the pointer as a whole, so the label
// has no hover colour of its own. The sheet opens upward, so the chevron points up while it is closed.
const HiddenBar = ({ hidden, open, onItemsSelectedChange, labelId }: HiddenBarProps) => {
	const { selected, total } = dropsSelectedCount(hidden);
	return (
		<div
			className="relative flex min-h-10 shrink-0 flex-wrap content-center items-center gap-x-4 border-t border-border bg-table-odd px-2 py-1 text-sm text-gray-400 hover:bg-gray-800"
			data-testid="drops-items-hidden-bar">
			<Collapsible.Trigger render={<Button variant="link" size="sm" id={labelId} className="after:absolute after:inset-0 hover:text-link" />}>
				{t('hidden_bar', { total })}
			</Collapsible.Trigger>
			<span className="max-md:order-last max-md:basis-full max-md:text-xs">
				{selected > 0 ? t('hidden_still_simmed', { selected }) : t('hidden_none_selected')}
			</span>
			{/* A link button takes no pointer while it is off, so the press would fall through to the label and toggle the sheet. */}
			<Button
				variant="link"
				size="sm"
				className="relative ms-auto disabled:pointer-events-auto"
				disabled={selected === 0}
				onClick={() => onItemsSelectedChange(dropsSelectableIds(hidden), false)}>
				{t('clear_hidden')}
			</Button>
			<Icon name={open ? 'chevron-down' : 'chevron-up'} fixedWidth className="shrink-0" />
		</div>
	);
};

// The open entry's items, with a bar pinned under them that counts the ones the filters hide and opens them in a sheet
// over the list's lower part, the rest of the list dimmed and inert behind a backdrop that closes the sheet.
export const DropsItemsList = ({ shown, hidden, sheetOpen, onSheetOpenChange, sourcesOf, onItemsSelectedChange, medium }: DropsItemsListProps) => {
	const listRef = useRef<HTMLDivElement>(null);
	const sheetRef = useRef<HTMLDivElement>(null);
	const sheetLabelId = useId();
	const [paneRef, { width }] = useMeasure<HTMLDivElement>();
	const columns = Math.max(1, Math.min(MAX_COLUMNS, Math.floor(width / COLUMN_MIN_WIDTH)));
	const rows = (items: readonly DropsItem[], getScrollElement: () => HTMLElement | null) => (
		<VirtualList
			count={Math.ceil(items.length / columns)}
			rowHeight={ROW_HEIGHT}
			getScrollElement={getScrollElement}
			renderRow={index => (
				<div className="grid h-full gap-x-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
					{items.slice(index * columns, (index + 1) * columns).map(entry => (
						<DropsItemRow
							key={entry.item.id}
							entry={entry}
							sources={sourcesOf(entry)}
							onItemsSelectedChange={onItemsSelectedChange}
							medium={medium}
						/>
					))}
				</div>
			)}
		/>
	);

	return (
		<Collapsible.Root open={sheetOpen} onOpenChange={open => onSheetOpenChange(open)} className="flex min-h-0 flex-1 flex-col">
			<div ref={paneRef} className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
				{shown.length === 0 ? (
					<p className="mb-0 text-sm text-gray-400">{t(hidden.length === 0 ? 'no_match' : 'hidden_all')}</p>
				) : (
					<div
						ref={listRef}
						inert={sheetOpen}
						className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
						data-testid="drops-item-list"
						tabIndex={0}
						onKeyDown={keepArrows}>
						{rows(shown, () => listRef.current)}
					</div>
				)}
				{/* Base UI unmounts the panel when its own fade ends, so the sheet's slide lasts as long as --transition-fade. */}
				<Collapsible.Panel className="group/sheet absolute inset-0 fade-in-out motion-reduce:transition-none">
					<div
						aria-hidden
						className="absolute inset-0 bg-black/50"
						data-testid="drops-items-hidden-backdrop"
						onClick={() => onSheetOpenChange(false)}
					/>
					<div
						ref={sheetRef}
						role="region"
						aria-labelledby={sheetLabelId}
						className="absolute inset-x-0 bottom-0 h-3/5 overflow-x-hidden overflow-y-auto border-t border-border bg-background transition-transform duration-150 ease-out group-data-ending-style/sheet:translate-y-full group-data-starting-style/sheet:translate-y-full motion-reduce:transition-none"
						tabIndex={0}
						onKeyDown={keepArrows}>
						{rows(hidden, () => sheetRef.current)}
					</div>
				</Collapsible.Panel>
			</div>
			{hidden.length > 0 && <HiddenBar hidden={hidden} open={sheetOpen} onItemsSelectedChange={onItemsSelectedChange} labelId={sheetLabelId} />}
		</Collapsible.Root>
	);
};
