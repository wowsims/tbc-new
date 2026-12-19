import i18n from '@i18n/config';
import { usePlayer } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { bulkState } from '@sim/settings/bulk_settings';
import { subscribeBulkTopResults } from '@sim/state/subscriptions';
import { BULK_SIM_DEFAULT_TOP_RESULTS } from '@sim/wasm/bulk_sim/constants_auto_gen';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { NumberPicker } from '@ui-kit/NumberPicker';

import { useBulkState } from '../../hooks/useBulkState';
import { bulkCombinationsLimit } from '../../model/limits';
import { setBulkTopResults } from '../../model/top_results';

// The number field holds 1 up to the combinations limit, which also keeps it inside the request's int32. Unticking All
// starts again from 5.
export const BulkTopResultsField = () => {
	const player = usePlayer();
	const all = useBulkState(slice => slice.gearTopResults === 0);
	const max = bulkCombinationsLimit(player.sim.isNative);
	return (
		<div className="flex items-end gap-4" data-testid="bulk-top-results">
			<NumberPicker<Player<any>>
				modObject={player}
				testId="bulk-top-results-input"
				config={{
					id: 'bulk-top-results',
					label: i18n.t('bulk_tab.settings.top_results.label'),
					labelTooltip: i18n.t('bulk_tab.settings.top_results.tooltip'),
					positive: true,
					showZeroes: false,
					storeSubscribe: subscribeBulkTopResults,
					getValue: subject => bulkState(subject).gearTopResults,
					setValue: (subject, entered) => setBulkTopResults(subject, Math.min(max, Math.max(1, entered))),
					enableWhen: subject => bulkState(subject).gearTopResults !== 0,
				}}
			/>
			<BooleanPicker<Player<any>>
				modObject={player}
				config={{
					id: 'bulk-top-results-all',
					label: i18n.t('bulk_tab.settings.top_results.all'),
					layout: 'inline',
					value: all,
					onChange: checked => setBulkTopResults(player, checked ? 0 : BULK_SIM_DEFAULT_TOP_RESULTS),
				}}
			/>
		</div>
	);
};
