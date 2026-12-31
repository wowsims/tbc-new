import { Stat } from '@generated/proto/common';
import { SavedEPWeights } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Stats } from '@sim/proto/stats';
import { createSimStore, patchKeyed, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { olderUnitStats } from '@testing/saved_panel';
import { act, fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SavedEpWeights } from './SavedEpWeights';

const source = vi.hoisted(() => {
	const listeners = new Set<() => void>();
	return {
		listeners,
		subscribe: (onChange: () => void) => {
			listeners.add(onChange);
			return () => listeners.delete(onChange);
		},
		notify: () => listeners.forEach(listener => listener()),
	};
});

vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions(source.subscribe));

const STRINGS = vi.hoisted(
	() =>
		({
			'sidebar.buttons.stat_weights.modal.ep': 'EP',
			'sidebar.buttons.stat_weights.title': 'Stat Weights',
			'sidebar.buttons.stat_weights.saved_ep_weights.title': 'Saved EP weights',
			'common.name': 'Name',
		}) as Record<string, string>,
);
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => STRINGS[key] ?? key } }));

const trackEvent = vi.hoisted(() => vi.fn());
vi.mock('../../../../tracking/utils', () => ({ trackEvent }));

const STORAGE_KEY = 'tbc-warrior-savedEPWeights';

const weights = (agility: number) => new Stats().withStat(Stat.StatAgility, agility);
const storedJson = (agility: number) => SavedEPWeights.toJson(SavedEPWeights.create({ epWeights: weights(agility).toProto() }));
const MIXED = new Stats().withStat(Stat.StatAgility, 4).withStat(Stat.StatMeleeCritRating, 1.75).withStat(Stat.StatStrength, 2);
const MIXED_JSON = SavedEPWeights.toJson(SavedEPWeights.create({ epWeights: MIXED.toProto() }));

class FakePlayer {
	storeKey = 0;
	sim = { store: createSimStore() };

	constructor() {
		seedKeyed(this.sim.store, 'players', this.storeKey, { epWeights: new Stats(), v: zeroVersions(PLAYER_FIELDS) } as never);
	}

	get epWeights(): Stats {
		return this.sim.store.getState().players[this.storeKey].epWeights;
	}
	set epWeights(next: Stats) {
		patchKeyed(this.sim.store, 'players', this.storeKey, { epWeights: next }, ['epWeights']);
	}

	getEpWeights() {
		return this.epWeights;
	}
	setEpWeights = vi.fn((next: Stats) => {
		this.epWeights = next;
	});
}

let player: FakePlayer;
let host: any;
let presets: Array<any>;

const setup = () => {
	source.listeners.clear();
	trackEvent.mockClear();
	window.localStorage.clear();
	player = new FakePlayer();
	presets = [];
	host = {
		player,
		sim: { waitForInit: () => Promise.resolve() },
		get individualConfig() {
			return { presets: { epWeights: presets } };
		},
		getSavedEPWeightsStorageKey: () => STORAGE_KEY,
	};
};

// The presets and the stored sets both land on `waitForInit`, so every assertion about a chip has to
// come after that microtask.
const renderManager = async () => {
	const result = render(
		<SimHostProvider host={host}>
			<SavedEpWeights />
		</SimHostProvider>,
	);
	await act(async () => {});
	return result;
};

const nameInput = () => document.querySelector<HTMLInputElement>('[data-testid="saved-data-save-input"]')!;
const saveButton = () => document.querySelector<HTMLButtonElement>('[data-testid="saved-data-save-button"]')!;
const chips = (section: 'presets' | 'custom') => [
	...document.querySelectorAll(`:is(.saved-data-${section}, [data-testid="saved-data-${section}"]) [data-testid="saved-data-set-chip"]`),
];
const chipNamed = (name: string) => [...document.querySelectorAll('[data-testid="saved-data-set-chip"]')].find(chip => chip.textContent?.startsWith(name))!;
const stored = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');

beforeEach(setup);

