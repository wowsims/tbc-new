import i18n from '@i18n/config';
import { usePlayer } from '@sim/context/SimHostContext';
import { NumberField } from '@ui-kit/TextField';

import { trackEvent } from '../../../../tracking/utils';
import { useBulkState } from '../../hooks/useBulkState';
import { setDropsTarget } from '../../model/drops/settings';

export interface DropsTargetFieldViewProps {
	/** In percent. */
	value: number;
	onChange: (target: number) => void;
}

// A cleared field reads 0, so it keeps the target before, as the Simulate cog's Target ± does.
export const DropsTargetFieldView = ({ value, onChange }: DropsTargetFieldViewProps) => (
	<div className="w-64">
		<NumberField
			id="drops-target"
			testId="drops-target"
			label={i18n.t('sidebar.precision.target')}
			labelTooltip={i18n.t('bulk_tab.drops.run.target_tooltip')}
			float
			positive
			maxDecimalDigits={2}
			value={value}
			onChange={target => {
				if (target) onChange(target);
			}}
		/>
	</div>
);

export const DropsTargetField = () => {
	const player = usePlayer();
	const value = useBulkState(slice => slice.dropsTarget);
	return (
		<DropsTargetFieldView
			value={value}
			onChange={target => {
				trackEvent({ action: 'settings', category: 'drops', label: 'target', value: target });
				setDropsTarget(player, target);
			}}
		/>
	);
};
