import type { IconPickerConfig } from '../configs';
import { valuePicked } from '../icon_input_values';
import { useHideZeroRestore } from './useHideZeroRestore';
import { useInput } from './useInput';

/** An icon input's level with its hide-and-restore rule: hidden, it zeroes and gets its level back when it shows again. */
export const useIconField = <ModObject, V>(modObject: ModObject, config: IconPickerConfig<ModObject, V>) => {
	const { value, setValue, hidden: showWhenHidden, disabled, revision } = useInput(modObject, config);
	const hidden = config.actionId == null || showWhenHidden;

	// A two-state source stores a boolean. The hide/restore writes go through `set` as well, so a restored number is
	// stored as a boolean too.
	const toSource = (level: number) => (config.states === 2 ? Boolean(level) : level) as V;
	const set = (level: number) => setValue(toSource(level));
	useHideZeroRestore({ value, setValue: (next: V) => set(Number(next)), hidden, revision }, toSource(0), current => !valuePicked(config, current));

	return { value, level: Number(value), set, hidden, disabled };
};
