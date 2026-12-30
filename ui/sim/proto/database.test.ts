import { EnchantType, HandType, ItemSlot, ItemSpec, ItemType, WeaponType } from '@generated/proto/common';
import { SimDatabase, SimEnchant } from '@generated/proto/db';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Database } from './database';

// `Database.get` memoises its load in module scope, so every case resets the module registry to get
// a fresh memo rather than sharing one across tests.
// Fake timers are installed *after* the dynamic import, not in `beforeEach`: the module loader's own
// microtasks run on a frozen clock otherwise, and the retry case fails intermittently.
const freshDatabase = async () => {
	vi.resetModules();
	const { Database } = await import('./database');
	vi.useFakeTimers();
	return Database;
};

const okResponse = () => ({ json: () => Promise.resolve({}) });
// An older build's file, which the page cannot read.
const staleResponse = () => ({ json: () => Promise.resolve({ fieldOfAnOlderBuild: 1 }) });

// `runAllTimersAsync` drains what is scheduled when it is called; the retry schedules its next
// backoff from inside a rejection handler, so under load the third attempt can be scheduled after
// the drain has already finished. Advancing until the call count settles is deterministic.
const drainRetries = async (fetchMock: { mock: { calls: unknown[] } }, until: number) => {
	for (let i = 0; i < 20 && fetchMock.mock.calls.length < until; i++) await vi.advanceTimersByTimeAsync(1000);
};

