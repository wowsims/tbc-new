import { InputType, type TargetInput } from '@generated/proto/common';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import type { Encounter } from '@sim/raid/encounter';
import { subscribeEncounterField } from '@sim/state/subscriptions';

import { isTargetInputShown } from '../model/target_inputs';

export interface ShownTargetInput {
	inputIndex: number;
	input: TargetInput;
}

export const useShownTargetInputs = (encounter: Encounter, targetIndex: number) => {
	// The snapshot is the whole list, so a move that hands this row another targetIndex is read in the render body.
	const targets = useStoreSubscribe(subscribeEncounterField(encounter, 'targets'), () => encounter.getTargets());
	const inputs = targets[targetIndex]?.targetInputs ?? [];
	const shown: Array<ShownTargetInput> = inputs.flatMap((input, inputIndex) => (isTargetInputShown(inputs, input) ? [{ inputIndex, input }] : []));
	return {
		fields: shown.filter(({ input }) => input.inputType !== InputType.Bool),
		flags: shown.filter(({ input }) => input.inputType === InputType.Bool),
	};
};
