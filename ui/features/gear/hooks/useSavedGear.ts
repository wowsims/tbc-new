import { SavedGearSet } from '@generated/proto/ui';
import { isJsonObject } from '@protobuf-ts/runtime';
import { useSimHost } from '@sim/context/SimHostContext';
import { currentUnitStatsJson } from '@sim/proto/stats';
import type { SavedDataCodec } from '@ui-kit/hooks/useSavedData';
import { useSavedData } from '@ui-kit/hooks/useSavedData';

// A set saved in an older form matches the gear it holds once its bonus stats are in the current form.
const savedGearCodec: SavedDataCodec<SavedGearSet> = {
	toJson: gearSet => SavedGearSet.toJson(gearSet),
	fromJson: json => SavedGearSet.fromJson(json, { ignoreUnknownFields: true }),
	migrate: json => (isJsonObject(json) && json.bonusStatsStats ? { ...json, bonusStatsStats: currentUnitStatsJson(json.bonusStatsStats) } : json),
};

export const useSavedGear = () => useSavedData(useSimHost().getSavedGearStorageKey(), savedGearCodec);
