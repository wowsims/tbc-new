import { SavedSettings } from '@generated/proto/ui';
import { isJsonObject } from '@protobuf-ts/runtime';
import { fromJsonLenient } from '@sim/proto/lenient_json';
import { currentUnitStatsJson } from '@sim/proto/stats';
import { imbuesPerWeaponSet } from '@sim/settings/imbue_migration';
import { migrateConsumes } from '@sim/settings/migrate_consumes';
import type { SavedDataCodec } from '@ui-kit/hooks/useSavedData';

import { groupOf, groupRecord, type SettingsGroup } from './settings_groups';

// An entry says how old it is only by the version of its swap's bonus stats.
const PER_SET_IMBUES_VERSION = 16;

// Settings saved in an older form match the live ones once the swap's bonus stats are in the current form and each weapon
// set has its own imbues.
export const savedSettingsCodec: SavedDataCodec<SavedSettings> = {
	toJson: settings => SavedSettings.toJson(settings),
	fromJson: json => {
		const settings = fromJsonLenient(SavedSettings, json);
		// An entry states no version, so its consumes are migrated by what they hold.
		if (settings.consumables) settings.consumables = migrateConsumes(settings.consumables);
		return settings;
	},
	migrate: json => {
		if (!isJsonObject(json) || !isJsonObject(json.itemSwap) || !isJsonObject(json.itemSwap.prepullBonusStats)) return json;
		const { consumables } = json;
		const { prepullBonusStats } = json.itemSwap;
		const sharedImbues = Number(prepullBonusStats.apiVersion ?? 0) < PER_SET_IMBUES_VERSION && isJsonObject(consumables);
		return {
			...json,
			itemSwap: { ...json.itemSwap, prepullBonusStats: currentUnitStatsJson(prepullBonusStats) },
			...(sharedImbues ? { consumables: { ...consumables, ...imbuesPerWeaponSet(consumables, json.enableItemSwap === true) } } : {}),
		};
	},
};

// An entry of one group's list holds that group's fields alone, whatever else its JSON holds.
const GROUP_CODECS = groupRecord((group): SavedDataCodec<SavedSettings> => ({
	...savedSettingsCodec,
	fromJson: json => groupOf(savedSettingsCodec.fromJson(json), group),
}));

export const savedGroupCodec = (group: SettingsGroup): SavedDataCodec<SavedSettings> => GROUP_CODECS[group];
