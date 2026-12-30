import { ItemSlot, Spec } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { createSimStore, patchKeyed, patchSlice, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { testItem } from '../testing/db_pool';
import { fakeTabHost } from '../testing/fake_tab_host';
import { EMERALD_RIPPER_ONE_HANDER, NEXUS_KEY_TWO_HANDER, OFF_HAND_ONLY, OFFHAND_POOL } from '../testing/ui_offhand_pool';

vi.mock('@sim/proto/database', () => ({ Database: { getSync: () => ({ getItemById: (id: number) => testItem(id) }) } }));

const LEFT_OUT_BY_TWO_HANDER = OFF_HAND_ONLY.length + 1;

vi.mock('../model/data/data', async importOriginal => ({
	...(await importOriginal<typeof import('../model/data/data')>()),
	poolFor: () => OFFHAND_POOL,
	presetsWithPhase: (_host: unknown, presets: unknown) => presets,
	bisTagPhaseFor: () => undefined,
}));
vi.mock('@sim/hooks/useSimReady', () => ({ useSimReady: () => true }));

const { useUpgradesSettings } = await import('./useUpgradesSettings');

const STORE_KEY = 1;
const wearing = (mainHandId: number) => ({
	getEquippedItem: (slot: ItemSlot) => (slot === ItemSlot.ItemSlotMainHand ? { id: mainHandId } : null),
});

const mount = (mainHandId: number) => {
	const store = createSimStore();
	patchSlice(store, 'sim', { phase: 3 });
	seedKeyed(store, 'players', STORE_KEY, { gear: wearing(mainHandId), v: zeroVersions(PLAYER_FIELDS) } as never);
	const host = fakeTabHost({
		player: { getSpec: () => Spec.SpecMage, storeKey: STORE_KEY },
		sim: { store, getPhase: () => store.getState().sim.phase },
		getSavedGearStorageKey: () => 'upgrades-settings-offhand-test-gear',
	});
	const wrapper = ({ children }: { children: ReactNode }) => <SimHostProvider host={host}>{children}</SimHostProvider>;
	return {
		view: renderHook(() => useUpgradesSettings(), { wrapper }),
		wear: (id: number) => act(() => patchKeyed(store, 'players', STORE_KEY, { gear: wearing(id) } as never, ['gear'])),
	};
};

describe('useUpgradesSettings and the worn main hand', () => {
	it('counts the off-hand-only items and one-handers again when a two-hander is swapped for a one-hander', () => {
		const { view, wear } = mount(NEXUS_KEY_TWO_HANDER);
		expect(view.result.current.eligibleCount).toBe(OFFHAND_POOL.length - LEFT_OUT_BY_TWO_HANDER);

		wear(EMERALD_RIPPER_ONE_HANDER);
		expect(view.result.current.eligibleCount).toBe(OFFHAND_POOL.length);

		wear(NEXUS_KEY_TWO_HANDER);
		expect(view.result.current.eligibleCount).toBe(OFFHAND_POOL.length - LEFT_OUT_BY_TWO_HANDER);
	});
});
