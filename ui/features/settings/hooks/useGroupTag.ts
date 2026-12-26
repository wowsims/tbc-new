import { cardTag } from '@features/settings/model/card_summaries';
import type { SettingsGroup } from '@features/settings/model/settings_groups';
import { useSimHost, useSpecPresets } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import { useMemo } from 'react';

import { groupPresets, isActiveSettings } from '../components/SavedSettings/utils';
import { useCurrentGroup } from './useCurrentSettings';
import { useSavedGroup } from './useSavedSettings';

/** The name of the group's save or preset that the group's current part equals. */
export const useGroupTag = (group: SettingsGroup, lastUsed: string | undefined): string | undefined => {
	const host = useSimHost();
	const specPresets = useSpecPresets();
	const ready = useSimReady();
	const current = useCurrentGroup(group);
	const { entries } = useSavedGroup(group);
	const presets = useMemo(() => (ready ? groupPresets(group)(specPresets, host) : []), [ready, group, specPresets, host]);
	return useMemo(() => cardTag(lastUsed, entries, presets, isActiveSettings(group, current)), [lastUsed, entries, presets, group, current]);
};
