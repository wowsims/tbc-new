import { SavedEPWeights } from '@generated/proto/ui';
import { isJsonObject } from '@protobuf-ts/runtime';
import { useSimHost } from '@sim/context/SimHostContext';
import { currentUnitStatsJson } from '@sim/proto/stats';
import type { SavedDataCodec } from '@ui-kit/hooks/useSavedData';
import { useSavedData } from '@ui-kit/hooks/useSavedData';

// A set saved in an older form matches the weights it holds once they are in the current form.
const savedEpWeightsCodec: SavedDataCodec<SavedEPWeights> = {
	toJson: weights => SavedEPWeights.toJson(weights),
	fromJson: (json, options) => SavedEPWeights.fromJson(json, options),
	migrate: json => (isJsonObject(json) && json.epWeights ? { ...json, epWeights: currentUnitStatsJson(json.epWeights) } : json),
};

export const useSavedEpWeights = () => useSavedData(useSimHost().getSavedEPWeightsStorageKey(), savedEpWeightsCodec);
