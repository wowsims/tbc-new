import { FakeSource } from '@testing/inputs';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { InputConfig } from '../../input';
import { ConnectedNumberField } from './ConnectedTextField';

const configFor = <T,>(extra: Partial<InputConfig<FakeSource<T>, T>> = {}): InputConfig<FakeSource<T>, T> & { id: string } => ({
	label: 'Cast Delay',
	storeSubscribe: source => source.subscribe,
	getValue: source => source.value,
	setValue: (source, value) => source.set(value),
	...extra,
	id: 'cast-delay',
});

const input = () => screen.getByRole('textbox') as HTMLInputElement;
const type = (text: string) => fireEvent.input(input(), { target: { value: text } });

const makeSource = () => new FakeSource(7);
const renderField = (source: FakeSource<number>, extra?: Partial<InputConfig<FakeSource<number>, number>>) =>
	void render(<ConnectedNumberField modObject={source} config={configFor(extra)} />);
const shown = '7';
const draft = '12';

describe('ConnectedNumberField', () => {
	it('draws nothing while hidden, and comes back with the source value and no draft', () => {
		const source = makeSource();
		const before = source.value;
		let visible = true;
		renderField(source, { showWhen: () => visible });
		type(draft);

		visible = false;
		act(() => source.notify());
		expect(screen.queryByText('Cast Delay')).toBeNull();
		expect(screen.queryByRole('textbox')).toBeNull();

		visible = true;
		act(() => source.notify());
		expect(input().value).toBe(shown);
		expect(source.value).toBe(before);
	});

	it('follows enableWhen, on the input and on its root', () => {
		const source = makeSource();
		let enabled = false;
		renderField(source, { enableWhen: () => enabled });
		const root = input().closest('.ui-field')!;
		expect(input().disabled).toBe(true);
		expect(root.hasAttribute('data-disabled')).toBe(true);

		enabled = true;
		act(() => source.notify());
		expect(input().disabled).toBe(false);
		expect(root.hasAttribute('data-disabled')).toBe(false);
	});
});
