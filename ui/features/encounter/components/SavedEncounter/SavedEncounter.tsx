import { useSavedPanel } from '@features/hooks/useSavedPanel';
import { SavedDataTransfer } from '@features/saved-data-transfer/components/SavedDataTransfer';
import type { SavedEncounter as SavedEncounterProto } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { useSim } from '@sim/context/SimHostContext';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import { subscribeEncounterChange } from '@sim/state/subscriptions';
import { SavedDataPanel, type SavedDataPanelEntry } from '@ui-kit/SavedDataPanel';
import { useCallback } from 'react';

import { useSavedEncounter } from '../../hooks/useSavedEncounter';
import { isLoadedEncounter } from '../../model/encounter_list';
import { ConnectedEncounterCard } from '../EncounterCard';
import { encounterData, encounterPresets, loadEntry, serializeEncounter } from './utils';

const renderEntryTooltip = ({ name, isPreset, data }: SavedDataPanelEntry<SavedEncounterProto>) =>
	data.encounter && <ConnectedEncounterCard name={name} preset={!!isPreset} encounter={data.encounter} />;

export const SavedEncounter = () => {
	const { encounter } = useSim();
	const storage = useSavedEncounter();
	const current = useStoreSubscribe(subscribeEncounterChange(encounter), () => encounterData(encounter));
	const panel = useSavedPanel({
		label: i18n.t('settings_tab.saved_encounters.encounter'),
		storage,
		current,
		serialize: serializeEncounter,
		load: loadEntry,
		presets: encounterPresets,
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
			isActive={isActive}
			headerChildren={<SavedDataTransfer type="encounter" label={panel.label} storage={storage} presets={panel.presets} />}
			renderEntryTooltip={renderEntryTooltip}
			{...panel}
		/>
	);
};
