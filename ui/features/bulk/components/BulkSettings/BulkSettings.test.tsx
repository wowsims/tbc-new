import { Class, ItemSlot } from '@generated/proto/common';
import { BulkTopResults } from '@generated/proto/ui';
import { BulkSimItemSlot } from '@sim/bulk/constants_auto_gen';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs/index';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { bulkState, loadStoredBulkTopResults, patchBulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { createSimStore, patchSlice, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@sim/bulk/utils', async () => {
	const actual = await vi.importActual<typeof import('@sim/bulk/utils')>('@sim/bulk/utils');
	return { ...actual, getBulkPlayerCanDualWield: () => true, getBulkFreezeWeaponTypes: () => [] };
});
vi.mock('../../model/run/run', () => ({ runBulkBatch: vi.fn() }));
// Gear mode unless a test hands the run card a Builds plan's count.
const buildsPlan = vi.hoisted(() => vi.fn((): unknown => null));
vi.mock('../../context/BulkBuildsContext', () => ({ useBulkBuildsPlan: buildsPlan }));

const reforgePanelProps = vi.fn();
vi.mock('@features/reforge/components/ReforgePanel', () => ({
	ReforgeSettingsPanel: (props: Record<string, unknown>) => {
		reforgePanelProps(props);
		return <div data-testid="reforge-settings-body" />;
	},
}));

const { BulkSettings } = await import('./BulkSettings');

const STORE_KEY = 5;
const RING = { id: 1, equals: () => false } as unknown as EquippedItem;

const mount = (reforger: unknown = null, { powerTools = false, combinations = 0 } = {}) => {
	const store = createSimStore();
	patchSlice(store, 'ui', { showPowerTools: powerTools });
	const gear = { getEquippedItem: (slot: ItemSlot) => (slot === ItemSlot.ItemSlotFinger1 ? RING : null) };
	seedKeyed(store, 'players', STORE_KEY, { gear, v: zeroVersions(PLAYER_FIELDS) } as never);
	const player = {
		sim: { store, isNative: false, env: { storage: localStorage }, waitForInit: () => Promise.resolve() },
		storeKey: STORE_KEY,
		getGear: () => gear,
		getClass: () => Class.ClassWarrior,
		getPlayerSpec: () => PlayerSpecs.DpsWarrior,
	} as unknown as Player<any>;
	seedBulkSettings(player);
	patchBulkState(player, { combinations });
	const host = { player, sim: player.sim, reforger, reforgeOptions: null, getStorageKey: (key: string) => `test-${key}` } as never;
	const { container } = render(
		<SimHostProvider host={host}>
			<BulkSettings />
		</SimHostProvider>,
	);
	const select = (id: string) => container.querySelector<HTMLSelectElement>(`#${id}`)!;
	const openGroup = (group: string) => fireEvent.click(container.querySelector(`[data-testid="bulk-settings-group-${group}-trigger"]`)!);
	return { player, container, select, openGroup };
};

beforeEach(() => {
	localStorage.clear();
	reforgePanelProps.mockClear();
	buildsPlan.mockReturnValue(null);
});

