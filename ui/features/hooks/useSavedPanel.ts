import { useSimHost } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import type { PresetBase } from '@sim/presets/types';
import type { IndividualSimHost } from '@sim/sim_host';
import type { IndividualSimUIConfig } from '@sim/spec_config';
import type { UseSavedDataResult } from '@ui-kit/hooks/useSavedData';
import type { SavedDataPanelEntry, SavedDataPanelProps } from '@ui-kit/SavedDataPanel';
import { useCallback, useMemo, useRef } from 'react';

import { trackEvent } from '../../tracking/utils';
import { useReadyPresets } from './useReadyPresets';

export type SpecPresets = Readonly<IndividualSimUIConfig<any>['presets']>;

export interface SavedPanelOptions<T> {
	label: string;
	storage: UseSavedDataResult<T>;
	current: T | null;
	serialize: (data: T) => string;
	load: (entry: SavedDataPanelEntry<T>, host: IndividualSimHost<any>) => void;
	// The spec's presets for this slot. A module-level function, so its identity is stable.
	presets?: (specPresets: SpecPresets, host: IndividualSimHost<any>) => Array<SavedDataPanelEntry<T>>;
	/** Called with the name of the entry just loaded or saved. */
	onUse?: (name: string) => void;
}

export type SavedPanelProps<T> = Pick<SavedDataPanelProps<T>, 'label' | 'presets' | 'userData' | 'currentJson' | 'onLoad' | 'onSave' | 'onDelete'>;

/** A spec preset as an entry of the panel, off while its `enableWhen` says no. */
export const presetEntry = <T>(preset: PresetBase, data: T, serialize: (data: T) => string, player: Player<any>): SavedDataPanelEntry<T> => ({
	name: preset.name,
	data,
	json: serialize(data),
	tooltip: preset.tooltip,
	isPreset: true,
	disabled: !!preset.enableWhen && !preset.enableWhen(player),
	afterLoad: () => preset.onLoad?.(player),
});

/** Everything a `SavedDataPanel` needs but its labels: the presets, the user's entries and the three actions. */
export const useSavedPanel = <T>({ label, storage, current, serialize, load, presets: buildPresets, onUse }: SavedPanelOptions<T>): SavedPanelProps<T> => {
	const host = useSimHost();
	const { entries: userData, save, remove } = storage;

	const currentRef = useRef(current);
	currentRef.current = current;
	const loadRef = useRef(load);
	loadRef.current = load;

	const presets = useReadyPresets(buildPresets);

	const currentJson = useMemo(() => (current ? serialize(current) : ''), [current, serialize]);

	const onLoad = useCallback(
		(entry: SavedDataPanelEntry<T>) => {
			loadRef.current(entry, host);
			onUse?.(entry.name);
			trackEvent({ action: 'settings', category: 'load', label });
		},
		[label, host, onUse],
	);

	const onSave = useCallback(
		(name: string) => {
			const data = currentRef.current;
			if (data === null) return;
			save(name, data);
			onUse?.(name);
			trackEvent({ action: 'settings', category: 'save', label });
		},
		[label, save, onUse],
	);

	const onDelete = useCallback(
		(entry: SavedDataPanelEntry<T>) => {
			remove(entry.name);
			trackEvent({ action: 'settings', category: 'delete', label });
		},
		[label, remove],
	);

	return { label, presets, userData, currentJson, onLoad, onSave, onDelete };
};
