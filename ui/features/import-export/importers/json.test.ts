import { fakeHost } from '@sim/testing';
import { describe, expect, it, vi } from 'vitest';

import { JSON_IMPORTER } from './json';

const loadLeftovers = vi.hoisted(() => vi.fn());
vi.mock('@sim/proto/database', () => ({ Database: { loadLeftoversIfNecessary: loadLeftovers } }));

describe('JSON_IMPORTER', () => {
	it.each([
		['worn and swapped items', { equipment: { items: [{ id: 1 }] }, itemSwap: { items: [{ id: 2 }] } }, [1, 2]],
		['swapped items alone', { itemSwap: { items: [{ id: 2 }] } }, [2]],
	])('loads the leftovers for %s before the settings are applied', async (_name, player, ids) => {
		const order: string[] = [];
		loadLeftovers.mockReset().mockImplementation(async () => void order.push('leftovers'));
		const host = fakeHost({ fromProto: () => void order.push('settings') });

		await JSON_IMPORTER.onImport(host, JSON.stringify({ player }));

		expect(loadLeftovers.mock.calls[0][0].items.map((item: { id: number }) => item.id)).toEqual(ids);
		expect(order).toEqual(['leftovers', 'settings']);
	});
});
