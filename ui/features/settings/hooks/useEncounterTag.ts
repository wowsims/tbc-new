import { encounterPresets } from '@features/encounter/components/SavedEncounter/utils';
import { useCurrentEncounter } from '@features/encounter/hooks/useCurrentEncounter';
import { useSavedEncounter } from '@features/encounter/hooks/useSavedEncounter';
import { cardTag } from '@features/settings/model/card_summaries';
import { useSpecPresets } from '@sim/context/SimHostContext';
import { useMemo } from 'react';

/** The name of the saved encounter or encounter preset that the Saved Encounters panel marks as loaded. */
export const useEncounterTag = (lastUsed: string | undefined): string | undefined => {
	const specPresets = useSpecPresets();
	const { entries } = useSavedEncounter();
	const { isActive } = useCurrentEncounter();
	const presets = useMemo(() => encounterPresets(specPresets), [specPresets]);
	return useMemo(() => cardTag(lastUsed, entries, presets, isActive), [lastUsed, entries, presets, isActive]);
};
