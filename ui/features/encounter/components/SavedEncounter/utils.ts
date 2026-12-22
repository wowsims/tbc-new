import type { SpecPresets } from '@features/hooks/useSavedPanel';
import { SavedEncounter } from '@generated/proto/ui';
import type { Encounter } from '@sim/raid/encounter';
import type { IndividualSimHost } from '@sim/sim_host';
import type { SavedDataPanelEntry } from '@ui-kit/SavedDataPanel';

export const encounterData = (encounter: Encounter): SavedEncounter => SavedEncounter.create({ encounter: encounter.toProto() });

export const serializeEncounter = (data: SavedEncounter): string => JSON.stringify(SavedEncounter.toJson(data));

export const encounterPresets = (presets: SpecPresets): Array<SavedDataPanelEntry<SavedEncounter>> =>
	(presets.encounters ?? []).map(({ name, encounter, tooltip }) => {
		const data = SavedEncounter.create({ encounter });
		return { name, data, json: serializeEncounter(data), tooltip, isPreset: true };
	});

export const loadEntry = ({ data }: SavedDataPanelEntry<SavedEncounter>, { sim }: IndividualSimHost<any>) => sim.encounter.fromProto(data.encounter!);
