import { TargetInput } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { Encounter } from '@sim/raid/encounter';
import { subscribeEncounterField } from '@sim/state/subscriptions';
import type { ListPickerConfig } from '@ui-kit/ListPicker';
import { ListPicker } from '@ui-kit/ListPicker';
import { useMemo } from 'react';

import { trackEvent } from '../../../../tracking/utils';
import { isTargetInputShown } from '../../model/target_inputs';
import { TargetInputPicker } from './TargetInputPicker';

export interface TargetInputsPickerProps {
	encounter: Encounter;
	targetIndex: number;
}

// An input with `shownBy` shows only while the Bool input of that label is on.
export const TargetInputsPicker = ({ encounter, targetIndex }: TargetInputsPickerProps) => {
	const config = useMemo(
		(): ListPickerConfig<Encounter, TargetInput> => ({
			allowedActions: [],
			itemLabel: i18n.t('settings_tab.encounter.target_inputs.label'),
			extraClassNames: ['mt-2'],
			isCompact: true,
			storeSubscribe: (subject: Encounter) => subscribeEncounterField(subject, 'targets'),
			getValue: (subject: Encounter) => subject.getTargets()[targetIndex].targetInputs.slice(),
			setValue: (subject: Encounter, newValue: Array<TargetInput>) => {
				trackEvent({ action: 'settings', category: 'targets', label: 'count', value: newValue.length });
				subject.modifyTarget(targetIndex, target => {
					target.targetInputs = newValue;
				});
			},
			newItem: () => TargetInput.create(),
			copyItem: (oldItem: TargetInput) => TargetInput.clone(oldItem),
		}),
		[targetIndex],
	);

	return (
		<ListPicker<Encounter, TargetInput>
			modObject={encounter}
			config={config}
			renderItem={(inputIndex, itemConfig) => {
				const input = itemConfig.getValue(encounter);
				if (!isTargetInputShown(encounter.getTargets()[targetIndex].targetInputs, input)) return null;
				return <TargetInputPicker encounter={encounter} targetIndex={targetIndex} inputIndex={inputIndex} input={input} />;
			}}
		/>
	);
};
