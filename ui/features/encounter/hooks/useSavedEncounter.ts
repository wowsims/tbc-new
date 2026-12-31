import { SavedEncounter } from '@generated/proto/ui';
import { useSimHost } from '@sim/context/SimHostContext';
import type { SavedDataCodec } from '@ui-kit/hooks/useSavedData';
import { useSavedData } from '@ui-kit/hooks/useSavedData';

// Lenient so an entry saved with fields the protos no longer list (the dropped execute bands) still loads.
export const savedEncounterCodec: SavedDataCodec<SavedEncounter> = {
	toJson: encounter => SavedEncounter.toJson(encounter),
	fromJson: json => SavedEncounter.fromJson(json, { ignoreUnknownFields: true }),
};

export const useSavedEncounter = () => useSavedData(useSimHost().getSavedEncounterStorageKey(), savedEncounterCodec);
