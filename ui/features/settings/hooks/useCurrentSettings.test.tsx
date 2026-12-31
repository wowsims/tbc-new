import { Race, RaidBuffs } from '@generated/proto/common';
import { SavedSettings } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { createSimStore } from '@sim/state/sim_store';
import { source } from '@testing/saved_panel';
import { fakeHost } from '@testing/sim/fake_host';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useCurrentGroup } from './useCurrentSettings';

vi.mock('@sim/state/subscriptions', async () =>
	(await import('@testing/sim/subscriptions')).mockSubscriptions((await import('@testing/saved_panel')).source.subscribe),
);

const savedSettingsModel = vi.hoisted(() => ({ readSavedSettings: vi.fn() }));
vi.mock('@features/settings/model/saved_settings', () => savedSettingsModel);

describe('useCurrentGroup', () => {
	it("keeps its identity while the group's part is unchanged", async () => {
		let live = SavedSettings.create({ race: Race.RaceOrc, raidBuffs: RaidBuffs.create({ arcaneBrilliance: true }) });
		savedSettingsModel.readSavedSettings.mockImplementation(() => live);
		const host = fakeHost({
			player: { getParty: () => ({}) } as never,
			sim: { store: createSimStore(), waitForInit: () => Promise.resolve(), raid: {} } as never,
		});
		const { result } = renderHook(() => useCurrentGroup('buffs'), {
			wrapper: ({ children }: { children: ReactNode }) => <SimHostProvider host={host}>{children}</SimHostProvider>,
		});
		await act(async () => {});
		const first = result.current;
		expect(first?.raidBuffs?.arcaneBrilliance).toBe(true);

		await act(async () => {
			live = { ...live, race: Race.RaceTroll };
			source.notify();
		});
		expect(result.current).toBe(first);

		await act(async () => {
			live = { ...live, raidBuffs: RaidBuffs.create({ bloodlust: true }) };
			source.notify();
		});
		expect(result.current).not.toBe(first);
		expect(result.current?.raidBuffs?.bloodlust).toBe(true);
	});
});
