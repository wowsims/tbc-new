import { useSavedGear } from '@features/gear/hooks/useSavedGear';
import { ItemSlot } from '@generated/proto/common';
import { useSimHost, useSpecPresets } from '@sim/context/SimHostContext';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { useSimReady } from '@sim/hooks/useSimReady';
import { useSimStore } from '@sim/hooks/useSimStore';
import type { Gear } from '@sim/proto/gear';
import { useMemo } from 'react';
import { useStore } from 'zustand';

import { bisTagPhaseFor, poolFor, presetsWithPhase, twinIdsFor } from '../model/data/data';
import type { ContentPhase } from '../model/engine/types';
import type { RunSettings } from '../model/run_state';
import {
	bisHeadingIndex,
	effectiveExcludedSources,
	eligibleCountOf,
	type GearSetSelection,
	gearSetSelection,
	runSettingsOf,
	type SettingsOffer,
	settingsOffer,
} from '../model/settings_pool';
import { appliedSettings, type SettingsScope } from '../model/settings_state';
import { specIdFor } from '../model/spec_id';
import { selectSettledPhase, type UpgradesStore } from '../model/upgrades_store';
import { useUpgradesStoreApi } from './useUpgradesStore';

export type UpgradesSettings = Omit<GearSetSelection, 'selectedItemIds'> & {
	runSettings: RunSettings;
	sources: SettingsOffer['sources'];
	bisHeadingsOf: (itemId: number) => readonly string[];
	excludedSources: readonly string[];
	prune: boolean;
	eligibleCount: number;
	store: UpgradesStore;
	toggleExcludedSource: (key: string) => void;
	toggleGearSet: (key: string) => void;
	setPrune: (prune: boolean) => void;
	setIterations: (iterations: number) => void;
};

export function useUpgradesSettings(): UpgradesSettings {
	const host = useSimHost();
	const specId = specIdFor(host.player.getSpec());
	const phase = useSimStore('phase') as ContentPhase;
	const wornGear: Gear | undefined = usePlayerStore('gear');
	const wornMainHandId = wornGear?.getEquippedItem(ItemSlot.ItemSlotMainHand)?.id;
	const presets = useSpecPresets().gear;
	const ready = useSimReady();
	const saved = useSavedGear().entries;
	const store = useUpgradesStoreApi();
	const stored = useStore(store, state => state.settings);
	const toggleExcludedSource = useStore(store, state => state.toggleExcludedSource);
	const toggleGearSet = useStore(store, state => state.toggleGearSet);
	const setPrune = useStore(store, state => state.setPrune);
	const setIterations = useStore(store, state => state.setIterations);

	const phasedPresets = useMemo(() => (ready ? presetsWithPhase(host, presets) : presets), [ready, host, presets]);
	const offer = useMemo(
		() =>
			settingsOffer({
				pool: specId && ready ? poolFor(host, phasedPresets, phase) : [],
				presets: phasedPresets,
				savedGearSets: saved.map(entry => ({ name: entry.name, gear: entry.data.gear })),
				bisTagPhase: specId && ready ? bisTagPhaseFor(host, phasedPresets, phase)?.tagsFromPhase : undefined,
				twins: specId && ready ? twinIdsFor(host) : undefined,
			}),
		[specId, ready, host, phase, phasedPresets, saved],
	);
	const rankedPhase = useStore(store, selectSettledPhase) ?? phase;
	const bisHeadingsOf = useMemo(
		() => bisHeadingIndex(offer.gearSetOptions, specId && ready ? bisTagPhaseFor(host, phasedPresets, rankedPhase)?.tagsFromPhase : undefined),
		[offer.gearSetOptions, specId, ready, host, phasedPresets, rankedPhase],
	);
	const scope = useMemo(
		(): SettingsScope | undefined =>
			specId ? { specPhase: `${specId}:${phase}`, defaultGearSetKeys: offer.defaultGearSetKeys, poolSourceKeys: offer.sourceKeys } : undefined,
		[specId, phase, offer],
	);
	const applied = useMemo(() => appliedSettings(stored, scope), [stored, scope]);
	const effectiveSettings = useMemo(
		() => ({ ...applied, excludedSources: effectiveExcludedSources(applied.excludedSources, offer.sourceKeys) }),
		[applied, offer.sourceKeys],
	);
	const selection = useMemo(() => gearSetSelection(offer, effectiveSettings.selectedSetKeys, phase), [offer, effectiveSettings.selectedSetKeys, phase]);
	const runSettings = useMemo(() => runSettingsOf(selection, effectiveSettings), [selection, effectiveSettings]);
	const { excludedSources } = effectiveSettings;
	const effectivePrune = runSettings.prune ?? false;
	const eligibleCount = useMemo(
		() =>
			eligibleCountOf(offer, { excludedSources, selectedGearSetItemIds: selection.selectedItemIds, prune: effectivePrune }, phase, {
				spec: specId,
				wornMainHandId,
			}),
		[offer, excludedSources, selection, effectivePrune, phase, specId, wornMainHandId],
	);

	return useMemo(
		(): UpgradesSettings => ({
			selectedGearSets: selection.selectedGearSets,
			selectedKeys: selection.selectedKeys,
			chips: selection.chips,
			runSettings,
			sources: offer.sources,
			bisHeadingsOf,
			excludedSources,
			prune: effectiveSettings.prune,
			eligibleCount,
			store,
			toggleExcludedSource: key => toggleExcludedSource(key, scope),
			toggleGearSet: key => toggleGearSet(key, scope),
			setPrune: prune => setPrune(prune, scope),
			setIterations: iterations => setIterations(iterations, scope),
		}),
		[
			selection,
			runSettings,
			offer,
			bisHeadingsOf,
			excludedSources,
			effectiveSettings.prune,
			eligibleCount,
			store,
			scope,
			toggleExcludedSource,
			toggleGearSet,
			setPrune,
			setIterations,
		],
	);
}
