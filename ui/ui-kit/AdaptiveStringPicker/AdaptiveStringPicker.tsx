import { Input } from '@ui-kit/FormControl';
import { useCommitChange } from '@ui-kit/hooks/useCommitChange';
import { useInput } from '@ui-kit/hooks/useInput';
import { PickerShell } from '@ui-kit/PickerShell';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import type { StringPickerConfig } from './types';

export interface AdaptiveStringPickerProps<ModObject> {
	modObject: ModObject;
	config: StringPickerConfig<ModObject>;
}

const updateSize = (input: HTMLInputElement | null) => {
	if (!input) return;
	const size = Math.max(3, input.value.length);
	if (input.size !== size) input.size = size;
};

export const AdaptiveStringPicker = <ModObject,>({ modObject, config }: AdaptiveStringPickerProps<ModObject>) => {
	const { value, setValue, hidden, disabled, revision } = useInput(modObject, config);
	const [input, setInput] = useState<HTMLInputElement | null>(null);
	const attachInput = useCallback((element: HTMLElement | null) => setInput(element instanceof HTMLInputElement ? element : null), []);

	// The user has typed since the field was last written or committed.
	const edited = useRef(false);
	const shown = useRef<string | null>(null);
	useLayoutEffect(() => {
		if (!input) return;
		// A notification that leaves the value alone (a sibling field, a write that moves nothing) does not wipe what the user
		// is still typing into the focused field; a new value, or a commit, does.
		if (edited.current && shown.current === value && input.ownerDocument.activeElement === input) return;
		edited.current = false;
		shown.current = value;
		input.value = value;
		updateSize(input);
	}, [value, revision, input]);

	useCommitChange(input, committed => {
		edited.current = false;
		setValue(committed.value);
	});

	return (
		<PickerShell config={config} className="ui-adaptive-string-picker-root" testId="adaptive-string-picker-root" hidden={hidden} disabled={disabled}>
			<Input
				type="text"
				ref={attachInput}
				id={config.id}
				disabled={disabled}
				onInput={() => {
					edited.current = true;
					updateSize(input);
				}}
			/>
		</PickerShell>
	);
};
