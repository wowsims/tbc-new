import { savedGroupStorageKey } from '@features/settings/model/settings_groups';
import { ConsumesSpec, Race, TristateEffect } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { fakeHost } from '@testing/sim/fake_host';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useSavedGroup } from './useSavedSettings';

vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions());

let key = '';
let prefix = '';

const host = () => fakeHost({ getSavedSettingsStorageKey: () => key, getStorageKey: (keyPart: string) => `${prefix}${keyPart}` });
const store = (storageKey: string, entries: Record<string, unknown>) => window.localStorage.setItem(storageKey, JSON.stringify(entries));

const load = <T,>(hook: () => T) =>
	renderHook(hook, {
		wrapper: ({ children }: { children: ReactNode }) => <SimHostProvider host={host()}>{children}</SimHostProvider>,
	}).result.current;

beforeEach(() => {
	// A fresh key per test: `useTypedLocalStorage` caches the raw string per key across a file.
	key = `tbc-test-savedSettings-${Math.random()}`;
	prefix = `tbc-test-${Math.random()}-`;
});

describe('useSavedGroup', () => {
	it("reads its own group's entries", () => {
		store(savedGroupStorageKey(host(), 'character'), { Orc: { race: 'RaceOrc' } });
		store(savedGroupStorageKey(host(), 'buffs'), { Raid: { raidBuffs: { arcaneBrilliance: true } } });
		store(key, { Whole: { race: 'RaceTroll' } });

		const { entries } = load(() => useSavedGroup('character'));
		expect(entries.map(entry => entry.name)).toEqual(['Orc']);
		expect(entries[0].data.race).toBe(Race.RaceOrc);
	});

	it("leaves out another group's fields that an entry holds", () => {
		store(savedGroupStorageKey(host(), 'buffs'), { Raid: { race: 'RaceOrc', raidBuffs: { arcaneBrilliance: true } } });

		const [{ data }] = load(() => useSavedGroup('buffs')).entries;
		expect(data.raidBuffs?.arcaneBrilliance).toBe(true);
		expect(data.race).toBe(Race.RaceUnknown);
	});

	// Saves written before e4d97302e6 hold a bool here.
	it('keeps an entry whose improvedSealOfTheCrusader is a legacy bool', () => {
		store(savedGroupStorageKey(host(), 'buffs'), {
			Legacy: { debuffs: { improvedSealOfTheCrusader: true, misery: true } },
			Off: { debuffs: { improvedSealOfTheCrusader: false } },
			Current: { debuffs: { improvedSealOfTheCrusader: 'TristateEffectRegular' } },
		});

		const { entries } = load(() => useSavedGroup('buffs'));
		expect(entries.map(({ name, data }) => [name, data.debuffs?.improvedSealOfTheCrusader])).toEqual([
			['Legacy', TristateEffect.TristateEffectImproved],
			['Off', TristateEffect.TristateEffectMissing],
			['Current', TristateEffect.TristateEffectRegular],
		]);
		expect(entries[0].data.debuffs?.misery).toBe(true);
	});

	// An entry states no version, so the codec has to bring its consumes to today's fields. The live site wrote this one.
	it('keeps the consumables of an entry from before settings version 17', () => {
		store(savedGroupStorageKey(host(), 'consumables'), {
			Live: { consumables: { potId: 22838, conjuredId: 12662, explosiveId: 30217, superSapper: true, ohImbueId: 29453, scrollAgi: true } },
		});

		expect(load(() => useSavedGroup('consumables')).entries[0].data.consumables).toEqual(
			ConsumesSpec.create({ offensivePotId: 22838, conjuredId: 12662, explosiveId: 23737, ohImbueId: 23529, extraIds: [27498, 23827] }),
		);
	});

	it('keeps the rest of an entry that holds a field this build does not know', () => {
		store(savedGroupStorageKey(host(), 'character'), { Newer: { race: 'RaceOrc', notAField: 1 } });

		expect(load(() => useSavedGroup('character')).entries[0].data.race).toBe(Race.RaceOrc);
	});
});
