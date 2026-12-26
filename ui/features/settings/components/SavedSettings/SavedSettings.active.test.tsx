import { savedGroupStorageKey, type SettingsGroup } from '@features/settings/model/settings_groups';
import { APLRotation } from '@generated/proto/apl';
import { ConsumesSpec, Debuffs, RaidBuffs } from '@generated/proto/common';
import { SavedSettings as SavedSettingsProto } from '@generated/proto/ui';
import type { PresetSettings } from '@sim/presets/types';
import { chipNamed, renderReady } from '@testing/saved_panel';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { act, fireEvent } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { SavedSettings } from './SavedSettings';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
vi.mock('../../../../tracking/utils', () => ({ trackEvent: vi.fn() }));

beforeAll(() => serveDatabase());

// A real sim, so a load goes through the sim's own setters and the live settings read back as the page reads them.
const setup = async (settings: PresetSettings[] = []) => {
	window.localStorage.clear();
	const sim = await makeIndividualSim({ config: { autoRotation: () => APLRotation.create(), epStats: [], presets: { epWeights: [], settings } } });
	// A key of its own per test: the storage hook caches a key's text across a file.
	const prefix = `active-${Math.random()}`;
	return { ...sim, host: { ...sim.host, getStorageKey: (keyPart: string) => prefix + keyPart } };
};

const store = ({ host }: Awaited<ReturnType<typeof setup>>, group: SettingsGroup, name: string, settings: SavedSettingsProto) =>
	window.localStorage.setItem(savedGroupStorageKey(host, group), JSON.stringify({ [name]: SavedSettingsProto.toJson(settings) }));
const load = (name: string) => fireEvent.click(chipNamed(name).querySelector('[data-testid="saved-data-set-name"]')!);
const isMarked = (name: string) => chipNamed(name).hasAttribute('data-active');

const PRESET_BUFFS = RaidBuffs.create({ arcaneBrilliance: true, bloodlust: true, powerWordFortitude: 1 });

describe('SavedSettings, the mark of an entry that states part of its group', () => {
	it('marks a buffs preset that states only raid buffs once it is loaded, until one of them changes', async () => {
		const { sim, host } = await setup([{ name: 'Raid buffs', raidBuffs: PRESET_BUFFS }]);
		await renderReady(<SavedSettings group="buffs" />, host);
		expect(isMarked('Raid buffs')).toBe(false);

		load('Raid buffs');
		expect(isMarked('Raid buffs')).toBe(true);

		act(() => sim.raid.setBuffs({ ...PRESET_BUFFS, powerWordFortitude: 0 }));
		expect(isMarked('Raid buffs')).toBe(false);
	});

	it('drops the mark on a debuff the preset does not state, which loading it clears', async () => {
		const { sim, host } = await setup([{ name: 'Raid buffs', raidBuffs: PRESET_BUFFS }]);
		await renderReady(<SavedSettings group="buffs" />, host);
		load('Raid buffs');

		act(() => sim.raid.setDebuffs(Debuffs.create({ misery: true })));
		expect(isMarked('Raid buffs')).toBe(false);

		load('Raid buffs');
		expect(sim.raid.getDebuffs().misery).toBe(false);
		expect(isMarked('Raid buffs')).toBe(true);
	});

	it('marks a saved entry without consumables while none are picked', async () => {
		const sim = await setup();
		store(sim, 'consumables', 'Nothing', SavedSettingsProto.create());
		await renderReady(<SavedSettings group="consumables" />, sim.host);
		expect(isMarked('Nothing')).toBe(true);

		act(() => sim.player.setConsumes(ConsumesSpec.create({ foodId: 2 })));
		expect(isMarked('Nothing')).toBe(false);
	});
});
