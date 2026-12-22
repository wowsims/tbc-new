import { Chip } from '@ui-kit/Chip';
import { tooltipAnchorProps } from '@ui-kit/Tooltip';
import type { ReactNode } from 'react';

import type { SavedDataPanelEntry } from './types';

export interface SavedDataChipProps<T> {
	entry: SavedDataPanelEntry<T>;
	active: boolean;
	disabled: boolean;
	deleteLabel?: string;
	deleteTooltipId?: string;
	chipTooltipId?: string;
	// Names this entry to the chip tooltip, which looks it up off the anchor.
	entryIndex?: number;
	deleteMessage?: ReactNode;
	deleteConfirmLabel?: string;
	onLoad: (entry: SavedDataPanelEntry<T>) => void;
	onDelete?: (entry: SavedDataPanelEntry<T>) => void;
}

export const SavedDataChip = <T,>({
	entry,
	active,
	disabled,
	deleteLabel,
	deleteTooltipId,
	chipTooltipId,
	entryIndex,
	deleteMessage,
	deleteConfirmLabel,
	onLoad,
	onDelete,
}: SavedDataChipProps<T>) => (
	<Chip
		label={entry.name}
		active={active}
		disabled={disabled}
		tooltip={entry.tooltip}
		chipTooltipId={chipTooltipId}
		nameProps={entryIndex === undefined ? undefined : { ...tooltipAnchorProps(chipTooltipId), 'data-entry-index': entryIndex }}
		deleteLabel={deleteLabel}
		deleteTooltipId={deleteTooltipId}
		deleteMessage={deleteMessage}
		deleteConfirmLabel={deleteConfirmLabel}
		onSelect={() => onLoad(entry)}
		onDelete={onDelete ? () => onDelete(entry) : undefined}
		testId="saved-data-set-chip"
		nameTestId="saved-data-set-name"
		deleteTestId="saved-data-set-delete"
	/>
);
