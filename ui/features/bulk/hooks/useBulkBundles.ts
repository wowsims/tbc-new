import { useSavedRotation } from '@features/apl/hooks/useSavedRotation';
import { useSavedGear } from '@features/gear/hooks/useSavedGear';
import { useCurrentSettings } from '@features/settings/hooks/useCurrentSettings';
import { useSavedSettings } from '@features/settings/hooks/useSavedSettings';
import { useSavedTalents } from '@features/talents/hooks/useSavedTalents';
import { APLRotation } from '@generated/proto/apl';
import type { BulkBuildBundle } from '@generated/proto/ui';
import { usePlayer, useSimHost, useSpecPresets } from '@sim/context/SimHostContext';
import { useAplRotation } from '@sim/hooks/useAplRotation';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { useSimReady } from '@sim/hooks/useSimReady';
import { useMemo } from 'react';

import type { BulkBundleParts, CurrentBundle } from '../model/builds/bundles';
import { type BulkGearSets, bulkGearSets } from '../model/builds/gear_sets';
import { bulkRotationEntries } from '../model/builds/rotations';
import { bulkSettingsEntries } from '../model/builds/settings_entries';
import { bulkTalentEntries } from '../model/builds/talents';
import { useBulkState } from './useBulkState';

const NO_GEAR_SETS: BulkGearSets = { gearSets: [], unavailableGearSets: [] };

// The same sources the batch resolves when it starts. The gear sets are looked up in the database, so there are none
// until the sim is ready.
export const useBulkBundles = (): {
	ready: boolean;
	current: CurrentBundle;
	parts: BulkBundleParts;
	bundles: readonly BulkBuildBundle[];
	currentChecked: boolean;
} => {
	const host = useSimHost();
	const player = usePlayer();
	const ready = useSimReady();
	const presets = useSpecPresets();
	const { entries: savedGear } = useSavedGear();
	const { entries: savedTalents } = useSavedTalents();
	const { entries: savedRotations } = useSavedRotation();
	const { entries: savedSettings } = useSavedSettings();
	const bundles = useBulkState(slice => slice.bundles);
	const currentChecked = useBulkState(slice => slice.currentBundleChecked);
	const gear = usePlayerStore('gear');
	const bonusStats = usePlayerStore('bonusStats');
	const talentsString = usePlayerStore('talentsString');
	const rotation = useAplRotation(live => APLRotation.clone(live));
	const settings = useCurrentSettings();

	const current = useMemo(
		(): CurrentBundle => ({ gear, bonusStats, talentsString, rotation, settings }),
		[gear, bonusStats, talentsString, rotation, settings],
	);
	const { gearSets, unavailableGearSets } = useMemo(
		() => (ready ? bulkGearSets(presets.gear, savedGear, player) : NO_GEAR_SETS),
		[ready, presets, savedGear, player],
	);
	const talents = useMemo(() => bulkTalentEntries(presets.talents, savedTalents), [presets, savedTalents]);
	const rotations = useMemo(() => bulkRotationEntries(presets.rotations, savedRotations), [presets, savedRotations]);
	// The settings presets bake the live settings into the item swap presets, which read the database.
	const settingsEntries = useMemo(() => (ready ? bulkSettingsEntries(presets, savedSettings, host) : []), [ready, presets, savedSettings, host]);
	const parts = useMemo(
		(): BulkBundleParts => ({ gearSets, unavailableGearSets, talents, rotations, settings: settingsEntries }),
		[gearSets, unavailableGearSets, talents, rotations, settingsEntries],
	);

	return { ready, current, parts, bundles, currentChecked };
};
