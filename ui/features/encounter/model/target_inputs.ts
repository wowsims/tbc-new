import { InputType, TargetInput } from '@generated/proto/common';

export const isTargetInputShown = (inputs: ReadonlyArray<TargetInput>, input: TargetInput): boolean =>
	!input.shownBy || inputs.some(other => other.label === input.shownBy && other.inputType === InputType.Bool && other.boolValue);
