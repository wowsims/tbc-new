import { act, fireEvent, render, screen } from '@testing-library/react';
import { type Ref, useImperativeHandle, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NumberField, NumberListField, SearchField, StringField } from './TextField';
import type { SearchFieldProps, StringFieldProps } from './types';

interface HarnessHandle<V> {
	set: (next: V) => void;
}

const commits = vi.fn<(next: unknown) => void>();

type HarnessProps = Partial<Omit<StringFieldProps, 'value' | 'onChange'>> & {
	initial?: string;
	/** What the parent keeps of a committed value, where `null` keeps nothing. */
	keep?: (next: string) => string | null;
	handle?: Ref<HarnessHandle<string>>;
};

// The parent owns the value. `handle.set` is a change landing from outside the field.
const Harness = ({ initial = '', keep = next => next, handle, ...props }: HarnessProps) => {
	const [value, setValue] = useState(initial);
	useImperativeHandle(handle, () => ({ set: setValue }), []);
	return (
		<StringField
			id="rotation-name"
			{...props}
			value={value}
			onChange={next => {
				commits(next);
				const kept = keep(next);
				if (kept !== null) setValue(kept);
			}}
		/>
	);
};

const SearchHarness = ({ handle, ...props }: Partial<Omit<SearchFieldProps, 'value' | 'onChange'>> & { handle?: Ref<HarnessHandle<string>> }) => {
	const [value, setValue] = useState('');
	useImperativeHandle(handle, () => ({ set: setValue }), []);
	return (
		<SearchField
			placeholder="Search"
			inputTestId="search-input"
			{...props}
			value={value}
			onChange={next => {
				commits(next);
				setValue(next);
			}}
		/>
	);
};

const input = () => screen.getByRole('textbox') as HTMLInputElement;
const type = (text: string) => fireEvent.input(input(), { target: { value: text } });
const handleRef = <V,>() => ({ current: null as HarnessHandle<V> | null });

beforeEach(() => {
	commits.mockClear();
});

describe('StringField', () => {
	describe('commit on blur or Enter', () => {
		// The field listens for the native `change` event, not React's onChange (which is the input
		// event) and not onBlur: typing would commit per keystroke, and onBlur is a delegated listener
		// that never fires when the close path detaches the node. Only half of that is reachable under
		// happy-dom.
		it('writes nothing when the field is blurred without an edit', () => {
			render(<Harness initial="a" />);
			fireEvent.focus(input());
			fireEvent.blur(input());
			expect(commits).not.toHaveBeenCalled();
		});

		it('does not commit while the field is being typed into, only on the native change event', () => {
			render(<Harness initial="abc" />);

			type('typed');
			expect(commits).not.toHaveBeenCalled();
			expect(input().value).toBe('typed');

			fireEvent.change(input());
			expect(commits).toHaveBeenCalledExactlyOnceWith('typed');
		});

		it('shows the value the parent kept after a commit it clamped to the shown value', () => {
			render(<Harness initial="kept" keep={() => 'kept'} />);
			type('dropped');
			fireEvent.change(input());
			expect(commits).toHaveBeenCalledExactlyOnceWith('dropped');
			expect(input().value).toBe('kept');
		});
	});

	describe('autosize', () => {
		it('sizes the input to its text, at least 3 wide, following the draft and the value', () => {
			const handle = handleRef<string>();
			render(<Harness handle={handle} />);
			expect(input().size).toBe(3);

			type('123456');
			expect(input().size).toBe(6);

			act(() => handle.current!.set('ab'));
			expect(input().size).toBe(3);

			act(() => handle.current!.set('a much longer value'));
			expect(input().size).toBe('a much longer value'.length);
		});
	});
});

const NumberHarness = ({ initial = 0, ...props }: Partial<Parameters<typeof NumberField>[0]> & { initial?: number }) => {
	const [value, setValue] = useState(initial);
	return (
		<NumberField
			id="cast-delay"
			label="Cast Delay"
			{...props}
			value={value}
			onChange={next => {
				commits(next);
				setValue(next);
			}}
		/>
	);
};

