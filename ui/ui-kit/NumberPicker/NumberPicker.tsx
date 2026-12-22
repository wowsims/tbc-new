import { formatToNumber } from '@sim/utils/format';
import { Input } from '@ui-kit/FormControl';
import { useCommitChange } from '@ui-kit/hooks/useCommitChange';
import { useInput } from '@ui-kit/hooks/useInput';
import { PickerShell } from '@ui-kit/PickerShell';
import clsx from 'clsx';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import type { NumberPickerConfig } from './types';

export interface NumberPickerProps<ModObject> {
	modObject: ModObject;
	config: NumberPickerConfig<ModObject>;
	inputClassName?: string;
	testId?: string;
}

const formatSourceValue = (value: number, float: boolean, showZeroes: boolean, maxDecimalDigits: number): string => {
	if (value === 0 && !showZeroes) return '';
	if (float) return formatToNumber(value, { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: maxDecimalDigits });
	return String(value);
};

const applyPositive = (text: string, float: boolean, maxDecimalDigits: number): string => {
	if (float) return formatToNumber(Math.abs(Number(text)), { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: maxDecimalDigits });
	return Math.abs(parseInt(text)).toString();
};

const parseValue = (text: string, float: boolean): number => {
	return float ? Number(text || '') || 0 : parseInt(text || '') || 0;
};

const updateSize = (input: HTMLInputElement | null) => {
	if (!input) return;
	const size = Math.max(3, input.value.length);
	if (input.size !== size) input.size = size;
};

export const NumberPicker = <ModObject,>({ modObject, config, inputClassName, testId }: NumberPickerProps<ModObject>) => {
	const { value, setValue, hidden, disabled, revision } = useInput(modObject, config);
	const [input, setInput] = useState<HTMLInputElement | null>(null);
	const attachInput = useCallback((element: HTMLElement | null) => setInput(element instanceof HTMLInputElement ? element : null), []);

	const float = config.float ?? false;
	const positive = config.positive ?? false;
	const showZeroes = config.showZeroes ?? true;
	const maxDecimalDigits = config.maxDecimalDigits ?? 2;

	const display = formatSourceValue(value, float, showZeroes, maxDecimalDigits);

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
		input.value = display;
	}, [display, revision, input]);

	useLayoutEffect(() => {
		updateSize(input);
	}, [input]);

	useCommitChange(input, committed => {
		edited.current = false;
		if (positive) committed.value = applyPositive(committed.value, float, maxDecimalDigits);
		const parsed = parseValue(committed.value, float);
		setValue(parsed);
		// A source that has nothing new to report never rings, and the effect above is all that
		// rewrites the field — so the field shows here what the source holds after the write: the
		// text the user committed, normalised, or the value a setValue that clamps kept.
		const stored = config.getValue(modObject);
		committed.value = formatSourceValue(config.sourceToValue ? config.sourceToValue(stored) : stored, float, showZeroes, maxDecimalDigits);
	});

	return (
		<PickerShell config={config} className="ui-number-picker-root" testId={testId ?? 'number-picker-root'} hidden={hidden} disabled={disabled}>
			<Input
				type="text"
				ref={attachInput}
				id={config.id}
				className={clsx('ui-number-picker-input', config.inputClassName, inputClassName)}
				data-testid="number-picker-input"
				placeholder={config.placeholder}
				disabled={disabled}
				onInput={() => {
					edited.current = true;
					updateSize(input);
				}}
			/>
		</PickerShell>
	);
};