describe('Database.get', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('retries a failing load before giving up', async () => {
		const fetchMock = vi.fn().mockRejectedValueOnce(new Error('boom')).mockRejectedValueOnce(new Error('boom')).mockResolvedValue(okResponse());
		vi.stubGlobal('fetch', fetchMock);

		const Database = await freshDatabase();
		const loaded = expect(Database.get()).resolves.toBeDefined();
		await drainRetries(fetchMock, 3);
		await loaded;

		expect(fetchMock).toHaveBeenCalledTimes(3);
	}, 30000);

	it("skips the browser cache on a retry, so an older build's file does not fail every attempt", async () => {
		const fetchMock = vi.fn((_url: string, init?: RequestInit) => Promise.resolve(init?.cache === 'reload' ? okResponse() : staleResponse()));
		vi.stubGlobal('fetch', fetchMock);

		const Database = await freshDatabase();
		const loaded = expect(Database.get()).resolves.toBeDefined();
		await drainRetries(fetchMock, 2);
		await loaded;

		expect(fetchMock).toHaveBeenCalledTimes(2);
	}, 30000);

	describe('when the browser used its copy without a check, as on Back or in a restored tab', () => {
		const file = (name: string, rest = {}) => Promise.resolve({ json: () => Promise.resolve({ consumables: [{ id: 5, name }], ...rest }) });
		// The name of the loaded potion, with `current` as the site's answer.
		const loadedName = async (current: () => Promise<unknown>) => {
			vi.stubGlobal(
				'fetch',
				vi.fn((_url: string, init?: RequestInit) => (init?.cache === 'no-cache' ? current() : file('Old'))),
			);
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			const Database = await freshDatabase();
			// The fake timers bring a `performance` of their own.
			vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
				{ name: 'https://www.wowsims.com/tbc/assets/database/db.json', transferSize: 0 } as PerformanceResourceTiming,
			]);
			return (await Database.get()).getConsumable(5)?.name;
		};

		it('asks the site for the current file', async () => {
			expect(await loadedName(() => file('New'))).toBe('New');
		}, 30000);

		it.each([
			['the site does not answer', () => Promise.reject(new TypeError('Failed to fetch'))],
			["the file is a newer build's, which this page cannot read", () => file('New', { fieldOfANewerBuild: 1 })],
		])(
			'keeps the copy when %s',
			async (_case, current) => {
				expect(await loadedName(current)).toBe('Old');
			},
			30000,
		);
	});

	// The regression this exists for: the memo used to hold the rejected promise for the page
	// lifetime, so every later caller awaited the same failure and the app could not recover.
	it('does not memoize a failure — a later call tries again and can succeed', async () => {
		const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
		vi.stubGlobal('fetch', fetchMock);

		const Database = await freshDatabase();
		// The assertion is attached before the timers run: `get()` rejects while they are draining,
		// and a rejection with no handler yet attached surfaces as an unhandled rejection.
		const first = expect(Database.get()).rejects.toThrow('offline');
		await drainRetries(fetchMock, 3);
		await first;

		const attemptsWhileFailing = fetchMock.mock.calls.length;
		fetchMock.mockResolvedValue(okResponse());

		const attemptsBeforeSecond = fetchMock.mock.calls.length;
		const second = expect(Database.get()).resolves.toBeDefined();
		await drainRetries(fetchMock, attemptsBeforeSecond + 1);
		await second;
		expect(fetchMock.mock.calls.length).toBeGreaterThan(attemptsWhileFailing);
	}, 30000);

	it('shares one load between concurrent callers', async () => {
		const fetchMock = vi.fn().mockResolvedValue(okResponse());
		vi.stubGlobal('fetch', fetchMock);

		const Database = await freshDatabase();
		const [a, b] = await Promise.all([Database.get(), Database.get()]);

		expect(a).toBe(b);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	}, 30000);

	const loaded = async (body: object) => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: () => Promise.resolve(body) }));
		return (await freshDatabase()).get();
	};
	const GREATER_IMPACT = {
		effectId: 963,
		spellId: 13937,
		name: '2H Weapon - Greater Impact',
		type: ItemType.ItemTypeWeapon,
		enchantType: EnchantType.EnchantTypeTwoHand,
	};
	const MAJOR_STRIKING = { effectId: 963, itemId: 22552, spellId: 27967, name: 'Weapon - Major Striking', type: ItemType.ItemTypeWeapon };
	const weapon = (id: number, handType: HandType) => ({
		id,
		type: ItemType.ItemTypeWeapon,
		weaponType: WeaponType.WeaponTypeSword,
		handType,
		scalingOptions: { 0: {} },
	});

	it('returns every row of an effect id once, across the slots it fits', async () => {
		const db = await loaded({ enchants: [GREATER_IMPACT, MAJOR_STRIKING, { effectId: 368, itemId: 1, type: ItemType.ItemTypeBack }] });

		expect(db.getEnchantsByEffectId(963).map(enchant => enchant.name)).toEqual([GREATER_IMPACT.name, MAJOR_STRIKING.name]);
		expect(db.getEnchantsByEffectId(1)).toEqual([]);
		expect(db.getAllEnchants()).toHaveLength(3);
	}, 30000);

	it('loads the row of an effect id that fits the item, and the first row when none does', async () => {
		const db = await loaded({
			enchants: [GREATER_IMPACT, MAJOR_STRIKING, { ...GREATER_IMPACT, effectId: 5 }],
			items: [weapon(1, HandType.HandTypeOneHand), weapon(2, HandType.HandTypeTwoHand)],
		});
		const enchantOn = (id: number, enchant: number) => db.lookupItemSpec(ItemSpec.create({ id, enchant }))?.enchant?.name;

		expect(enchantOn(1, 963)).toBe(MAJOR_STRIKING.name);
		expect(enchantOn(2, 963)).toBe(GREATER_IMPACT.name);
		expect(enchantOn(1, 5)).toBe(GREATER_IMPACT.name);
		expect(db.getEnchants(ItemSlot.ItemSlotMainHand)).toHaveLength(3);
	}, 30000);

	it('lists the raid zones some item drops in, by name', async () => {
		const drop = (zoneId: number) => ({ drop: { zoneId } });
		const db = await loaded({
			zones: [
				{ id: 3457, name: 'Karazhan' },
				{ id: 3959, name: 'Black Temple' },
				{ id: 4075, name: 'Sunwell Plateau' },
				{ id: 3562, name: 'Hellfire Ramparts' },
			],
			items: [
				{ id: 10, scalingOptions: { 0: {} }, sources: [drop(3457), drop(3562)] },
				{ id: 11, scalingOptions: { 0: {} }, sources: [drop(3959)] },
			],
		});

		expect(db.getRaidDropZones().map(zone => zone.name)).toEqual(['Black Temple', 'Karazhan']);
	}, 30000);
});

