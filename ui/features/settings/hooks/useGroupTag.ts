import { useReadyPresets } from '@features/hooks/useReadyPresets';
import { cardTag } from '@features/settings/model/card_summaries';
import type { SettingsGroup } from '@features/settings/model/settings_groups';
import { useMemo } from 'react';

import { groupPresets, isActiveSettings } from '../components/SavedSettings/utils';
import { useCurrentGroup } from './useCurrentSettings';
import { useSavedGroup } from './useSavedSettings';

/** The name of the group's save or preset that the group's current part equals. */
export const useGroupTag = (group: SettingsGroup, lastUsed: string | undefined): string | undefined => {
	const current = useCurrentGroup(group);
	const { entries } = useSavedGroup(group);
	const presets = useReadyPresets(groupPresets(group));
	return useMemo(() => cardTag(lastUsed, entries, presets, isActiveSettings(group, current)), [lastUsed, entries, presets, group, current]);
};
