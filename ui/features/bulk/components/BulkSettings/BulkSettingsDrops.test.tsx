import { saveEnchantPreset } from '@features/enchant-presets/model/enchant_presets';
import { BulkEnchantSlotOptions, PrecisionMetric } from '@generated/proto/api';
import { ItemSlot } from '@generated/proto/common';
import { UIEnchant } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { PlayerSpec } from '@sim/player/player_spec';
import { PlayerSpecs } from '@sim/player/specs';
import { Gear } from '@sim/proto/gear';
import { bulkState, loadStoredBulkDropsSettings, patchBulkState } from '@sim/settings/bulk_settings';
import { patchSlice, type SimStore } from '@sim/state/sim_store';
import { makeDropsPlayer } from '@testing/sim/bulk_player';
import { BOTANICA, dropsDbFixture, dropsItemsFixture, WARP_SPLINTER, WORN_ITEM_ID } from '@testing/storybook/fixtures/bulk-drops';
import { makeEquippedItem } from '@testing/storybook/fixtures/gear';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { DropsSetupProvider } from '../../context/DropsSetupContext';
import { dropsRequestSettings, setDropsSources } from '../../model/drops/settings';
import { BulkSettings } from './BulkSettings';

// The Drops selection comes off the fixture database and the live gear: nothing here mocks `useDropsSetupRead`.
vi.mock('@sim/hooks/useSimReady', () => ({ useSimReady: () => true }));
vi.mock('@features/reforge/components/ReforgePanel', () => ({ ReforgeSettingsPanel: () => <div data-testid="reforge-settings-body" /> }));
vi.mock('@features/settings/hooks/useCurrentSettings', () => ({ useCurrentSettings: () => null }));
vi.mock('@features/encounter/components/SimEncounterPicker', () => ({ SimEncounterPicker: () => null }));
// A worn item's icon and tooltip load the item database, which no test serves.
vi.mock('../BulkGearStrip', () => ({ BulkGearStrip: () => null }));

beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

const WORN_SLOTS = [ItemSlot.ItemSlotMainHand];
const CLOAK_AGILITY = 849;
const text = (testId: string) => screen.getByTestId(testId).textContent;

const mount = (playerSpec: PlayerSpec<any> = PlayerSpecs.DpsWarrior, reforger: unknown = null) => {
	localStorage.clear();
	const items = dropsItemsFixture();
	// The worn Greatsword is a two-hander.
	const gear = new Gear({ [WORN_SLOTS[0]]: makeEquippedItem({ item: items.find(item => item.id === WORN_ITEM_ID)! }) });
	const player = makeDropsPlayer({
		db: dropsDbFixture(items),
		slice: { gear },
		getPlayerSpec: () => playerSpec,
		getGear: () => gear,
		getEnchants: (slot: ItemSlot) => (slot === ItemSlot.ItemSlotBack ? [UIEnchant.create({ effectId: CLOAK_AGILITY })] : []),
		sim: {
			isNative: false,
			getShowDamageMetrics(this: { store: SimStore }) {
				return this.store.getState().ui.showDamageMetrics;
			},
			getShowHealingMetrics(this: { store: SimStore }) {
				return this.store.getState().ui.showHealingMetrics;
			},
			getShowThreatMetrics(this: { store: SimStore }) {
				return this.store.getState().ui.showThreatMetrics;
			},
			raid: { getPlayer: () => ({ playerSpec }) },
		},
	});
	patchBulkState(player, { mode: 'drops' });
	render(
		<SimHostProvider host={{ player, sim: player.sim, reforger, reforgeOptions: null, getStorageKey: (key: string) => `test-${key}` } as never}>
			<DropsSetupProvider>
				<BulkSettings />
			</DropsSetupProvider>
		</SimHostProvider>,
	);
	return player;
};

