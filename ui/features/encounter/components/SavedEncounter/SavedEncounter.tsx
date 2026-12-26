import { useSavedPanel } from '@features/hooks/useSavedPanel';
import { SavedDataTransfer } from '@features/saved-data-transfer/components/SavedDataTransfer';
import type { SavedEncounter as SavedEncounterProto } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { SavedDataPanel, type SavedDataPanelEntry } from '@ui-kit/SavedDataPanel';

import { useCurrentEncounter } from '../../hooks/useCurrentEncounter';
import { useSavedEncounter } from '../../hooks/useSavedEncounter';
import { ConnectedEncounterCard } from '../EncounterCard';
import { encounterPresets, loadEntry, serializeEncounter } from './utils';

const renderEntryTooltip = ({ name, isPreset, data }: SavedDataPanelEntry<SavedEncounterProto>) =>
	data.encounter && <ConnectedEncounterCard name={name} preset={!!isPreset} encounter={data.encounter} />;

export interface SavedEncounterProps {
	/** Called with the name of the entry just loaded or saved. */
	onUse?: (name: string) => void;
}

export const SavedEncounter = ({ onUse }: SavedEncounterProps) => {
	const storage = useSavedEncounter();
	const { current, isActive } = useCurrentEncounter();
	const panel = useSavedPanel({
		label: i18n.t('settings_tab.saved_encounters.encounter'),
		storage,
		current,
		serialize: serializeEncounter,
		load: loadEntry,
		presets: encounterPresets,
		onUse,
	});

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
