import { FakeSource } from '@testing/inputs';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { InputConfig } from '../../input';
import { ConnectedNumberField, ConnectedNumberListField, ConnectedStringField } from './ConnectedTextField';
import type { NumberFieldConfig } from './types';

/** Swallows a write that moves nothing, as the APL row source does. */
class QuietSource<T> extends FakeSource<T> {
	override set(next: T) {
		if (next !== this.value) super.set(next);
	}
}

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
const commit = (text: string) => fireEvent.change(input(), { target: { value: text } });

type Extra<T> = Partial<InputConfig<FakeSource<T>, T>>;

interface Kind<T> {
	kind: string;
	source: () => FakeSource<T>;
	renderField: (source: FakeSource<T>, extra?: Extra<T>) => void;
	shown: string;
	draft: string;
	committed: T;
	outside: T;
	outsideShown: string;
}

const NUMBER: Kind<number> = {
	kind: 'ConnectedNumberField',
	source: () => new FakeSource(7),
	renderField: (source, extra) => void render(<ConnectedNumberField modObject={source} config={configFor(extra)} />),
	shown: '7',
	draft: '12',
	committed: 12,
	outside: 9,
	outsideShown: '9',
};
const STRING: Kind<string> = {
	kind: 'ConnectedStringField',
	source: () => new FakeSource('opener'),
	renderField: (source, extra) => void render(<ConnectedStringField modObject={source} config={configFor(extra)} />),
	shown: 'opener',
	draft: ' burn ',
	committed: ' burn ',
	outside: 'filler',
	outsideShown: 'filler',
};
const LIST: Kind<Array<number>> = {
	kind: 'ConnectedNumberListField',
	source: () => new FakeSource([7]),
	renderField: (source, extra) => void render(<ConnectedNumberListField modObject={source} config={configFor(extra)} />),
	shown: '7',
	draft: '1,2.5',
	committed: [1, 2.5],
	outside: [9],
	outsideShown: '9',
};

const behavesLikeAField = <T,>({ kind, source: makeSource, renderField, shown, draft, committed, outside, outsideShown }: Kind<T>) =>
	describe(`${kind}`, () => {
		it('shows the source value and writes a typed one back only once it is committed', () => {
			const source = makeSource();
			const before = source.value;
			renderField(source);
			expect(input().value).toBe(shown);

			type(draft);
			expect(source.value).toBe(before);

			fireEvent.change(input());
			expect(source.value).toEqual(committed);
			expect(input().value).toBe(draft);
		});

		it('keeps a focused draft through a notification that leaves the value alone, and drops it for a new value', () => {
			const source = makeSource();
			renderField(source);
			act(() => input().focus());
			type(draft);

			act(() => source.notify());
			expect(input().value).toBe(draft);

			act(() => source.set(outside));
			expect(input().value).toBe(outsideShown);
		});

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

		it('labels and describes the input, and reads the label tooltip as markup', async () => {
			renderField(makeSource(), { description: 'In milliseconds', labelTooltip: 'Before <b>each</b> cast' });
			expect(screen.getByLabelText('Cast Delay')).toBe(input());
			expect(document.getElementById(input().getAttribute('aria-describedby')!)!.textContent).toBe('In milliseconds');

			fireEvent.mouseEnter(screen.getByText('Cast Delay'));
			const tooltip = await screen.findByRole('tooltip');
			expect(tooltip.textContent).toBe('Before each cast');
			expect(tooltip.querySelector('b')!.textContent).toBe('each');
		});

		it('shows defaultValue without writing it, even on a blur, until the source notifies', () => {
			const source = makeSource();
			const before = source.value;
			renderField(source, { defaultValue: outside });
			expect(input().value).toBe(outsideShown);

			fireEvent.focus(input());
			fireEvent.blur(input());
			expect(source.value).toBe(before);

			act(() => source.notify());
			expect(input().value).toBe(shown);
		});
	});

behavesLikeAField(NUMBER);
behavesLikeAField(STRING);
behavesLikeAField(LIST);

describe('ConnectedNumberField commits', () => {
	const renderNumber = (start: number, extra: Partial<NumberFieldConfig<FakeSource<number>>> = {}) => {
		const source = new QuietSource(start);
		render(<ConnectedNumberField modObject={source} config={{ ...configFor<number>(), ...extra }} />);
		return source;
	};

	it.each([
		['text after the digits, back to the value it holds', '12abc', 12, {}, 12, '12'],
		['no number at all', 'abc', 5, {}, 0, '0'],
		['no number at all, over a zero', 'abc', 0, {}, 0, '0'],
		['no number at all in a float field', 'abc', 5, { float: true }, 0, '0.00'],
		['an emptied field that hides zeroes', '', 5, { showZeroes: false }, 0, ''],
		['an emptied positive field', '', 5, { positive: true }, 0, '0'],
		['a negative float in a positive field', '-1234.5', 0, { float: true, positive: true }, 1234.5, '1234.50'],
	])('normalises %s', (_, text, start, extra, stored, shown) => {
		const source = renderNumber(start, extra);
		type(text);
		fireEvent.change(input());
		expect(source.value).toBe(stored);
		expect(input().value).toBe(shown);
	});

	it('shows the value a clamping setValue kept, though the source has nothing to report', () => {
		const source = renderNumber(150, { setValue: (target, value) => target.set(Math.max(value, 150)) });
		commit('40');
		expect(source.value).toBe(150);
		expect(input().value).toBe('150');
	});
});
