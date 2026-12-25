import { SavedSettings } from '@generated/proto/ui';
import { isJsonObject } from '@protobuf-ts/runtime';
import { fromJsonLenient } from '@sim/proto/lenient_json';
import { currentUnitStatsJson } from '@sim/proto/stats';
import { migrateConsumes } from '@sim/settings/migrate_consumes';
import type { SavedDataCodec } from '@ui-kit/hooks/useSavedData';

import { groupOf, groupRecord, type SettingsGroup } from './settings_groups';

// Settings saved in an older form match the live ones once the swap's bonus stats are in the current form.
export const savedSettingsCodec: SavedDataCodec<SavedSettings> = {
	toJson: settings => SavedSettings.toJson(settings),
	fromJson: json => {
		const settings = fromJsonLenient(SavedSettings, json);
		// An entry states no version, so its consumes are migrated by what they hold.
		if (settings.consumables) settings.consumables = migrateConsumes(settings.consumables);
		return settings;
	},
	migrate: json => {
		if (!isJsonObject(json) || !isJsonObject(json.itemSwap) || !json.itemSwap.prepullBonusStats) return json;
		return { ...json, itemSwap: { ...json.itemSwap, prepullBonusStats: currentUnitStatsJson(json.itemSwap.prepullBonusStats) } };
	},
};

// An entry of one group's list holds that group's fields alone, whatever else its JSON holds.
const GROUP_CODECS = groupRecord((group): SavedDataCodec<SavedSettings> => ({
	...savedSettingsCodec,
	fromJson: json => groupOf(savedSettingsCodec.fromJson(json), group),
}));

export const savedGroupCodec = (group: SettingsGroup): SavedDataCodec<SavedSettings> => GROUP_CODECS[group];
