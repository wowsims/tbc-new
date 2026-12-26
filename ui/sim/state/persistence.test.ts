import { Player as PlayerProto } from '@generated/proto/api';
import { APLRotation, APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import { Cooldowns, Race, Spec, Stat, TristateEffect } from '@generated/proto/common';
import { DatabaseFilters, IndividualSimSettings, SimSettings, StatFilters } from '@generated/proto/ui';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { Stats } from '@sim/proto/stats';
import { bulkState, patchBulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { LinkImportPrompt } from '@sim/state/link_import_prompt';
import { UNREADABLE_SETTINGS_SUFFIX } from '@sim/state/persistence';
import { encodeLinkHash } from '@sim/state/sim_links';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { memoryEnv } from '@testing/sim/memory_env';
import {
	acceptAll,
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
	const linkImport = new LinkImportPrompt();
	loadSettings(built, linkImport);
	acceptAll(linkImport);
	return built;
};

const load = async (location?: { hash: string; search: string }, saved = savedWith(savedStatFilters)) =>
	(await loadText(IndividualSimSettings.toJsonString(saved), location)).sim.getFilters();

const { Gear, Talents, Rotation, Miscellaneous, UISettings } = SimSettingCategories;

type Built = Awaited<ReturnType<typeof makeIndividualSim>>;

// The settings a sim holds after `mutate`, as a link or an autosave would carry them.
const settingsAfter = async (mutate: (built: Built) => void) => {
	const built = await makeIndividualSim();
	mutate(built);
	return built.host.toProto();
};
const withBonusStats =
	(stat: number) =>
	({ player }: Built) =>
		player.setBonusStats(new Stats().withStat(0, stat));

// Loads `link` over the `saved` autosave, leaving the offer unanswered. `before` runs on the sim before the load.
const loadLink = async (link: IndividualSimSettings, categories: string | null, saved?: IndividualSimSettings, before?: (built: Built) => void) => {
	const setHash = vi.fn();
	const env = memoryEnv({ ...(await linkLocation(link, categories)), setHash });
	if (saved) env.storage.setItem(STORAGE_KEY, IndividualSimSettings.toJsonString(saved));
	const built = await makeIndividualSim({ env });
	before?.(built);
	const linkImport = new LinkImportPrompt();
	loadSettings(built, linkImport);
	return { ...built, env, setHash, linkImport };
};

const lessStatFilters = (filters: DatabaseFilters) => ({ ...filters, statFilters: undefined });

const SCHOLOMANCE = 'drop:2057:10508';
const STRATHOLME = 'drop:2017:10440';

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

		const withLink = await loadLink(linked, null);
		expect(withLink.linkImport.getPending()?.categories ?? []).not.toContain(UISettings);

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

describe('the batch', () => {
	const linked = IndividualSimSettings.create({
		apiVersion: 3,
		player: PlayerProto.create({ talentsString: '05' }),
		batch: { drops: { sources: [SCHOLOMANCE] } },
	});

	// A page on the link at `location`, its batch holding a Drops selection, loaded as the page loads.
	const loadWithBatch = async (location: { hash: string; search: string } = { hash: '', search: '' }) => {
		const env = memoryEnv(location);
		const built = await makeIndividualSim({ env });
		seedBulkSettings(built.player);
		patchBulkState(built.player, { mode: 'drops', dropsSources: [STRATHOLME] });
		const linkImport = new LinkImportPrompt();
		loadSettings(built, linkImport);
		acceptAll(linkImport);
		return { env, ...built };
	};

	it('loads nothing from a link whose categories name only the batch', async () => {
		const { player } = await loadWithBatch(await linkLocation(linked, 'b'));

		expect(player.getTalentsString()).toBe('');
		expect(bulkState(player).dropsSources).toEqual([STRATHOLME]);
	});

	it('loads the other categories a link names beside the batch, and keeps the batch', async () => {
		const { player } = await loadWithBatch(await linkLocation(linked, 'tb'));

		expect(player.getTalentsString()).toBe('05');
		expect(bulkState(player).dropsSources).toEqual([STRATHOLME]);
	});

	it('stays out of the autosave', async () => {
		const { env } = await loadWithBatch();

		expect(IndividualSimSettings.fromJsonString(env.storage.getItem(STORAGE_KEY)!).batch).toBeUndefined();
	});
});

describe('a sim link at load', () => {
	const savedTalents = '1';
	const linkedTalents = '2';

	it('offers only the categories the link would change', async () => {
		const saved = await settingsAfter(b => {
			withBonusStats(5)(b);
			b.player.setTalentsString(savedTalents);
		});
		const link = await settingsAfter(b => {
			withBonusStats(5)(b);
			b.player.setTalentsString(linkedTalents);
		});

		const loaded = await loadLink(link, 'gt', saved);

		expect(loaded.linkImport.getPending()!.categories).toEqual([Talents]);
		expect(loaded.player.getTalentsString()).toBe(savedTalents);
	});

	it('leaves saved settings and the hash alone until answered', async () => {
		const saved = await settingsAfter(withBonusStats(5));
		const link = await settingsAfter(b => {
			b.player.setTalentsString(linkedTalents);
			b.player.setRace(Race.RaceOrc);
		});
		const noLink = await loadLink(saved, null, saved);

		const loaded = await loadLink(link, 'gtm', saved);

		expect(loaded.setHash).not.toHaveBeenCalled();
		expect(IndividualSimSettings.equals(loaded.host.toProto(), noLink.host.toProto())).toBe(true);
	});

	it('applies the link once, however often the offer is answered', async () => {
		const link = await settingsAfter(b => b.player.setTalentsString(linkedTalents));
		const loaded = await loadLink(link, 'gt');
		const pending = loaded.linkImport.getPending()!;
		pending.resolve([Talents]);
		loaded.player.setTalentsString('3');
		loaded.setHash.mockClear();

		pending.resolve([Talents]);

		expect(loaded.player.getTalentsString()).toBe('3');
		expect(loaded.setHash).not.toHaveBeenCalled();
	});

	it('applies only the ticked categories, then clears the hash', async () => {
		const saved = await settingsAfter(withBonusStats(5));
		const link = await settingsAfter(b => {
			withBonusStats(9)(b);
			b.player.setTalentsString(linkedTalents);
		});
		const loaded = await loadLink(link, 'gt', saved);
		expect(loaded.linkImport.getPending()!.categories).toEqual([Gear, Talents]);

		loaded.linkImport.getPending()!.resolve([Talents]);

		expect(loaded.player.getTalentsString()).toBe(linkedTalents);
		expect(loaded.player.getBonusStats().getStat(0)).toBe(5);
		expect(loaded.setHash).toHaveBeenCalledWith('');
		expect(loaded.linkImport.getPending()).toBeNull();
	});

	it('keeps the current settings on cancel, then clears the hash', async () => {
		const saved = await settingsAfter(withBonusStats(5));
		const link = await settingsAfter(b => {
			withBonusStats(9)(b);
			b.player.setTalentsString(linkedTalents);
		});
		const loaded = await loadLink(link, 'gt', saved);
		const before = loaded.host.toProto();

		loaded.linkImport.getPending()!.resolve(null);

		expect(IndividualSimSettings.equals(loaded.host.toProto(), before)).toBe(true);
		expect(loaded.setHash).toHaveBeenCalledWith('');
		expect(loaded.linkImport.getPending()).toBeNull();
	});

	it('asks on a first visit too', async () => {
		const link = await settingsAfter(b => b.player.setTalentsString(linkedTalents));

		const loaded = await loadLink(link, 'gt');

		expect(loaded.linkImport.getPending()!.categories).toContain(Talents);
	});

	it('clears the hash at load when nothing differs', async () => {
		const saved = await settingsAfter(withBonusStats(5));

		const loaded = await loadLink(saved, 'gt', saved);

		expect(loaded.linkImport.getPending()).toBeNull();
		expect(loaded.setHash).toHaveBeenCalledWith('');
	});

	it("a link from another race offers Miscellaneous, and applying it keeps the name 'Player'", async () => {
		const link = await settingsAfter(b => b.player.setRace(Race.RaceOrc));
		const loaded = await loadLink(link, 'm');
		expect(loaded.linkImport.getPending()!.categories).toEqual([Miscellaneous]);

		loaded.linkImport.getPending()!.resolve([Miscellaneous]);

		expect(loaded.player.getRace()).toBe(Race.RaceOrc);
		expect(loaded.player.getName()).toBe('Player');
	});

	it('offers nothing on a first visit when the link differs only by the name the sender loaded with', async () => {
		const sender = await makeIndividualSim();
		loadSettings(sender);
		const link = sender.host.toProto();
		expect(link.player!.name).toBe('Player');

		const loaded = await loadLink(link, 'gtm');

		expect(loaded.linkImport.getPending()).toBeNull();
	});

	it('offers nothing when a renamed sender shares the saved settings', async () => {
		const saved = await settingsAfter(withBonusStats(5));
		const link = await settingsAfter(b => {
			withBonusStats(5)(b);
			b.player.setName('Thrall');
		});

		const loaded = await loadLink(link, 'gtm', saved);

		expect(loaded.linkImport.getPending()).toBeNull();
		expect(loaded.player.getName()).toBe('Player');
	});

	it('offers a category the link names twice once', async () => {
		const link = await settingsAfter(withBonusStats(9));

		const loaded = await loadLink(link, 'gg');

		expect(loaded.linkImport.getPending()!.categories).toEqual([Gear]);
	});

	it('keeps a ref stat from an unanswered UI settings link out of the player and the autosave', async () => {
		const saved = await settingsAfter(withBonusStats(5));
		const link = await settingsAfter(b => {
			b.player.setRefStat('dpsRefStat', Stat.StatAgility);
			b.sim.setIterations(1234);
		});

		const loaded = await loadLink(link, 'u', saved);

		expect(loaded.linkImport.getPending()!.categories).toEqual([UISettings]);
		expect(loaded.player.getRefStat('dpsRefStat')).toBeUndefined();
		expect(IndividualSimSettings.fromJsonString(loaded.env.storage.getItem(STORAGE_KEY)!).dpsRefStat).toBe(saved.dpsRefStat);
	});

	it('warns, clears the hash and the offer when the answer fails to apply', async () => {
		const link = await settingsAfter(b => b.player.setTalentsString(linkedTalents));
		const loaded = await loadLink(link, 'gt');
		loaded.host.fromProto = () => {
			throw new Error('apply failed');
		};
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		expect(() => loaded.linkImport.getPending()!.resolve([Talents])).not.toThrow();

		expect(warn).toHaveBeenCalledWith(expect.stringContaining('apply failed'));
		expect(loaded.setHash).toHaveBeenCalledWith('');
		expect(loaded.linkImport.getPending()).toBeNull();
	});

	it('restores the loaded state when a trial apply throws', async () => {
		const saved = await settingsAfter(withBonusStats(5));
		const link = await settingsAfter(b => b.player.setTalentsString(linkedTalents));
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		const loaded = await loadLink(link, 'gt', saved, ({ host }) => {
			const fromProto = host.fromProto;
			host.fromProto = (settings, categories) => {
				fromProto(settings, categories);
				if (categories?.length && settings.player?.talentsString === linkedTalents) throw new Error('trial failed');
			};
		});

		expect(warn).toHaveBeenCalled();
		expect(loaded.linkImport.getPending()).toBeNull();
		expect(loaded.player.getTalentsString()).not.toBe(linkedTalents);
		expect(loaded.player.getBonusStats().getStat(0)).toBe(5);
		expect(loaded.setHash).toHaveBeenCalledWith('');
	});

	it('clears a hash that does not decode, and offers nothing', async () => {
		const setHash = vi.fn();
		const built = await makeIndividualSim({ env: memoryEnv({ hash: '#abc', search: '', setHash }) });
		const linkImport = new LinkImportPrompt();

		loadSettings(built, linkImport);

		expect(setHash).toHaveBeenCalledWith('');
		expect(linkImport.getPending()).toBeNull();
	});

	it('loads the saved settings again when the restore after the trial throws', async () => {
		const saved = await settingsAfter(withBonusStats(5));
		const link = await settingsAfter(b => b.player.setTalentsString(linkedTalents));
		const expected = (await loadLink(saved, null, saved)).host.toProto();
		let trialSeen = false;
		let thrown = false;
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		const loaded = await loadLink(link, 'gt', saved, ({ host }) => {
			const fromProto = host.fromProto;
			host.fromProto = (settings, categories) => {
				if (categories?.length) trialSeen = true;
				else if (trialSeen && !thrown) {
					thrown = true;
					throw new Error('restore failed');
				}
				fromProto(settings, categories);
			};
		});

		expect(thrown).toBe(true);
		expect(warn).toHaveBeenCalledWith(expect.stringContaining('Failed to restore settings after the link trial'));
		expect(IndividualSimSettings.equals(loaded.host.toProto(), expected)).toBe(true);
	});

	it("keeps the rotation's defensives threshold under a link whose cooldowns hold none", async () => {
		const saved = await settingsAfter(b => b.player.setAplRotation(APLRotation.create({ type: APLRotationType.TypeAuto })));
		const link = await settingsAfter(b => {
			b.player.setAplRotation(APLRotation.create({ type: APLRotationType.TypeAuto }));
			b.player.setSimpleCooldowns(Cooldowns.create({ hpPercentForDefensives: 0.4 }));
		});
		link.player!.cooldowns = Cooldowns.create();

		const loaded = await loadLink(link, 'r', saved);
		loaded.linkImport.getPending()!.resolve([Rotation]);

		expect(loaded.player.getSimpleCooldowns().hpPercentForDefensives).toBe(0.4);
	});

	it("keeps the player's ref stat under a UI settings link that carries none", async () => {
		const saved = await settingsAfter(b => b.player.setRefStat('dpsRefStat', Stat.StatAgility));
		const link = await settingsAfter(b => b.sim.setIterations(1234));

		const loaded = await loadLink(link, 'u', saved);
		expect(loaded.player.getRefStat('dpsRefStat')).toBe(Stat.StatAgility);
		loaded.linkImport.getPending()!.resolve([UISettings]);

		expect(loaded.sim.getIterations()).toBe(1234);
		expect(loaded.player.getRefStat('dpsRefStat')).toBe(Stat.StatAgility);
	});

	// The exporter writes such a link when nothing is ticked.
	it('offers everything a link changes when it names no category', async () => {
		const link = await settingsAfter(b => {
			withBonusStats(9)(b);
			b.player.setTalentsString(linkedTalents);
			b.sim.setIterations(1234);
		});
		const loaded = await loadLink(link, '', await settingsAfter(() => {}));
		expect(loaded.linkImport.getPending()!.categories).toEqual([Gear, Talents, UISettings]);

		acceptAll(loaded.linkImport);

		expect(loaded.player.getTalentsString()).toBe(linkedTalents);
		expect(loaded.player.getBonusStats().getStat(0)).toBe(9);
		expect(loaded.sim.getIterations()).toBe(1234);
	});

	it("keeps a UI settings link's ref stat out when the restore after the trial throws", async () => {
		const saved = await settingsAfter(withBonusStats(5));
		const link = await settingsAfter(b => b.player.setRefStat('dpsRefStat', Stat.StatAgility));
		vi.spyOn(console, 'warn').mockImplementation(() => {});

		const loaded = await loadLink(link, 'u', saved, ({ host }) => {
			const fromProto = host.fromProto;
			let trialSeen = false;
			host.fromProto = (settings, categories) => {
				if (categories?.length) trialSeen = true;
				else if (trialSeen) {
					trialSeen = false;
					throw new Error('restore failed');
				}
				fromProto(settings, categories);
			};
		});

		expect(loaded.player.getRefStat('dpsRefStat')).toBeUndefined();
		expect(IndividualSimSettings.fromJsonString(loaded.env.storage.getItem(STORAGE_KEY)!).dpsRefStat).toBe(saved.dpsRefStat);
	});
});

describe('Show power tools', () => {
	it("is one setting for every spec page, outside a page's saved settings, and its defaults keep it", async () => {
		const env = memoryEnv();
		(await makeIndividualSim({ env })).sim.setShowPowerTools(true);

		const protection = await makeIndividualSim({ spec: Spec.SpecProtectionWarrior, env });
		expect(protection.sim.getShowPowerTools()).toBe(true);

		loadSettings(protection);
		protection.host.applyDefaults();
		expect(protection.sim.getShowPowerTools()).toBe(true);
		expect(env.storage.getItem(STORAGE_KEY)).not.toContain('showPowerTools');
	});

	it('stays off on the next page once turned off', async () => {
		const env = memoryEnv();
		(await makeIndividualSim({ env })).sim.setShowPowerTools(true);
		(await makeIndividualSim({ env })).sim.setShowPowerTools(false);

		expect((await makeIndividualSim({ env })).sim.getShowPowerTools()).toBe(false);
	});
});
