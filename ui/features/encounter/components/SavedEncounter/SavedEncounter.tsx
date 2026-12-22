import { useSavedPanel } from '@features/hooks/useSavedPanel';
import { SavedDataTransfer } from '@features/saved-data-transfer/components/SavedDataTransfer';
import { SavedEncounter as SavedEncounterProto } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { useSimHost, useSpecPresets } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import { subscribeEncounterChange } from '@sim/state/subscriptions';
import type { SavedDataPanelEntry } from '@ui-kit/SavedDataPanel';
import { SavedDataPanel } from '@ui-kit/SavedDataPanel';
import { useCallback, useMemo } from 'react';

import { useSavedEncounter } from '../../hooks/useSavedEncounter';
import { isLoadedEncounter } from '../../model/encounter_list';
import { ConnectedEncounterCard } from '../EncounterCard';
import { encounterData, serializeEncounter } from './utils';

const renderEntryTooltip = ({ name, isPreset, data }: SavedDataPanelEntry<SavedEncounterProto>) =>
	data.encounter && <ConnectedEncounterCard name={name} preset={!!isPreset} encounter={data.encounter} />;

export const SavedEncounter = () => {
	const host = useSimHost();
	const { encounter } = host.sim;
	const config = useSpecPresets();
	const ready = useSimReady();

	const label = i18n.t('settings_tab.saved_encounters.encounter');

	const presets = useMemo<Array<SavedDataPanelEntry<SavedEncounterProto>>>(
		() =>
			ready
				? (config.encounters ?? []).map(preset => {
						const data = SavedEncounterProto.create({ encounter: preset.encounter });
						return {
							name: preset.name,
							data,
							json: serializeEncounter(data),
							tooltip: preset.tooltip,
							isPreset: true,
						};
					})
				: [],
		[ready, config],
	);

	const current = useStoreSubscribe(subscribeEncounterChange(encounter), () => encounterData(encounter));

	const storage = useSavedEncounter();
	const panel = useSavedPanel({
		label,
		storage,
		current,
		serialize: serializeEncounter,
		load: entry => encounter.fromProto(entry.data.encounter!),
	});

	const isActive = useCallback(
		({ data }: SavedDataPanelEntry<SavedEncounterProto>) => !!data.encounter && isLoadedEncounter(data.encounter, current.encounter!),
		[current],
	);

	return (
		<SavedDataPanel
			title={i18n.t('settings_tab.saved_encounters.title')}
			nameLabel={i18n.t('settings_tab.saved_encounters.encounter_name')}
			saveButtonText={i18n.t('settings_tab.saved_encounters.save_encounter')}
			presets={presets}
			isActive={isActive}
			renderEntryTooltip={renderEntryTooltip}
			headerChildren={<SavedDataTransfer type="encounter" label={label} storage={storage} presets={presets} />}
			{...panel}
		/>
	);
};
