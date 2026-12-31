import type { SpecPresets } from '@features/hooks/useSavedPanel';
import { HealingModel } from '@generated/proto/common';
import { SavedEncounter } from '@generated/proto/ui';
import type { Encounter } from '@sim/raid/encounter';
import type { IndividualSimHost } from '@sim/sim_host';
import type { SavedDataPanelEntry } from '@ui-kit/SavedDataPanel';

import { isLoadedEncounter, loadEncounter, presetEncounters } from '../../model/encounter_list';

// The entry a save writes. Only a tank's healing is part of its encounter.
export const encounterData = (encounter: Encounter, { player }: IndividualSimHost<any>): SavedEncounter =>
	SavedEncounter.create({ encounter: encounter.toProto(), healingModel: player.playerSpec.isTankSpec ? player.getHealingModel() : undefined });

export const serializeEncounter = (data: SavedEncounter): string => JSON.stringify(SavedEncounter.toJson(data));

// Whether the entry is loaded as it stands. A tank's live healing model counts too, unless the entry holds none.
export const isActiveEncounter = ({ encounter, healingModel }: SavedEncounter, live: SavedEncounter): boolean =>
	!!encounter &&
	isLoadedEncounter(encounter, live.encounter!) &&
	(!live.healingModel || !healingModel || HealingModel.equals(healingModel, live.healingModel));

export const encounterPresets = (presets: SpecPresets, host: IndividualSimHost<any>): Array<SavedDataPanelEntry<SavedEncounter>> =>
	presetEncounters(presets.encounters, host.sim).map(({ name, encounter, tooltip, healingModel }) => {
		const data = SavedEncounter.create({ encounter, healingModel });
		return {
			name,
			data,
			json: serializeEncounter(data),
			tooltip,
			isPreset: true,
		};
	});

export const loadEntry = ({ data }: SavedDataPanelEntry<SavedEncounter>, host: IndividualSimHost<any>) =>
	loadEncounter(host, { encounter: data.encounter!, healingModel: data.healingModel });
