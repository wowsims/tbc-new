import { TristateEffect } from '@generated/proto/common';
import { DatabaseFilters, IndividualSimSettings, SimSettings, StatFilters } from '@generated/proto/ui';
import { UNREADABLE_SETTINGS_SUFFIX } from '@sim/state/persistence';
import { encodeLinkHash } from '@sim/state/sim_links';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { memoryEnv } from '@testing/sim/memory_env';
import {
	envelope,
	loadSettings,
	senderStatFilters as linkedStatFilters,
	STORAGE_KEY,
	viewerFiltersWith,
	viewerStatFilters as savedStatFilters,
} from '@testing/sim/stat_filters';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const savedWith = (statFilters: StatFilters | undefined) => envelope(SimSettings.create({ filters: DatabaseFilters.create(viewerFiltersWith(statFilters)) }));

// A link's hash, and the `i` parameter that names its categories: `u` is the one that carries settings.
const linkLocation = async (settings: IndividualSimSettings, categories: string | null) => ({
	hash: '#' + (await encodeLinkHash(IndividualSimSettings.toBinary(settings))),
	search: categories == null ? '' : `?i=${categories}`,
});

const loadText = async (saved: string, location = { hash: '', search: '' }) => {
	const env = memoryEnv(location);
	env.storage.setItem(STORAGE_KEY, saved);
	const built = await makeIndividualSim({ env });
	loadSettings(built);
	return built;
};

const load = async (location?: { hash: string; search: string }, saved = savedWith(savedStatFilters)) =>
	(await loadText(IndividualSimSettings.toJsonString(saved), location)).sim.getFilters();

const lessStatFilters = (filters: DatabaseFilters) => ({ ...filters, statFilters: undefined });

beforeAll(() => serveDatabase());

describe('an autosave the page cannot read', () => {
	const UNREADABLE_KEY = STORAGE_KEY + UNREADABLE_SETTINGS_SUFFIX;

	it.each([
		['is not JSON', '{"player":'],
		['holds a value the protos refuse', '{"player":{"equipment":"all of it"}}'],
	])('is copied when it %s, since the defaults are saved over it', async (_name, saved) => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		const { sim, host } = await loadText(saved);

		expect(sim.env.storage.getItem(UNREADABLE_KEY)).toBe(saved);
		expect(sim.env.storage.getItem(STORAGE_KEY)).toBe(IndividualSimSettings.toJsonString(host.toProto()));
		expect(warn).toHaveBeenCalledWith(expect.stringContaining(UNREADABLE_KEY));
	});

	it('still lets the page load when storage has no room for the copy', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const setHash = vi.fn();
		const env = memoryEnv({ setHash });
		env.storage.setItem(STORAGE_KEY, '{"player":');
		const { setItem } = env.storage;
		env.storage.setItem = (key, value) => {
			if (key === UNREADABLE_KEY) throw new DOMException('full', 'QuotaExceededError');
			setItem(key, value);
		};

		loadSettings(await makeIndividualSim({ env }));

		// The load clears the hash after it has read the saved settings.
		expect(setHash).toHaveBeenCalledWith('');
		expect(env.storage.getItem(UNREADABLE_KEY)).toBeNull();
	});

	it('is not copied when it could be read, nor when there is none', async () => {
		expect((await loadText('{"player":{}}')).sim.env.storage.getItem(UNREADABLE_KEY)).toBeNull();
		const fresh = await makeIndividualSim();
		loadSettings(fresh);
		expect(fresh.sim.env.storage.getItem(UNREADABLE_KEY)).toBeNull();
	});
});

describe('loadIndividualSettings', () => {
	it('restores the autosaved stat filters', async () => {
		expect(StatFilters.equals((await load()).statFilters!, savedStatFilters)).toBe(true);
	});

	it('reads an autosave from before the stat filters as one with none set', async () => {
		const filters = await load(undefined, savedWith(undefined));

		expect(filters.statFilters).toBeUndefined();
		expect(filters.favoriteItems).toEqual([19019]);
	});

	it('keeps the autosaved stat filters over the ones a link carries, and takes its other filters', async () => {
		const linked = envelope(SimSettings.create({ filters: DatabaseFilters.create({ minIlvl: 50, statFilters: linkedStatFilters }) }));

		const filters = await load(await linkLocation(linked, 'gu'));

		expect(StatFilters.equals(filters.statFilters!, savedStatFilters)).toBe(true);
		expect(filters.minIlvl).toBe(50);
	});

	it.each([
		['filters without stat filters', envelope(SimSettings.create({ filters: DatabaseFilters.create({ minIlvl: 50 }) }))],
		['settings without filters', envelope(SimSettings.create({ iterations: 1000 }))],
		['no settings at all', envelope()],
	])('keeps the autosaved stat filters through a link with %s, and every other filter as before', async (_name, linked) => {
		const filters = await load(await linkLocation(linked, 'gu'));

		const withoutStatFiltersInPlay = await load(await linkLocation(linked, 'gu'), savedWith(undefined));
		expect(StatFilters.equals(filters.statFilters!, savedStatFilters)).toBe(true);
		expect(DatabaseFilters.equals(lessStatFilters(filters), lessStatFilters(withoutStatFiltersInPlay))).toBe(true);
	});

	it('leaves every autosaved filter as it was under a link that carries no settings category', async () => {
		const linked = envelope(SimSettings.create({ filters: DatabaseFilters.create({ minIlvl: 50, statFilters: linkedStatFilters }) }));

		expect(DatabaseFilters.equals(await load(await linkLocation(linked, null)), await load())).toBe(true);
	});

	it('loads an autosave that holds an action the protos no longer know and the old Seal of the Crusader checkbox', async () => {
		const { player, sim } = await loadText(
			JSON.stringify({
				apiVersion: 16,
				player: {
					talentsString: '05',
					rotation: { type: 'TypeAPL', priorityList: [{ action: { castSpell: { spellId: { otherId: 'OtherActionRetired' } } } }] },
				},
				debuffs: { improvedSealOfTheCrusader: true },
			}),
		);

		expect(player.getTalentsString()).toBe('05');
		expect(sim.raid.getDebuffs().improvedSealOfTheCrusader).toBe(TristateEffect.TristateEffectImproved);
	});
});
