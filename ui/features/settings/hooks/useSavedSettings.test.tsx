import { ConsumesSpec, Race, TristateEffect } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { fakeHost } from '@testing/sim/fake_host';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useSavedSettings } from './useSavedSettings';

vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions());

let key = '';

const store = (entries: Record<string, unknown>) => window.localStorage.setItem(key, JSON.stringify(entries));

const load = () =>
	renderHook(() => useSavedSettings(), {
		wrapper: ({ children }: { children: ReactNode }) => (
			<SimHostProvider host={fakeHost({ getSavedSettingsStorageKey: () => key })}>{children}</SimHostProvider>
		),
	}).result.current;

beforeEach(() => {
	// A fresh key per test: `useTypedLocalStorage` caches the raw string per key across a file.
	key = `tbc-test-savedSettings-${Math.random()}`;
});

describe('useSavedSettings', () => {
	it('reads a current entry', () => {
		store({ Raid: { race: 'RaceOrc' } });

		const { entries } = load();
		expect(entries.map(entry => entry.name)).toEqual(['Raid']);
		expect(entries[0].data.race).toBe(Race.RaceOrc);
	});

	// Saves written before e4d97302e6 hold a bool here.
	it('keeps an entry whose improvedSealOfTheCrusader is a legacy bool', () => {
		store({ Legacy: { race: 'RaceOrc', debuffs: { improvedSealOfTheCrusader: true, misery: true } } });

		const { entries } = load();
		expect(entries.map(entry => entry.name)).toEqual(['Legacy']);
		expect(entries[0].data.debuffs?.improvedSealOfTheCrusader).toBe(TristateEffect.TristateEffectImproved);
		expect(entries[0].data.debuffs?.misery).toBe(true);
	});

	// `toJson` writes an enum as its name, so the migration has to tell the bool from a truthy name.
	it('leaves a current enum name alone', () => {
		store({ Current: { debuffs: { improvedSealOfTheCrusader: 'TristateEffectRegular' } } });

		expect(load().entries[0].data.debuffs?.improvedSealOfTheCrusader).toBe(TristateEffect.TristateEffectRegular);
	});

	// An entry states no version, so the codec has to bring its consumes to today's fields. The live site wrote this one.
	it('keeps the consumables of an entry from before settings version 17', () => {
		store({
			Live: { consumables: { potId: 22838, conjuredId: 12662, explosiveId: 30217, superSapper: true, ohImbueId: 29453, scrollAgi: true } },
		});

		expect(load().entries[0].data.consumables).toEqual(
			ConsumesSpec.create({ offensivePotId: 22838, conjuredId: 12662, explosiveId: 23737, ohImbueId: 23529, extraIds: [27498, 23827] }),
		);
	});

	it('keeps the rest of an entry that holds a field this build does not know', () => {
		store({ Newer: { race: 'RaceOrc', notAField: 1 } });

		expect(load().entries[0].data.race).toBe(Race.RaceOrc);
	});

	it('does not drop the other entries of the slot', () => {
		store({ Legacy: { debuffs: { improvedSealOfTheCrusader: true } }, Current: { race: 'RaceOrc' } });

		expect(load().entries.map(entry => entry.name)).toEqual(['Legacy', 'Current']);
	});
});