describe('Database.getSpellIconData', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('asks Wowhead once for a spell it does not have, and logs no error', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		let requests = 0;
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string) => {
				if (!url.includes('nether.wowhead.com')) return Response.json({});
				requests++;
				return Response.json({ error: 'Entity not found' }, { status: 404 });
			}),
		);

		const Database = await freshDatabase();
		vi.useRealTimers();
		expect((await Database.getSpellIconData(1)).name).toBe('');
		await Database.getSpellIconData(1);
		expect(requests).toBe(1);
		expect(logged).not.toHaveBeenCalled();
		logged.mockRestore();
	});
});

describe('Database.mergeSimDatabases', () => {
	it('keeps the enchant rows of one effect id that differ in type', () => {
		const twoHand = SimEnchant.create({ effectId: 963, type: ItemType.ItemTypeWeapon, enchantType: EnchantType.EnchantTypeTwoHand });
		const oneHand = SimEnchant.create({ effectId: 963, type: ItemType.ItemTypeWeapon });

		const merged = Database.mergeSimDatabases(SimDatabase.create({ enchants: [twoHand] }), SimDatabase.create({ enchants: [oneHand, twoHand] }));

		expect(merged.enchants).toEqual([twoHand, oneHand]);
	});
});

describe('Database.loadLeftoversIfNecessary', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	const LEFTOVER = { items: [{ id: 5 }] } as never;
	const leftoversResponse = () => ({ json: () => Promise.resolve({ items: [{ id: 5, scalingOptions: { 0: {} } }] }) });
	const serve = (leftovers: () => Promise<unknown>) => {
		const fetchMock = vi.fn((url: string) => (url.includes('leftover') ? leftovers() : Promise.resolve(okResponse())));
		vi.stubGlobal('fetch', fetchMock);
		return fetchMock;
	};

	it('retries a failing load of the leftovers', async () => {
		const leftovers = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(leftoversResponse());
		const fetchMock = serve(leftovers);

		const Database = await freshDatabase();
		const loaded = Database.loadLeftoversIfNecessary(LEFTOVER);
		await drainRetries(fetchMock, 3);

		expect((await loaded).getItemById(5)).toBeDefined();
		expect(leftovers).toHaveBeenCalledTimes(2);
	}, 30000);

	it('skips the browser cache on a retry of the leftovers', async () => {
		const leftovers = vi.fn((init?: RequestInit) => Promise.resolve(init?.cache === 'reload' ? leftoversResponse() : staleResponse()));
		const fetchMock = vi.fn((url: string, init?: RequestInit) => (url.includes('leftover') ? leftovers(init) : Promise.resolve(okResponse())));
		vi.stubGlobal('fetch', fetchMock);

		const Database = await freshDatabase();
		const loaded = Database.loadLeftoversIfNecessary(LEFTOVER);
		await drainRetries(fetchMock, 3);

		expect((await loaded).getItemById(5)).toBeDefined();
		expect(leftovers).toHaveBeenCalledTimes(2);
	}, 30000);

	// The caller goes on to look the items up and save the result, so a missing one must not pass for an empty slot.
	it('rejects when the leftovers never load', async () => {
		const fetchMock = serve(() => Promise.reject(new Error('offline')));

		const Database = await freshDatabase();
		const loaded = expect(Database.loadLeftoversIfNecessary(LEFTOVER)).rejects.toThrow('offline');
		await drainRetries(fetchMock, 4);
		await loaded;

		expect(fetchMock).toHaveBeenCalledTimes(4);
	}, 30000);
});
