import { encounterPresets } from '@features/encounter/components/SavedEncounter/utils';
import { useCurrentEncounter } from '@features/encounter/hooks/useCurrentEncounter';
import { useSavedEncounter } from '@features/encounter/hooks/useSavedEncounter';
import { cardTag } from '@features/settings/model/card_summaries';
import { useSimHost, useSpecPresets } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import { useMemo } from 'react';

/** The name of the saved encounter or encounter preset that the Saved Encounters panel marks as loaded. */
export const useEncounterTag = (lastUsed: string | undefined): string | undefined => {
	const host = useSimHost();
	const specPresets = useSpecPresets();
	const ready = useSimReady();
	const { entries } = useSavedEncounter();
	const { isActive } = useCurrentEncounter();
	// Some presets take their targets from the database.
	const presets = useMemo(() => (ready ? encounterPresets(specPresets, host) : []), [ready, specPresets, host]);
	return useMemo(() => cardTag(lastUsed, entries, presets, isActive), [lastUsed, entries, presets, isActive]);
};
