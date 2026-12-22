import type { Encounter } from '@sim/raid/encounter';

import type { ShownTargetInput } from '../../hooks/useShownTargetInputs';
import { TargetInputPicker } from './TargetInputPicker';

export interface TargetInputsPickerProps {
	encounter: Encounter;
	targetIndex: number;
	inputs: ReadonlyArray<ShownTargetInput>;
}

/** One picker per input a target preset declares. The preset fixes the set, so an input's index is its key. */
export const TargetInputsPicker = ({ encounter, targetIndex, inputs }: TargetInputsPickerProps) => (
	<>
		{inputs.map(({ inputIndex, input }) => (
			<TargetInputPicker key={inputIndex} encounter={encounter} targetIndex={targetIndex} inputIndex={inputIndex} input={input} />
		))}
	</>
);
