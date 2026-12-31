import type { SpecPresets } from '@features/hooks/useSavedPanel';
import { applySavedSettings, readSavedSettings } from '@features/settings/model/saved_settings';
import { groupOf, groupRecord, mergeSettings, presetsOfGroup, type SettingsGroup, withCleared } from '@features/settings/model/settings_groups';
import { Player } from '@generated/proto/api';
import { ItemSlot, ItemSpec, ItemSwap } from '@generated/proto/common';
import { SavedSettings } from '@generated/proto/ui';
import { withLiveSpecOptions, withSpec } from '@sim/proto/spec_functions';
import { Stats } from '@sim/proto/stats';
import type { IndividualSimHost } from '@sim/sim_host';
import { getEnumValues } from '@sim/utils/collections';
import type { SavedDataPanelEntry } from '@ui-kit/SavedDataPanel';

export const serializeSettings = (data: SavedSettings): string => JSON.stringify(SavedSettings.toJson(data));

/** `swapOnly`: an item swap preset, which states the swap set alone. The rest of its data is the live settings as the presets were built. */
export interface SettingsEntry extends SavedDataPanelEntry<SavedSettings> {
	swapOnly?: boolean;
}

const settingsPresets = (presets: ReturnType<typeof presetsOfGroup>, host: IndividualSimHost<any>): Array<Omit<SettingsEntry, 'json'>> => {
	const settingsEntries = presets.settings.map(settings => {
		const data = SavedSettings.create({
			race: settings.race,
			raidBuffs: settings.raidBuffs,
			partyBuffs: settings.partyBuffs,
			playerBuffs: settings.buffs,
			debuffs: settings.debuffs,
			consumables: settings.consumables,
			professions:
				settings.playerOptions?.profession1 && settings.playerOptions?.profession2
					? [settings.playerOptions.profession1, settings.playerOptions.profession2]
					: undefined,
			shattFaction: settings.playerOptions?.shattFaction,
			distanceFromTarget: settings.playerOptions?.distanceFromTarget,
			reactionTimeMs: settings.playerOptions?.reactionTimeMs,
			reactionTimeMaxMs: settings.playerOptions?.reactionTimeMaxMs,
			channelClipDelayMs: settings.playerOptions?.channelClipDelayMs,
			channelClipDelayMaxMs: settings.playerOptions?.channelClipDelayMaxMs,
			inFrontOfTarget: settings.playerOptions?.inFrontOfTarget,
			enableItemSwap: settings.playerOptions?.enableItemSwap,
			itemSwap: settings.playerOptions?.itemSwap,
			spec: settings.specOptions
				? withSpec(host.player.getSpec(), Player.create(), { ...host.player.specTypeFunctions.optionsCreate(), ...settings.specOptions }).spec
				: undefined,
		});
		return { name: settings.name, data, tooltip: settings.tooltip, isPreset: true };
	});
	const itemSwapEntries = presets.itemSwaps.map(presetItemSwap => {
		// Without spec options, so loading one keeps the live ones.
		const data = SavedSettings.create({
			...readSavedSettings(host),
			enableItemSwap: true,
			itemSwap: presetItemSwap.itemSwap,
			spec: { oneofKind: undefined },
		});
		return { name: presetItemSwap.name, data, tooltip: presetItemSwap.tooltip, isPreset: true, swapOnly: true };
	});
	return [...settingsEntries, ...itemSwapEntries];
};

type GroupPresets = (presets: SpecPresets, host: IndividualSimHost<any>) => Array<SettingsEntry>;

const buildGroupPresets =
	(group: SettingsGroup): GroupPresets =>
	(presets, host) =>
		settingsPresets(presetsOfGroup(presets, group), host).map(entry => {
			const data = groupOf(entry.data, group);
			return { ...entry, data, json: serializeSettings(data) };
		});

const GROUP_PRESETS = groupRecord(buildGroupPresets);

export const groupPresets = (group: SettingsGroup): GroupPresets => GROUP_PRESETS[group];

// The live item swap lists every slot and its bonus stats, which a preset may leave out.
const withWholeItemSwap = (settings: SavedSettings): SavedSettings => ({
	...settings,
	itemSwap: ItemSwap.create({
		items: getEnumValues<ItemSlot>(ItemSlot).map(slot => settings.itemSwap?.items[slot] ?? ItemSpec.create()),
		prepullBonusStats: Stats.fromProto(settings.itemSwap?.prepullBonusStats).toProto(),
	}),
});

// A Character entry without spec options for the live spec keeps the live ones.
const asLoaded = (group: SettingsGroup, settings: SavedSettings, live: SavedSettings | null): SavedSettings => {
	const part = groupOf(withCleared(settings), group);
	return group === 'character' ? withLiveSpecOptions(withWholeItemSwap(part), live) : part;
};

// What an entry sets. An item swap preset leaves everything but the swap set as it is.
const statedBy = ({ data, swapOnly }: Pick<SettingsEntry, 'data' | 'swapOnly'>, live: SavedSettings | null): SavedSettings =>
	swapOnly && live ? { ...live, enableItemSwap: data.enableItemSwap, itemSwap: data.itemSwap } : data;

/**
 * Whether an entry, as loading it would leave the group, equals the group's current part. An imbue the equipped weapon
 * cannot take still counts, though loading drops it.
 */
export const isActiveSettings = (group: SettingsGroup, current: SavedSettings | null) => {
	const currentJson = current && serializeSettings(current);
	return (entry: Pick<SettingsEntry, 'data' | 'swapOnly'>): boolean => serializeSettings(asLoaded(group, statedBy(entry, current), current)) === currentJson;
};

export const loadGroup =
	(group: SettingsGroup) =>
	(entry: SettingsEntry, host: IndividualSimHost<any>): void => {
		const live = readSavedSettings(host);
		applySavedSettings(host, mergeSettings(live, { [group]: statedBy(entry, live) }));
	};