describe('NumberField', () => {
	it.each([
		[1234.5, undefined, '1234.50'],
		[3.14159, 4, '3.1416'],
	])('formats the float %d ungrouped, at maxDecimalDigits %s (2 by default)', (initial, maxDecimalDigits, shown) => {
		render(<NumberHarness initial={initial} float maxDecimalDigits={maxDecimalDigits} />);
		expect(input().value).toBe(shown);
	});

	it('shows zero as an empty field when showZeroes is false, and as 0 otherwise', () => {
		const { unmount } = render(<NumberHarness initial={0} showZeroes={false} />);
		expect(input().value).toBe('');
		unmount();

		render(<NumberHarness initial={0} />);
		expect(input().value).toBe('0');
	});

	it('reads an integer back with parseInt, falling back to 0', () => {
		render(<NumberHarness initial={5} />);
		fireEvent.change(input(), { target: { value: '12abc' } });
		expect(commits).toHaveBeenLastCalledWith(12);
		fireEvent.change(input(), { target: { value: 'abc' } });
		expect(commits).toHaveBeenLastCalledWith(0);
	});

	it('reads a float back as a float, falling back to 0 on garbage', () => {
		render(<NumberHarness float />);
		type('12.5');
		fireEvent.change(input());
		expect(commits).toHaveBeenLastCalledWith(12.5);

		fireEvent.change(input(), { target: { value: 'abc' } });
		expect(commits).toHaveBeenLastCalledWith(0);
	});

	it('shows the parsed value after a commit that leaves the value where it was', () => {
		render(<NumberHarness initial={12} />);
		fireEvent.change(input(), { target: { value: '12abc' } });
		expect(commits).toHaveBeenLastCalledWith(12);
		expect(input().value).toBe('12');
	});

	it.each([
		['an integer', {}, '-8', 8, '8'],
		['a float', { float: true }, '-12.5', 12.5, '12.50'],
	])('commits the absolute value of %s when positive', (_, options, typed, committed, shown) => {
		render(<NumberHarness positive {...options} />);
		fireEvent.change(input(), { target: { value: typed } });
		expect(commits).toHaveBeenLastCalledWith(committed);
		expect(input().value).toBe(shown);
	});
});

const ListHarness = ({ initial }: { initial: Array<number> }) => {
	const [value, setValue] = useState(initial);
	return (
		<NumberListField
			id="thresholds"
			placeholder="20, 40, ..."
			value={value}
			onChange={next => {
				commits(next);
				setValue(next);
			}}
		/>
	);
};

describe('NumberListField', () => {
	it.each([
		['', []],
		['1,2,x,3', [1, 2, 3]],
		['1.5,2.25', [1.5, 2.25]],
	])('reads %j back as %j', (typed, parsed) => {
		render(<ListHarness initial={[9]} />);
		fireEvent.change(input(), { target: { value: typed } });
		expect(commits).toHaveBeenCalledExactlyOnceWith(parsed);
	});

	it.each([
		['1,', [1], '1'],
		['1, 2,', [1, 2], '1,2'],
	])('normalises %j to the committed value on commit', (typed, parsed, shown) => {
		render(<ListHarness initial={[5]} />);
		type(typed);
		fireEvent.change(input());
		expect(commits).toHaveBeenCalledExactlyOnceWith(parsed);
		expect(input().value).toBe(shown);
	});
});

describe('SearchField', () => {
	it('is a bare input that reports every keystroke', () => {
		const { container } = render(<SearchHarness />);
		expect(container.firstElementChild).toBe(screen.getByTestId('search-input'));
		type('a');
		expect(commits).toHaveBeenLastCalledWith('a');
		type('ab');
		expect(commits).toHaveBeenLastCalledWith('ab');
		expect(input().value).toBe('ab');
	});

	it('shows the clear button once there is text, and clearing commits empty text', () => {
		render(<SearchHarness clear={{ label: 'Clear' }} />);
		expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();

		type('abc');
		fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
		expect(commits).toHaveBeenLastCalledWith('');
		expect(input().value).toBe('');
	});

	describe('debounced', () => {
		beforeEach(() => vi.useFakeTimers());
		afterEach(() => vi.useRealTimers());

		it('keeps the field responsive and reports once typing pauses for debounceMs', () => {
			render(<SearchHarness debounceMs={150} />);
			type('Ashkandi');
			expect(input().value).toBe('Ashkandi');
			expect(commits).not.toHaveBeenCalled();

			act(() => vi.advanceTimersByTime(149));
			expect(commits).not.toHaveBeenCalled();

			act(() => vi.advanceTimersByTime(1));
			expect(commits).toHaveBeenCalledExactlyOnceWith('Ashkandi');
		});

		it('restarts the window on every keystroke', () => {
			render(<SearchHarness debounceMs={150} />);
			type('a');
			act(() => vi.advanceTimersByTime(100));
			type('ab');
			act(() => vi.advanceTimersByTime(100));
			expect(commits).not.toHaveBeenCalled();

			act(() => vi.advanceTimersByTime(50));
			expect(commits).toHaveBeenCalledExactlyOnceWith('ab');
		});

		it('drops a pending commit when the value changes underneath it', () => {
			const handle = handleRef<string>();
			render(<SearchHarness debounceMs={150} handle={handle} />);
			type('typed');
			act(() => handle.current!.set('xyz'));
			act(() => vi.advanceTimersByTime(1000));
			expect(commits).not.toHaveBeenCalled();
			expect(input().value).toBe('xyz');
		});
	});
});
