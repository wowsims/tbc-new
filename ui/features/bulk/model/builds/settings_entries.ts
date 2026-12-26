import { groupPresets } from '@features/settings/components/SavedSettings/utils';
import { savedGroupCodec } from '@features/settings/model/saved_settings_codec';
import { savedGroupStorageKey, SETTINGS_GROUPS, type SettingsGroup, withCleared } from '@features/settings/model/settings_groups';
import { HealingModel, ItemSpec, Profession } from '@generated/proto/common';
import { BulkSettingsRef, SavedSettings } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { Stats } from '@sim/proto/stats';
import type { IndividualSimHost } from '@sim/sim_host';
import type { IndividualSimUIConfig } from '@sim/spec_config';
import { keyedOnce } from '@sim/utils/collections';

import type { BulkPart } from './bundles';
import { storedSavedData } from './saved_refs';

export interface BulkSettingsEntry {
	ref: BulkSettingsRef;
	name: string;
	settings: SavedSettings;
}

const entry = (name: string, preset: boolean, settings: SavedSettings): BulkSettingsEntry => ({
	ref: BulkSettingsRef.create({ name, preset }),
	name,
	settings,
});

// The group's card presets first, each cut to the group, then the user's saved entries of the group in the order the
// card's panel lists them.
export const bulkSettingsEntries = (
	group: SettingsGroup,
	presets: IndividualSimUIConfig<any>['presets'],
	saved: ReadonlyArray<{ name: string; data: SavedSettings }>,
	host: IndividualSimHost<any>,
): BulkSettingsEntry[] => [
	...groupPresets(group)(presets, host).map(({ name, data }) => entry(name, true, data)),
	...saved.map(({ name, data }) => entry(name, false, data)),
];

// Read with the panel's codec, so an entry the panel lists is pickable here too.
export const pickableBulkSettings = (host: IndividualSimHost<any>, group: SettingsGroup): BulkSettingsEntry[] =>
	bulkSettingsEntries(group, host.individualConfig.presets, storedSavedData(host, savedGroupStorageKey(host, group), savedGroupCodec(group)), host);

// As `Sim.applyBulkSettings` sends an entry: an absent message as an empty one, the item swap as the items it holds and
// its prepull bonus stats, and the two fields it never sends left out. The sim reads the item swap only while it is on.
// An entry without spec options keys without them.
export const settingsContentKey = keyedOnce((settings: SavedSettings) => {
	const itemSwap = settings.enableItemSwap ? settings.itemSwap : undefined;
	return JSON.stringify([
		SavedSettings.toJson({
			...withCleared(settings),
			professions: [settings.professions[0] || Profession.ProfessionUnknown, settings.professions[1] || Profession.ProfessionUnknown],
			itemSwap: undefined,
			healingModel: settings.healingModel ?? HealingModel.create(),
			darkIntentUptime: 0,
			challengeMode: false,
		}),
		(itemSwap?.items ?? []).flatMap((item, slot) => (item.id ? [[slot, ItemSpec.toJson(item)]] : [])),
		Stats.fromProto(itemSwap?.prepullBonusStats).toJson(),
	]);
});

// The current settings run unnamed. Every view calls them "Current settings".
export const settingsLabel = ({ isCurrent, name }: BulkPart): string => (isCurrent ? i18n.t('bulk_tab.results.current_settings') : name);

export const settingsPartsLabel = (labels: Record<SettingsGroup, string>): string => {
	const parts = SETTINGS_GROUPS.map(group => labels[group]);
	return new Set(parts).size === 1 ? parts[0] : parts.join(' / ');
};
