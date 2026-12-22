import { isJsonObject } from '@protobuf-ts/runtime';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SavedDataCodec } from './useSavedData';
import { useSavedData } from './useSavedData';

const KEY = 'test__saved_data';

interface Weights {
	value: number;
}

// Stands in for a generated `MessageType`: rejects anything that is not the shape it wrote.
const codec: SavedDataCodec<Weights> = {
	toJson: data => ({ value: data.value }),
	fromJson: json => {
		if (!json || typeof json !== 'object' || typeof (json as Weights).value !== 'number') throw new Error('not a Weights');
		return { value: (json as Weights).value };
	},
};

const store = (record: unknown) => window.localStorage.setItem(KEY, JSON.stringify(record));
const read = () => JSON.parse(window.localStorage.getItem(KEY)!);

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('useSavedData', () => {
	it('reads nothing from an absent key', () => {
		const { result } = renderHook(() => useSavedData(KEY, codec));
		expect(result.current.entries).toEqual([]);
	});

	it('parses each entry and carries its serialised form', () => {
		store({ raid: { value: 2 }, solo: { value: 7 } });
		const { result } = renderHook(() => useSavedData(KEY, codec));

		expect(result.current.entries).toEqual([
			{ name: 'raid', data: { value: 2 }, json: '{"value":2}' },
			{ name: 'solo', data: { value: 7 }, json: '{"value":7}' },
		]);
	});

	// One unreadable entry is the common case after a schema change.
	it('skips an entry the codec rejects and keeps the rest', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		store({ good: { value: 1 }, bad: { value: 'nope' } });

		const { result } = renderHook(() => useSavedData(KEY, codec));

		expect(result.current.entries.map(entry => entry.name)).toEqual(['good']);
		expect(warn).toHaveBeenCalledWith('Failed parsing saved data: ', { value: 'nope' }, expect.any(Error));
	});

	// A field a newer build added is no reason to hide the entry.
	it('asks the codec to ignore fields it does not know', () => {
		const fromJson = vi.fn(codec.fromJson);
		store({ raid: { value: 2 } });

		renderHook(() => useSavedData(KEY, { ...codec, fromJson }));

		expect(fromJson).toHaveBeenCalledWith({ value: 2 }, { ignoreUnknownFields: true });
	});

	// The container guard is what makes this quiet: without it the array's indices walk into the
	// codec one by one and each rejection warns.
	it('reports nothing, and warns nothing, for a key holding valid JSON of the wrong shape', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		store(['raid', 'solo']);

		const { result } = renderHook(() => useSavedData(KEY, codec));

		expect(result.current.entries).toEqual([]);
		expect(warn).not.toHaveBeenCalled();
	});

	it('appends a new name and writes it through the codec', () => {
		const { result } = renderHook(() => useSavedData(KEY, codec));

		act(() => result.current.save('raid', { value: 3 }));

		expect(read()).toEqual({ raid: { value: 3 } });
		expect(result.current.entries).toEqual([{ name: 'raid', data: { value: 3 }, json: '{"value":3}' }]);
	});

	it('replaces an existing name in place, keeping its position', () => {
		store({ raid: { value: 1 }, solo: { value: 2 } });
		const { result } = renderHook(() => useSavedData(KEY, codec));

		act(() => result.current.save('raid', { value: 9 }));

		expect(result.current.entries.map(entry => entry.name)).toEqual(['raid', 'solo']);
		expect(read()).toEqual({ raid: { value: 9 }, solo: { value: 2 } });
	});

	// A save that rebuilt the record from `entries` would drop everything the codec rejected.
	it('keeps an unreadable entry when something else is saved', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		store({ stale: { value: 'nope' }, raid: { value: 1 } });
		const { result } = renderHook(() => useSavedData(KEY, codec));

		act(() => result.current.save('solo', { value: 5 }));

		expect(read()).toEqual({ stale: { value: 'nope' }, raid: { value: 1 }, solo: { value: 5 } });
	});

	it('keeps both entries when two saves run in one handler', () => {
		const { result } = renderHook(() => useSavedData(KEY, codec));

		act(() => {
			result.current.save('solo', { value: 5 });
			result.current.save('duo', { value: 6 });
		});

		expect(read()).toEqual({ solo: { value: 5 }, duo: { value: 6 } });
	});

	it('names every stored entry, the unreadable ones included', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		store({ stale: { value: 'nope' }, raid: { value: 1 } });

		const { result } = renderHook(() => useSavedData(KEY, codec));

		expect(result.current.entries.map(entry => entry.name)).toEqual(['raid']);
		expect(result.current.storedNames).toEqual(['stale', 'raid']);
	});

	it('writes several names in one update, keeping what is stored', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		store({ stale: { value: 'nope' }, raid: { value: 1 } });
		const { result } = renderHook(() => useSavedData(KEY, codec));

		let written = false;
		act(() => {
			written = result.current.saveMany([
				{ name: 'solo', data: { value: 5 } },
				{ name: 'duo', data: { value: 6 } },
				{ name: 'trio', data: { value: 7 } },
			]);
		});

		expect(written).toBe(true);
		expect(read()).toEqual({ stale: { value: 'nope' }, raid: { value: 1 }, solo: { value: 5 }, duo: { value: 6 }, trio: { value: 7 } });
	});

	it('writes a __proto__ name as an own key, off the prototype chain', () => {
		const { result } = renderHook(() => useSavedData(KEY, codec));

		act(() => void result.current.saveMany([{ name: '__proto__', data: { value: 5 } }]));

		expect(Object.keys(read())).toEqual(['__proto__']);
		expect(({} as Record<string, unknown>).value).toBeUndefined();
	});

	it('answers false when storage refuses the write', () => {
		const { result } = renderHook(() => useSavedData(KEY, codec));
		const full = {
			getItem: () => null,
			setItem: () => {
				throw new Error('QuotaExceededError');
			},
		};
		vi.spyOn(window, 'localStorage', 'get').mockReturnValue(full as unknown as Storage);

		let written = true;
		act(() => {
			written = result.current.saveMany([{ name: 'solo', data: { value: 5 } }]);
		});

		expect(written).toBe(false);
	});

	it('removes one name and leaves the others', () => {
		store({ raid: { value: 1 }, solo: { value: 2 } });
		const { result } = renderHook(() => useSavedData(KEY, codec));

		act(() => result.current.remove('raid'));

		expect(read()).toEqual({ solo: { value: 2 } });
		expect(result.current.entries.map(entry => entry.name)).toEqual(['solo']);
	});

	describe('migrate', () => {
		// Moves an older `v` to `value` and keeps every other field.
		const migrating: SavedDataCodec<Weights> = {
			...codec,
			migrate: json => {
				if (!isJsonObject(json) || typeof json.v !== 'number') return json;
				const { v, ...rest } = json;
				return { ...rest, value: v };
			},
		};

		it('reads an entry in an older form and writes back only what the migration changed', () => {
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			store({ old: { v: 3, note: 'kept' }, current: { value: 1, note: 'kept' }, bad: { value: 'nope' } });

			const { result } = renderHook(() => useSavedData(KEY, migrating));

			expect(result.current.entries.map(({ name, data }) => [name, data])).toEqual([
				['old', { value: 3 }],
				['current', { value: 1 }],
			]);
			expect(window.localStorage.getItem(KEY)).toBe(
				JSON.stringify({ old: { note: 'kept', value: 3 }, current: { value: 1, note: 'kept' }, bad: { value: 'nope' } }),
			);
		});

		it('writes nothing when every entry is in the current form', () => {
			store({ current: { value: 1, note: 'kept' } });
			const setItem = vi.spyOn(window.localStorage, 'setItem');

			renderHook(() => useSavedData(KEY, migrating));

			expect(setItem).not.toHaveBeenCalled();
		});
	});
});
