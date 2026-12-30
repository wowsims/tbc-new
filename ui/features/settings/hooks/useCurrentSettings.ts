import { readSavedSettings } from '@features/settings/model/saved_settings';
import { groupOf, type SettingsGroup } from '@features/settings/model/settings_groups';
import type { SavedSettings } from '@generated/proto/ui';
import { useSimHost } from '@sim/context/SimHostContext';
import { useReadyStoreSubscribe } from '@sim/hooks/useReadyStoreSubscribe';
import { useSimReady } from '@sim/hooks/useSimReady';
import { subscribeAll, subscribePartyBuffs, subscribePlayerField, subscribeRaidField } from '@sim/state/subscriptions';
import { useMemo, useRef } from 'react';

import { serializeSettings } from '../components/SavedSettings/utils';

// The live settings as a whole saved settings entry, or null until the sim is ready.
export const useCurrentSettings = () => {
	const host = useSimHost();
	const ready = useSimReady();

	return useReadyStoreSubscribe(
		subscribeAll([
			subscribeRaidField(host.sim.raid, 'buffs'),
			subscribeRaidField(host.sim.raid, 'debuffs'),
			subscribePartyBuffs(host.player.getParty()!),
			subscribePlayerField(host.player, 'buffs'),
			subscribePlayerField(host.player, 'consumables'),
			subscribePlayerField(host.player, 'race'),
			subscribePlayerField(host.player, 'profession1'),
			subscribePlayerField(host.player, 'profession2'),
			subscribePlayerField(host.player, 'shattFaction'),
			subscribePlayerField(host.player, 'itemSwap'),
			subscribePlayerField(host.player, 'reactionTime'),
			subscribePlayerField(host.player, 'reactionTimeMax'),
			subscribePlayerField(host.player, 'channelClipDelay'),
			subscribePlayerField(host.player, 'channelClipDelayMax'),
			subscribePlayerField(host.player, 'inFrontOfTarget'),
			subscribePlayerField(host.player, 'distanceFromTarget'),
			subscribePlayerField(host.player, 'healingModel'),
			subscribePlayerField(host.player, 'specOptions'),
		]),
		// Reaches `player.getConsumes()`, so it dereferences a null `sim.db` before the sim is ready.
		() => readSavedSettings(host),
		ready,
	);
};

// The group's part of the live settings. It keeps its identity while the part's JSON stays the same, so a change in
// another group leaves this group's panel alone.
export const useCurrentGroup = (group: SettingsGroup): SavedSettings | null => {
	const settings = useCurrentSettings();
	const last = useRef<{ json: string; part: SavedSettings } | null>(null);
	return useMemo(() => {
		if (settings === null) return null;
		const part = groupOf(settings, group);
		const json = serializeSettings(part);
		if (last.current?.json !== json) last.current = { json, part };
		return last.current.part;
	}, [settings, group]);
};
