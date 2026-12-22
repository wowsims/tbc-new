import { Chip } from '@ui-kit/Chip';
import type { ReactNode } from 'react';

import type { SavedDataPanelEntry } from './types';

export interface SavedDataChipProps<T> {
	entry: SavedDataPanelEntry<T>;
	active: boolean;
	disabled: boolean;
	deleteLabel?: string;
	deleteTooltipId?: string;
	chipTooltipId?: string;
	deleteMessage?: ReactNode;
	deleteConfirmLabel?: string;
	onLoad: (entry: SavedDataPanelEntry<T>) => void;
	onDelete?: (entry: SavedDataPanelEntry<T>) => void;
	/** The entry's place in the list a shared tooltip reads. */
	entryIndex?: number;
}

export const SavedDataChip = <T,>({
	entry,
	active,
	disabled,
	deleteLabel,
	deleteTooltipId,
	chipTooltipId,
	deleteMessage,
	deleteConfirmLabel,
	onLoad,
	onDelete,
	entryIndex,
}: SavedDataChipProps<T>) => (
	<Chip
		label={entry.name}
		active={active}
		disabled={disabled}
		tooltip={entry.tooltip}
		nameProps={entryIndex === undefined ? undefined : { 'data-entry-index': entryIndex, 'data-tooltip-id': chipTooltipId }}
		chipTooltipId={chipTooltipId}
		deleteLabel={deleteLabel}
		deleteTooltipId={deleteTooltipId}
		deleteMessage={deleteMessage}
		deleteConfirmLabel={deleteConfirmLabel}
		onSelect={() => onLoad(entry)}
		onDelete={onDelete ? () => onDelete(entry) : undefined}
	/>
);
