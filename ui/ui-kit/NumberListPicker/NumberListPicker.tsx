import { arrayEquals } from '@sim/utils/collections';
import { Input } from '@ui-kit/FormControl';
import { useCommitChange } from '@ui-kit/hooks/useCommitChange';
import { useInput } from '@ui-kit/hooks/useInput';
import { PickerShell } from '@ui-kit/PickerShell';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import type { NumberListPickerConfig } from './types';

export interface NumberListPickerProps<ModObject> {
	modObject: ModObject;
	config: NumberListPickerConfig<ModObject>;
}

const parseInputValue = (text: string): Array<number> => {
	if (!text) return [];
	return text
		.split(',')
		.map(parseFloat)
		.filter(val => !isNaN(val));
};

const formatValue = (value: Array<number>): string => value.map(v => String(v)).join(',');

export const NumberListPicker = <ModObject,>({ modObject, config }: NumberListPickerProps<ModObject>) => {
	const { value, setValue, hidden, disabled, revision } = useInput(modObject, config);
	const [input, setInput] = useState<HTMLInputElement | null>(null);
	const attachInput = useCallback((element: HTMLElement | null) => setInput(element instanceof HTMLInputElement ? element : null), []);

	const display = formatValue(value);

	// The user has typed since the field was last written or committed.
	const edited = useRef(false);
	const shown = useRef<string | null>(null);
	useLayoutEffect(() => {
		if (!input) return;
		// A notification that leaves the value alone (a sibling field, a write that moves nothing) does not wipe what the user
		// is still typing into the focused field; a new value, or a commit, does.
		if (edited.current && shown.current === display && input.ownerDocument.activeElement === input) return;
		edited.current = false;
		shown.current = display;
		if (arrayEquals(parseInputValue(input.value), value)) return;
		input.value = display;
	}, [value, display, revision, input]);

	useCommitChange(input, committed => {
		edited.current = false;
		const next = parseInputValue(committed.value);
		committed.value = formatValue(next);
		setValue(next);
	});

	return (
		<PickerShell config={config} testId="number-list-picker-root" hidden={hidden} disabled={disabled}>
			<Input
				type="text"
				ref={attachInput}
				id={config.id}
				className="w-full"
				data-testid="number-list-picker-input"
				placeholder={config.placeholder || ''}
				disabled={disabled}
				onInput={() => (edited.current = true)}
			/>
		</PickerShell>
	);
};
