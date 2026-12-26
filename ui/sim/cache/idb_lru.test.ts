import type { IDBPIndex } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { deleteOldest } from './idb_lru';

// An index over the entries' last-access times, ascending, that records what its cursor deletes.
const fakeIndex = (times: number[]) => {
	const deleted: number[] = [];
	const cursorAt = (i: number, upper: number): unknown =>
		i < times.length && times[i] <= upper
			? {
					delete: async () => {
						deleted.push(times[i]);
					},
					continue: async () => cursorAt(i + 1, upper),
				}
			: null;
	const index = { openCursor: async (range: { upper: number } | null) => cursorAt(0, range?.upper ?? Infinity) };
	return { index: index as unknown as IDBPIndex<any, any, any, any, 'readwrite'>, deleted };
};

beforeEach(() => {
	vi.stubGlobal('IDBKeyRange', { upperBound: (upper: number) => ({ upper }) });
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('deleteOldest', () => {
	it('deletes every entry last used at or before the age limit', async () => {
		const { index, deleted } = fakeIndex([1, 2, 3, 4]);
		expect(await deleteOldest(index, { olderThan: 2 })).toBe(2);
		expect(deleted).toEqual([1, 2]);
	});

	it('deletes the oldest entries up to the limit, and none for a limit of 0 or below', async () => {
		const { index, deleted } = fakeIndex([1, 2, 3, 4]);
		expect(await deleteOldest(index, { limit: 3 })).toBe(3);
		expect(await deleteOldest(index, { limit: 0 })).toBe(0);
		expect(await deleteOldest(index, { limit: -5 })).toBe(0);
		expect(deleted).toEqual([1, 2, 3]);
	});
});
