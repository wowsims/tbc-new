import { useSavedPanel } from '@features/hooks/useSavedPanel';
import { SavedDataTransfer } from '@features/saved-data-transfer/components/SavedDataTransfer';
import { applySavedSettings } from '@features/settings/model/saved_settings';
import i18n from '@i18n/config';
import { useSimHost, useSpecPresets } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import { SavedDataPanel } from '@ui-kit/SavedDataPanel';
import { useMemo } from 'react';

import { useCurrentSettings } from '../../hooks/useCurrentSettings';
import { useSavedSettings } from '../../hooks/useSavedSettings';
import { serializeSettings, settingsPresets } from './utils';

export const SavedSettings = () => {
	const host = useSimHost();
	const presets = useSpecPresets();
	const ready = useSimReady();

	const label = i18n.t('settings_tab.saved_settings.settings');

	const savedDataPresets = useMemo(() => (ready ? settingsPresets(presets, host) : []), [ready, host, presets]);

	const settings = useCurrentSettings();

	const storage = useSavedSettings();
	const panel = useSavedPanel({
		label,
		storage,
		current: settings,
		serialize: serializeSettings,
		load: entry => applySavedSettings(host, entry.data),
	});

	return (
		<SavedDataPanel
			title={i18n.t('settings_tab.saved_settings.title')}
			nameLabel={i18n.t('settings_tab.saved_settings.settings_name')}
			saveButtonText={i18n.t('settings_tab.saved_settings.save_settings')}
			presets={savedDataPresets}
			headerChildren={<SavedDataTransfer type="settings" label={label} storage={storage} presets={savedDataPresets} />}
			{...panel}
		/>
	);
};