describe('SavedEpWeights', () => {
	describe('saving', () => {
		it('writes the current weights under the typed name and shows them as a chip', async () => {
			player.epWeights = weights(5);
			await renderManager();

			fireEvent.change(nameInput(), { target: { value: 'Raiding' } });
			fireEvent.click(saveButton());

			expect(chips('custom').map(chip => chip.textContent)).toEqual(['Raiding']);
			expect(stored()).toEqual({ Raiding: storedJson(5) });
			expect(trackEvent).toHaveBeenCalledWith({ action: 'settings', category: 'save', label: 'EP' });
		});
	});

	describe('loading', () => {
		it('restores a stored set and reports it', async () => {
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ Raiding: storedJson(4) }));
			await renderManager();

			fireEvent.click(chipNamed('Raiding').querySelector('[data-testid="saved-data-set-name"]')!);

			expect(player.setEpWeights).toHaveBeenCalledTimes(1);
			expect(player.getEpWeights().equals(weights(4))).toBe(true);
			expect(trackEvent).toHaveBeenCalledWith({ action: 'settings', category: 'load', label: 'EP' });
		});

		it("runs a preset's onLoad", async () => {
			const onLoad = vi.fn();
			presets = [{ name: 'Default', epWeights: weights(3), onLoad }];
			await renderManager();

			fireEvent.click(chipNamed('Default').querySelector('[data-testid="saved-data-set-name"]')!);

			expect(onLoad).toHaveBeenCalledWith(player);
		});

		it('leaves the clicked set in the name input even when a preset holds the same weights', async () => {
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ Mine: storedJson(3) }));
			presets = [{ name: 'Default', epWeights: weights(3) }];
			await renderManager();

			fireEvent.click(chipNamed('Mine').querySelector('[data-testid="saved-data-set-name"]')!);

			expect(nameInput().value).toBe('Mine');
		});

		it('marks every set holding the current weights active, not just the one that named the input', async () => {
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ Mine: storedJson(3) }));
			presets = [{ name: 'Default', epWeights: weights(3) }];
			player.epWeights = weights(3);
			await renderManager();

			expect(chipNamed('Mine').hasAttribute('data-active')).toBe(true);
			expect(chipNamed('Default').hasAttribute('data-active')).toBe(true);
		});

		it('lists a set with a field this build does not know', async () => {
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ Newer: { ...(storedJson(3) as object), addedLater: 1 } }));
			await renderManager();

			expect(chips('custom').map(chip => chip.textContent)).toEqual(['Newer']);
		});

		it('marks a set saved under an older proto version active while its weights are current, and stores it in the current form', async () => {
			window.localStorage.setItem(
				STORAGE_KEY,
				JSON.stringify({ Mine: SavedEPWeights.toJson(SavedEPWeights.create({ epWeights: olderUnitStats(weights(3).toProto()) })) }),
			);
			player.epWeights = weights(3);
			await renderManager();

			expect(chipNamed('Mine').hasAttribute('data-active')).toBe(true);
			expect(stored()).toEqual({ Mine: storedJson(3) });
		});

		// The only part of this that can lose data, and no gate covers it: an entry saved under the old
		// storage key has to keep loading. Every stat, not just the one the rest of these tests carry.
		it('reads a set stored under the key the vanilla manager wrote', async () => {
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ Raiding: MIXED_JSON }));
			await renderManager();

			expect(chips('custom').map(chip => chip.textContent)).toEqual(['Raiding']);
			fireEvent.click(chipNamed('Raiding').querySelector('[data-testid="saved-data-set-name"]')!);
			expect(player.getEpWeights().equals(MIXED)).toBe(true);
		});
	});

	describe('presets', () => {
		it('hides a preset whose enableWhen is false', async () => {
			presets = [
				{ name: 'On', epWeights: weights(1), enableWhen: () => true },
				{ name: 'Off', epWeights: weights(2), enableWhen: () => false },
			];
			await renderManager();

			expect(chipNamed('On').hasAttribute('data-disabled')).toBe(false);
			expect(chipNamed('Off').hasAttribute('data-disabled')).toBe(true);
		});

		it('renders each section only once it has a chip', async () => {
			presets = [{ name: 'Default', epWeights: weights(3) }];
			await renderManager();

			expect(document.querySelector('[data-testid="saved-data-presets"]')).toBeTruthy();
			expect(document.querySelector('[data-testid="saved-data-custom"]')).toBeNull();
		});
	});
});
