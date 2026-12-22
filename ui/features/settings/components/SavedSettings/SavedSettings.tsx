import { useSavedPanel } from '@features/hooks/useSavedPanel';
import { SavedDataTransfer } from '@features/saved-data-transfer/components/SavedDataTransfer';
import i18n from '@i18n/config';
import { SavedDataPanel } from '@ui-kit/SavedDataPanel';

import { useCurrentSettings } from '../../hooks/useCurrentSettings';
import { useSavedSettings } from '../../hooks/useSavedSettings';
import { loadSettings, serializeSettings, settingsPresets } from './utils';

export const SavedSettings = () => {
	const storage = useSavedSettings();
	const panel = useSavedPanel({
		label: i18n.t('settings_tab.saved_settings.settings'),
		storage,
		current: useCurrentSettings(),
		serialize: serializeSettings,
		load: loadSettings,
		presets: settingsPresets,
	});

	return (
		<SavedDataPanel
			title={i18n.t('settings_tab.saved_settings.title')}
			nameLabel={i18n.t('settings_tab.saved_settings.settings_name')}
			saveButtonText={i18n.t('settings_tab.saved_settings.save_settings')}
			headerChildren={<SavedDataTransfer type="settings" label={panel.label} storage={storage} presets={panel.presets} />}
			{...panel}
		/>
	);
};
