import { useSimHost, useSpecPresets } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import type { IndividualSimHost } from '@sim/sim_host';
import type { SavedDataPanelEntry } from '@ui-kit/SavedDataPanel';
import { useMemo } from 'react';

import type { SpecPresets } from './useSavedPanel';

const NO_PRESETS: Array<never> = [];

/**
 * The spec's presets for one slot, none until the sim is ready, as some read the database. `build` has to have a
 * stable identity: a new one rebuilds the presets.
 */
export const useReadyPresets = <T>(
	build: ((specPresets: SpecPresets, host: IndividualSimHost<any>) => Array<SavedDataPanelEntry<T>>) | undefined,
): Array<SavedDataPanelEntry<T>> => {
	const host = useSimHost();
	const specPresets = useSpecPresets();
	const ready = useSimReady();
	return useMemo(() => (ready && build ? build(specPresets, host) : NO_PRESETS), [ready, build, specPresets, host]);
};
