import { useSavedPanel } from '@features/hooks/useSavedPanel';
import { SavedDataTransfer } from '@features/saved-data-transfer/components/SavedDataTransfer';
import i18n from '@i18n/config';
import { useSimHost, useSpecPresets } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import { subscribePlayerChange } from '@sim/state/subscriptions';
import { SavedDataPanel } from '@ui-kit/SavedDataPanel';
import { useMemo } from 'react';

import { useSavedGear } from '../../hooks/useSavedGear';
import { gearSetData, gearSetPresets, loadGearSet, serializeGearSet } from './utils';

export const SavedGear = () => {
	const host = useSimHost();
	const { player } = host;
	const individualConfig = useSpecPresets();
	const ready = useSimReady();

	const label = i18n.t('gear_tab.gear_sets.gear_set');

	const presets = useMemo(() => (ready ? gearSetPresets(individualConfig, host) : []), [ready, individualConfig, host]);

	const current = useStoreSubscribe(subscribePlayerChange(player), () => gearSetData(player));

	const storage = useSavedGear();
	const panel = useSavedPanel({
		label,
		storage,
		current,
		serialize: serializeGearSet,
		load: entry => loadGearSet(entry, host),
	});

	return (
		<SavedDataPanel
			title={i18n.t('gear_tab.gear_sets.title')}
			nameLabel={i18n.t('gear_tab.gear_sets.gear_set_name')}
			saveButtonText={i18n.t('gear_tab.gear_sets.save_gear_set')}
			presets={presets}
			headerChildren={<SavedDataTransfer type="gear" label={label} storage={storage} presets={presets} />}
			{...panel}
		/>
	);
};