describe('BulkSettings Drops run card on the fixture database', () => {
	it('counts the selected items off the selected source and turns Find next upgrade on once candidates are counted', () => {
		const player = mount();
		const simulate = () => screen.getByTestId('bulk-settings-btn') as HTMLButtonElement;

		expect(text('drops-run-selected')).toBe('0');
		expect(simulate().disabled).toBe(true);

		// Warp Splinter drops Warp Splinter's Thorn, the worn Greatsword (not selected) and the Alliance-only Gauntlets of Dissension, which a Human keeps.
		act(() => setDropsSources(player, [`drop:${BOTANICA}:${WARP_SPLINTER}`]));

		expect(text('drops-run-selected')).toBe('2');
		expect(simulate().disabled).toBe(true);

		act(() => patchBulkState(player, { combinations: 2 }));

		expect(simulate().disabled).toBe(false);
	});

	it('notes behind the Items selected help icon the one-handers and off-hand items the worn two-hander skips', async () => {
		const player = mount();
		expect(screen.queryByTestId('drops-run-selected-help')).toBeNull();

		act(() => setDropsSources(player, [`drop:${BOTANICA}:${WARP_SPLINTER}`]));

		// The skipped item is Warp Splinter's Thorn. The Gauntlets of Dissension go in no hand.
		fireEvent.focus(screen.getByTestId('drops-run-selected-help'));
		expect(await screen.findByText(english.bulk_tab.drops.run.two_hander_skipped)).toBeTruthy();
	});

	it('stores the Combined gain tick, off until ticked, and leaves the count alone', () => {
		const player = mount();
		const box = screen.getByRole('checkbox', { name: english.bulk_tab.drops.run.combined_gain });
		const version = bulkState(player).v.settings;
		expect(box.getAttribute('aria-checked')).toBe('false');

		fireEvent.click(box);

		expect(bulkState(player).dropsCombinedGain).toBe(true);
		expect(loadStoredBulkDropsSettings(player)?.dropsCombinedGain).toBe(true);
		expect(bulkState(player).v.settings).toBe(version);
		expect(box.getAttribute('aria-checked')).toBe('true');
	});

	it('sends the enchants of a preset ticked in its Enchant presets group, which ticks it for Gear too', () => {
		const player = mount();
		act(() => {
			saveEnchantPreset(player, { name: 'Agility', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [CLOAK_AGILITY] }] });
			setDropsSources(player, [`drop:${BOTANICA}:${WARP_SPLINTER}`]);
		});
		fireEvent.click(screen.getByTestId('bulk-settings-group-enchants-trigger'));

		fireEvent.click(within(screen.getByTestId('bulk-enchant-presets')).getByRole('checkbox'));

		expect(bulkState(player).enchantPresets.map(preset => [preset.name, preset.checked])).toEqual([['Agility', true]]);
		expect(dropsRequestSettings(player).enchants).toEqual([BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [CLOAK_AGILITY] })]);
	});

	it('holds the stat constraints and the gem settings, which its request sends, and no frozen slots', () => {
		mount(PlayerSpecs.DpsWarrior, { settings: {} });

		expect(screen.getByTestId('bulk-stat-constraints')).toBeTruthy();
		fireEvent.click(screen.getByTestId('bulk-settings-group-reforge-trigger'));
		expect(screen.getByTestId('reforge-settings-body')).toBeTruthy();
		expect(screen.queryByTestId('bulk-settings-group-freezes')).toBeNull();
	});

	it('says that nothing gems the items on a spec without the gem optimizer, and names Suggest Gems on one with it', async () => {
		mount();
		expect(text('drops-run-no-optimizer')).toBe(english.bulk_tab.drops.run.notes.no_optimizer);
		cleanup();

		mount(PlayerSpecs.DpsWarrior, { settings: {} });
		expect(screen.queryByTestId('drops-run-no-optimizer')).toBeNull();
		fireEvent.focus(screen.getByTestId('drops-run-candidates-help'));
		expect(await screen.findByText(english.bulk_tab.drops.run.notes.regemmed)).toBeTruthy();
	});

	describe('Rank by', () => {
		const metrics = english.sidebar.results.metrics;
		const options = () => within(screen.getByTestId('bulk-ranking-metric')).getAllByRole('button') as HTMLButtonElement[];
		const labels = () => options().map(option => option.textContent);
		const pressed = () => options().find(option => option.getAttribute('aria-pressed') === 'true')?.textContent;
		const picker = () => screen.queryByTestId('bulk-ranking-metric-field');
		const TANK = [metrics.dps.label, metrics.tps.label, metrics.dtps.label, metrics.tmi.label];

		it('is left out with only DPS to offer, for damage metrics or for healing metrics on a spec that does not heal', () => {
			const player = mount();
			expect(picker()).toBeNull();

			act(() => patchSlice(player.sim.store, 'ui', { showHealingMetrics: true }));
			expect(picker()).toBeNull();
		});

		it('offers a tank DPS, TPS, DTPS and TMI with threat and healing metrics shown, and no HPS', () => {
			const player = mount(PlayerSpecs.ProtectionWarrior);
			act(() => patchSlice(player.sim.store, 'ui', { showThreatMetrics: true, showHealingMetrics: true }));

			expect(labels()).toEqual(TANK);
		});

		it('offers a DPS spec DPS and TPS with threat metrics shown, stores the pick, shows DPS while it is hidden, and turns off during a run', () => {
			const player = mount();
			act(() => patchSlice(player.sim.store, 'ui', { showThreatMetrics: true }));
			expect(labels()).toEqual([metrics.dps.label, metrics.tps.label]);
			expect(pressed()).toBe(metrics.dps.label);

			fireEvent.click(options()[1]);

			expect(bulkState(player).dropsMetric).toBe(PrecisionMetric.PrecisionMetricTps);
			expect(loadStoredBulkDropsSettings(player)?.dropsMetric).toBe(PrecisionMetric.PrecisionMetricTps);
			expect(pressed()).toBe(metrics.tps.label);

			act(() => patchSlice(player.sim.store, 'ui', { showThreatMetrics: false, showHealingMetrics: true }));
			expect(picker()).toBeNull();
			expect(bulkState(player).dropsMetric).toBe(PrecisionMetric.PrecisionMetricTps);

			act(() => patchSlice(player.sim.store, 'ui', { showThreatMetrics: true }));
			expect(pressed()).toBe(metrics.tps.label);
			act(() => patchBulkState(player, { isRunning: true }));
			expect(options().every(option => option.disabled)).toBe(true);
		});
	});
});
