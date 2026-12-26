import { useSavedPanel } from '@features/hooks/useSavedPanel';
import { SavedDataTransfer } from '@features/saved-data-transfer/components/SavedDataTransfer';
import type { SettingsGroup } from '@features/settings/model/settings_groups';
import i18n from '@i18n/config';
import { useSimHost } from '@sim/context/SimHostContext';
import { SavedDataPanel } from '@ui-kit/SavedDataPanel';
import { useMemo } from 'react';

import { useCurrentGroup } from '../../hooks/useCurrentSettings';
import { useSavedGroup } from '../../hooks/useSavedSettings';
import { groupPresets, isActiveSettings, loadGroup, serializeSettings } from './utils';

export interface SavedSettingsProps {
	group: SettingsGroup;
	/** Called with the name of the entry just loaded or saved. */
	onUse?: (name: string) => void;
}

export const SavedSettings = ({ group, onUse }: SavedSettingsProps) => {
	const settings = useCurrentGroup(group);
	const storage = useSavedGroup(group);
	const gearPlanner = useSimHost().simDisabled;
	const text = (key: string) => i18n.t(`settings_tab.saved_${group}.${key}`);

	const panel = useSavedPanel({
		label: text('settings'),
		storage,
		current: settings,
		serialize: serializeSettings,
		load: loadGroup(group),
		presets: groupPresets(group),
		onUse,
	});

	const isActive = useMemo(() => isActiveSettings(group, settings), [group, settings]);

	return (
		<SavedDataPanel
			// A gear planner shows no debuffs.
			title={text(gearPlanner && group === 'buffs' ? 'title_planner' : 'title')}
			nameLabel={text('settings_name')}
			saveButtonText={text('save_settings')}
			isActive={isActive}
			headerChildren={<SavedDataTransfer type={group} label={panel.label} storage={storage} presets={panel.presets} />}
			{...panel}
		/>
	);
};