describe('BulkSettings', () => {
	it('keeps the picked slot in the freeze ring select', () => {
		const { player, select, openGroup } = mount();
		openGroup('freezes');
		const ring = select('freeze-ring');

		fireEvent.change(ring, { target: { value: String(ItemSlot.ItemSlotFinger1) } });

		expect(bulkState(player).frozenItems.get(BulkSimItemSlot.ItemSlotFinger)).toBe(RING);
		expect(ring.value).toBe(String(ItemSlot.ItemSlotFinger1));
	});

	it('keeps the picked slot in the freeze weapon select', () => {
		const { player, select, openGroup } = mount();
		openGroup('freezes');
		const weapon = select('freeze-weapon');

		fireEvent.change(weapon, { target: { value: String(ItemSlot.ItemSlotMainHand) } });

		expect(bulkState(player).frozenWeaponSlot).toBe(ItemSlot.ItemSlotMainHand);
		expect(weapon.value).toBe(String(ItemSlot.ItemSlotMainHand));
	});

	it('offers the stat constraints in the batch options group', () => {
		const { container } = mount();

		expect(container.querySelector('[data-testid="bulk-stat-constraints"]')).not.toBeNull();
	});

	it('opens only the batch options group before anything is stored', () => {
		const { container } = mount();

		expect(container.querySelector('[data-testid="bulk-stat-constraints"]')).not.toBeNull();
		expect(container.querySelector('#freeze-ring')).toBeNull();
	});

	it('remembers an opened group in local storage', () => {
		const { openGroup } = mount();

		openGroup('freezes');

		expect(JSON.parse(localStorage.getItem('test-__bulkSettingsGroups')!)).toEqual(['options', 'freezes']);
	});

	it('leaves both groups open, since one does not close the other', () => {
		const { container, openGroup } = mount();

		openGroup('freezes');

		expect(container.querySelector('[data-testid="bulk-stat-constraints"]')).not.toBeNull();
		expect(container.querySelector('#freeze-ring')).not.toBeNull();
	});

	it('renders no reforge group for a spec without a reforge optimizer', () => {
		const { container } = mount();

		expect(container.querySelector('[data-testid="bulk-settings-group-reforge"]')).toBeNull();
	});

	it('runs the reforge settings under their own id prefix', () => {
		const reforger = { settings: {} };
		const { container, openGroup } = mount(reforger);

		openGroup('reforge');

		expect(container.querySelector('[data-testid="reforge-settings-body"]')).not.toBeNull();
		expect(reforgePanelProps).toHaveBeenCalledWith(expect.objectContaining({ model: reforger, idPrefix: 'bulk-reforge-optimizer' }));
	});

	it('in Builds mode offers the stat constraints and the gem settings, which every bundle runs, and no frozen slots', () => {
		buildsPlan.mockReturnValue({
			count: {
				bundles: 2,
				encounters: 1,
				setups: 2,
				runs: 2,
				builds: 2,
				totalIterations: 20_000,
				largestRequestIterations: 10_000,
				largestRequestCandidates: 0,
			},
		});
		const { container } = mount({ settings: {} }, { powerTools: true });

		expect(container.querySelector('[data-testid="bulk-stat-constraints"]')).not.toBeNull();
		expect(container.querySelector('[data-testid="bulk-settings-group-reforge"]')).not.toBeNull();
		expect(container.querySelector('[data-testid="bulk-settings-group-freezes"]')).toBeNull();
	});

	it('offers the top results only with power tools on, at 5', () => {
		mount(null, { powerTools: false });
		expect(screen.queryByTestId('bulk-top-results')).toBeNull();
		cleanup();

		mount(null, { powerTools: true });
		expect(topResultsInput().value).toBe('5');
		expect(allCheckbox().getAttribute('aria-checked')).toBe('false');
	});

	it('estimates the iterations with the top results picked, warns past the limit, and stores the pick', () => {
		const { player } = mount(null, { powerTools: true, combinations: 100 });

		// The ranking's first 1,000 iterations with the ceiling dropping, then the five shown rows and the baseline to 10,000.
		expect(screen.getByTestId('bulk-combinations-count').textContent).toContain('93,600');
		expect(screen.queryByTestId('warning')).toBeNull();
		expect(simulate().disabled).toBe(false);

		fireEvent.click(allCheckbox());

		// Every combination and the baseline to 10,000, past the web limit of 1,000,000.
		expect(screen.getByTestId('bulk-combinations-count').textContent).toContain('1,010,000');
		expect(screen.getByTestId('warning').getAttribute('aria-label')).toContain('lower_top_results');
		expect(simulate().disabled).toBe(true);
		expect(topResultsInput().disabled).toBe(true);
		expect(loadStoredBulkTopResults(player)).toEqual(BulkTopResults.create({ gear: 0 }));

		fireEvent.click(allCheckbox());
		expect(topResultsInput().value).toBe('5');
		expect(simulate().disabled).toBe(false);
		fireEvent.change(topResultsInput(), { target: { value: '3' } });
		fireEvent.blur(topResultsInput());

		expect(bulkState(player).gearTopResults).toBe(3);
		expect(loadStoredBulkTopResults(player)).toEqual(BulkTopResults.create({ gear: 3 }));
	});

	it('ranks 5 with power tools off whatever is stored, and only warns past the iterations limit', () => {
		const { player } = mount(null, { powerTools: false, combinations: 100 });
		act(() => patchBulkState(player, { gearTopResults: 0 }));

		expect(screen.getByTestId('bulk-combinations-count').textContent).toContain('93,600');
		act(() => patchBulkState(player, { combinations: 4_000 }));

		const warning = screen.getByTestId('warning').getAttribute('aria-label')!;
		expect(warning.includes('lower_top_results')).toBe(false);
		expect(simulate().disabled).toBe(false);
	});
});

const topResultsInput = () => within(screen.getByTestId('bulk-top-results')).getByRole('textbox') as HTMLInputElement;
const allCheckbox = () => within(screen.getByTestId('bulk-top-results')).getByRole('checkbox');
const simulate = () => screen.getByTestId('bulk-settings-btn') as HTMLButtonElement;
