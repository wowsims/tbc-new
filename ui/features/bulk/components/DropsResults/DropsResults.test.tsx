import { PrecisionMetric } from '@generated/proto/api';
import { Faction, GemColor, ItemSlot, ItemSpec } from '@generated/proto/common';
import { type UIEnchant, UIGem, type UIItem, UIItem_FactionRestriction } from '@generated/proto/ui';
import { translateSlotName } from '@i18n/localization';
import type { BulkRankedResult, BulkResults } from '@sim/bulk/types';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { ActionId } from '@sim/proto/action_id';
import { EquippedItem } from '@sim/proto/equipped_item';
import type { Gear } from '@sim/proto/gear';
import { bulkState, loadStoredBulkDropsSettings, patchBulkState } from '@sim/settings/bulk_settings';
import {
	type BulkDropsItemOrder,
	type BulkSlice,
	patchKeyed,
	patchSlice,
	PLAYER_FIELDS,
	type PlayerSlice,
	seedKeyed,
	zeroVersions,
} from '@sim/state/sim_store';
import { makeBulkPlayer } from '@testing/sim/bulk_player';
import {
	ARMWRAPS,
	BOTANICA,
	CHAMPION,
	dropsDbFixture,
	dropsItemsFixture,
	dropsNamesFixture,
	dropsOtherMetric,
	dropsResultsFixture,
	FREYWINN,
	IRON_HAND,
	MAIDEN,
	RING,
	SARANNIS,
	THORN,
	WARP_SPLINTER,
} from '@testing/storybook/fixtures/bulk-drops';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DropsSetupProvider } from '../../context/DropsSetupContext';
import { setDropsMetric, setDropsOrder, setDropsSources } from '../../model/drops/settings';
import { runBulkBatch } from '../../model/run/run';
import { DropsResults } from './DropsResults';

vi.mock('@i18n/config', () => ({
	default: {
		t: (key: string, options?: { count?: number; skipped?: number; total?: number }) =>
			options?.skipped !== undefined ? `${key} ${options.skipped}/${options.total}` : options?.count === undefined ? key : `${key}#${options.count}`,
	},
}));
vi.mock('@sim/hooks/useActionId', async importOriginal => ({
	...(await importOriginal<typeof import('@sim/hooks/useActionId')>()),
	useActionId: () => ({ iconUrl: 'icon.jpg', name: '', href: '', ready: true }),
}));
vi.mock('@sim/proto/enchants', () => ({ getEnchantDescription: async (enchant: UIEnchant) => enchant.name }));
const toastAdd = vi.hoisted(() => vi.fn(() => 'toast-1'));
const toastClose = vi.hoisted(() => vi.fn());
// The standard area's manager only: the results' own inline note renders through the real kit.
vi.mock('@ui-kit/Toast', async importOriginal => ({ ...(await importOriginal<object>()), toastManager: { add: toastAdd, close: toastClose } }));
vi.mock('@sim/hooks/useSimReady', () => ({ useSimReady: () => true }));
vi.mock('../../model/run/run', () => ({ runBulkBatch: vi.fn(async () => {}) }));

const RESULTS = 'bulk_tab.drops.results';
const names = dropsNamesFixture();

let player: Player<any>;
let gear: Gear;

interface MountOptions {
	empty?: boolean;
	phase?: number;
	view?: 'sources' | 'items';
	itemOrder?: BulkDropsItemOrder;
	runSources?: (all: string[]) => string[];
	chains?: (chains: BulkRankedResult[][]) => BulkRankedResult[][];
	/** The faction the run started with. The player's live one is `liveFaction`. */
	runFaction?: Faction;
	liveFaction?: Faction;
	itemsOf?: (items: UIItem[]) => UIItem[];
	combined?: BulkSlice['dropsCombined'];
	/** Fields of the run's results, such as how its baseline was gemmed. */
	patchResults?: (results: BulkResults) => Partial<BulkResults>;
	runMetric?: PrecisionMetric;
	threat?: boolean;
	/** A Protection warrior, offered DTPS and TMI while threat metrics show. */
	tank?: boolean;
}

const mount = ({
	empty = false,
	phase,
	view,
	itemOrder,
	runSources,
	chains,
	runFaction = Faction.Alliance,
	liveFaction = Faction.Alliance,
	itemsOf,
	combined = null,
	patchResults,
	runMetric = PrecisionMetric.PrecisionMetricDps,
	threat = false,
	tank = false,
}: MountOptions = {}) => {
	const items = itemsOf ? itemsOf(dropsItemsFixture()) : dropsItemsFixture();
	const { dropsResults, dropsRunSources } = dropsResultsFixture();
	gear = dropsResults[0].results.currentGear;
	if (chains) dropsResults[0].results.chains = chains(dropsResults[0].results.chains);
	for (const entry of dropsResults) entry.results.metric = runMetric;
	if (patchResults) Object.assign(dropsResults[0].results, patchResults(dropsResults[0].results));
	player = makeBulkPlayer({
		getGear: () => gear,
		setGear: (next: Gear) => {
			gear = next;
		},
		getFaction: () => liveFaction,
		getSpec: () => PlayerSpecs.DpsWarrior.specID,
		getClass: () => PlayerSpecs.DpsWarrior.classID,
		...(tank ? { getPlayerSpec: () => PlayerSpecs.ProtectionWarrior } : {}),
		sim: {
			getPhase(this: { store: { getState: () => any } }) {
				return this.store.getState().sim.phase;
			},
			db: {
				...dropsDbFixture(items),
				lookupItemSpec: (spec: ItemSpec) => {
					const item = items.find(candidate => candidate.id === spec.id);
					return item ? new EquippedItem({ item }) : null;
				},
			},
		},
	});
	// The item cells' tooltips read the worn gear from the player's slice.
	seedKeyed(player.sim.store, 'players', 0, { gear, v: zeroVersions(PLAYER_FIELDS) } as unknown as PlayerSlice);
	if (phase !== undefined) patchSlice(player.sim.store, 'sim', { phase });
	patchSlice(player.sim.store, 'ui', { showThreatMetrics: threat });
	patchBulkState(player, {
		dropsRunFaction: runFaction,
		dropsResults: empty ? null : dropsResults,
		dropsRunSources: runSources ? runSources(dropsRunSources) : dropsRunSources,
		dropsCombined: combined,
		...(view ? { dropsView: view } : {}),
		...(itemOrder ? { dropsItemOrder: itemOrder } : {}),
	});
	return render(
		<SimHostProvider host={{ player, sim: player.sim } as never}>
			<DropsSetupProvider>
				<DropsResults />
			</DropsSetupProvider>
		</SimHostProvider>,
	);
};

const cards = () => screen.queryAllByTestId('drops-source-card');
const cardLabels = () => cards().map(card => within(card).getByTestId('drops-source-label').textContent);
const resultRows = () => screen.queryAllByTestId('bulk-sim-result-root');
// A row reads as the current gear's by its label, and as an item's by the name its label shows.
const isCurrentRow = (row: HTMLElement) => within(row).queryByText(/^bulk_tab\.results\.current_gear/) !== null;
const rowItemId = (row: HTMLElement) => {
	const label = within(row).getByTestId('drops-item-label');
	return dropsItemsFixture().find(item => within(label).queryByText(item.name) !== null)?.id;
};
const rowIds = () => resultRows().map(row => (isCurrentRow(row) ? 'current' : rowItemId(row)));
const rowOf = (id: number) => resultRows().find(row => !isCurrentRow(row) && rowItemId(row) === id)!;
// A source card's strip item reads as the item its icon names.
const stripName = (entry: HTMLElement) => within(entry).getByTestId('drops-source-strip-icon').getAttribute('aria-label');
const view = (name: string) => screen.getByRole('button', { name: `${RESULTS}.view.${name}` });

beforeEach(() => {
	toastAdd.mockClear();
	toastClose.mockClear();
	vi.mocked(runBulkBatch).mockClear();
	localStorage.clear();
});

// Base UI's select takes a whole press, and opens a frame later.
const press = async (element: Element) => {
	fireEvent.pointerDown(element, { pointerType: 'mouse' });
	fireEvent.mouseDown(element);
	fireEvent.pointerUp(element, { pointerType: 'mouse' });
	fireEvent.mouseUp(element);
	fireEvent.click(element);
	await act(async () => {
		await new Promise(requestAnimationFrame);
	});
};
const orderField = () => within(screen.getByTestId('drops-order')).getByRole('combobox');
const orderOptions = async () => {
	await press(orderField());
	return screen.getAllByRole('option');
};
const ranks = () => cards().map(card => within(card).queryByTestId('drops-source-rank')?.textContent ?? null);
const itemOrderField = () => within(screen.getByTestId('drops-item-order')).getByRole('combobox');
// The Items view by slot: each section as its label and count, then its rows as `rowIds` names them.
const slotSections = () =>
	screen.queryAllByTestId('drops-slot-section').map(section => [
		`${within(section).getByTestId('drops-slot-section-label').textContent}: ${within(section).getByTestId('drops-slot-section-upgrades').textContent}`,
		...within(section)
			.getAllByTestId('bulk-sim-result-root')
			.map(row => (isCurrentRow(row) ? 'current' : rowItemId(row))),
	]);

describe('DropsResults', () => {
	it('opens on the stored view, Sources by default, and stores a switch to Items', () => {
		mount();
		expect(cards().length).toBeGreaterThan(0);
		expect(view('sources').getAttribute('aria-pressed')).toBe('true');

		fireEvent.click(view('items'));

		expect(loadStoredBulkDropsSettings(player)?.dropsView).toBe('items');
		expect(cards()).toHaveLength(0);
		expect(resultRows().length).toBeGreaterThan(0);
	});

	it('opens on a warning in flow that cannot be closed, naming the results next upgrades only', async () => {
		mount();
		const note = await within(screen.getByTestId('drops-next-upgrade-note')).findByTestId('sim-toast');
		expect(note.getAttribute('data-variant')).toBe('warning');
		expect(within(note).getByTestId('sim-toast-title').textContent).toBe(`${RESULTS}.next_upgrade_title`);
		expect(within(note).getByTestId('sim-toast-body').textContent).toBe(`${RESULTS}.next_upgrade_note`);
		expect(within(note).queryByTestId('sim-toast-close')).toBeNull();
		expect(screen.getByTestId('drops-next-upgrade-note').getAttribute('data-inline')).toBe('true');
	});

	it('shows the summary tiles: the current gear, the best drop and the card to farm first with its upgrades', () => {
		mount();
		expect(screen.getByTestId('drops-summary-current').textContent).toContain('750');
		expect(screen.getByTestId('drops-summary-best-drop').textContent).toContain("Warp Splinter's Thorn");
		expect(screen.getByTestId('drops-summary-best-drop').textContent).toContain('4.00%');
		const farmFirst = screen.getByTestId('drops-summary-farm-first').textContent;
		expect(farmFirst).toContain('Warp Splinter');
		expect(farmFirst).toContain(`${RESULTS}.farm_first_upgrades#1`);
		expect(farmFirst).toContain('The Botanica');
	});

	it('ranks the cards by best gain and dims the ones with no upgrade, last', () => {
		mount();
		expect(cardLabels()).toEqual(['Warp Splinter', 'Gatewatcher Iron-Hand', 'High Botanist Freywinn', 'Commander Sarannis']);
		expect(cards().map(card => card.getAttribute('data-upgrade'))).toEqual([null, null, null, 'none']);
	});

	it('counts a card’s upgrades of its items, with the worn item in the strip and each item’s level', () => {
		mount();
		const splinter = cards()[0];
		expect(within(splinter).getByTestId('drops-source-upgrades').textContent).toBe(`${RESULTS}.card_upgrades#1`);
		const strip = within(splinter).getAllByTestId('drops-source-strip-item');
		expect(strip.map(stripName)).toEqual(["Warp Splinter's Thorn", 'Greatsword of Forlorn Visions']);
		expect(strip.map(item => within(item).getByTestId('item-picker-ilvl').textContent)).toEqual(['115', '115']);
		expect(strip[0].getAttribute('data-worn')).toBeNull();
		expect(strip[1].hasAttribute('data-worn')).toBe(true);
		expect(within(cards()[3]).getByTestId('drops-source-upgrades').textContent).toBe(`${RESULTS}.card_upgrades#0`);
	});

	it('shows a card’s combined gain over the combined request’s own baseline, and marks a set that left an upgrade out', () => {
		mount();
		expect(screen.queryByTestId('drops-source-combined')).toBeNull();

		const freywinn = `drop:${BOTANICA}:${FREYWINN}`;
		act(() =>
			patchBulkState(player, {
				dropsCombined: new Map([[freywinn, { itemIds: [RING, ARMWRAPS], leftOutIds: [MAIDEN], gain: 19, margin: 1.9, baselineAvg: 760 }]]),
			}),
		);

		const [combined] = screen.getAllByTestId('drops-source-combined');
		expect(within(cards()[2]).getByTestId('drops-source-combined')).toBe(combined);
		expect(combined.textContent).toContain('+2.50%');
		expect(within(combined).getByTestId('drops-gain-margin').textContent).toBe('±0.25');
		expect(combined.textContent).toContain('769.00');
		expect(within(combined).getByTestId('drops-source-combined-partial')).toBeTruthy();
	});

	it('filters the item list to a card’s source on a click, and clears it', () => {
		mount({ itemOrder: 'gain' });
		fireEvent.click(within(cards()[0]).getByTestId('drops-source-filter-button'));

		expect(loadStoredBulkDropsSettings(player)?.dropsView).toBe('items');
		expect(rowIds()).toEqual([THORN, 'current']);
		expect(screen.getByTestId('drops-source-filter').textContent).toContain('Warp Splinter');

		fireEvent.click(screen.getByRole('button', { name: `${RESULTS}.clear_filter` }));

		expect(screen.queryByTestId('drops-source-filter')).toBeNull();
		expect(resultRows().length).toBeGreaterThan(2);
	});

	it('shows a new run’s results unfiltered', () => {
		mount({ itemOrder: 'gain' });
		fireEvent.click(within(cards()[0]).getByTestId('drops-source-filter-button'));

		act(() => patchBulkState(player, { dropsResults: dropsResultsFixture().dropsResults }));

		expect(screen.queryByTestId('drops-source-filter')).toBeNull();
		expect(rowIds()).toEqual([THORN, RING, RING, ARMWRAPS, 'current', CHAMPION, MAIDEN]);
	});

	it('lists every row of an item that upgrades in more than one slot, and one row for an item that upgrades in none', () => {
		mount({ itemOrder: 'gain' });
		fireEvent.click(view('items'));

		// Ring of a Thousand Marks upgrades in both ring slots. Lionheart Champion has one losing row. Energis Armwraps ranks
		// above the current gear by its paired gain, though its average is below it.
		expect(rowIds()).toEqual([THORN, RING, RING, ARMWRAPS, 'current', CHAMPION, MAIDEN]);
	});

	it('shows the current gear row at its rank, labelled, with no gear cells and its Equip hidden', () => {
		mount({ itemOrder: 'gain' });
		fireEvent.click(view('items'));

		const current = resultRows()[4];
		expect(within(current).getByTestId('bulk-equip-btn').hasAttribute('data-hidden')).toBe(true);
		expect(within(current).getByText('bulk_tab.results.current_gear')).toBeTruthy();
		expect(within(current).queryAllByTestId('bulk-result-item')).toHaveLength(0);
	});

	it('sizes a row’s DPS and delta from the paired difference, not from the averages', () => {
		mount();
		fireEvent.click(view('items'));

		// Energis Armwraps averages 749 against 750 but pairs +3 against the baseline.
		expect(within(rowOf(ARMWRAPS)).getByTestId('topline-result-avg').textContent).toContain('753.00');
		expect(within(rowOf(ARMWRAPS)).getByTestId('results-reference-diff').textContent).toBe('+3.00 (0.40%)');
	});

	it('shows a loss at the same percent of the baseline in its row and on its source’s card', () => {
		mount({
			patchResults: results => {
				const loss = results.chains.flat().find(row => row.gear.asArray().some(equipped => equipped?.id === MAIDEN))!;
				loss.pairedDiffToBaseline = -150;
				return {};
			},
		});
		const strip = screen.getAllByTestId('drops-source-strip-item').find(entry => within(entry).queryByText('-20.00%'));
		expect(strip && stripName(strip)).toBe('Iron Gauntlets of the Maiden');

		fireEvent.click(view('items'));

		expect(within(rowOf(MAIDEN)).getByTestId('results-reference-diff').textContent).toBe('-150.00 (20.00%)');
	});

	it('ranks a DTPS run lowest first, shows a drop as a green upgrade in DTPS, and keeps the run’s metric, outdated, when the picker changes', async () => {
		mount({ view: 'items', itemOrder: 'gain', runMetric: PrecisionMetric.PrecisionMetricDtps, threat: true, tank: true });
		act(() => setDropsMetric(player, PrecisionMetric.PrecisionMetricDtps));
		const shows = () => {
			// Iron Gauntlets of the Maiden pair 5 below the current gear, Warp Splinter's Thorn 30 above.
			const drop = within(rowOf(MAIDEN)).getByTestId('results-reference-diff');
			const rise = within(rowOf(THORN)).getByTestId('results-reference-diff');
			return {
				first: rowIds()[0],
				drop: [drop.textContent, drop.getAttribute('data-sign')],
				rise: [rise.textContent, rise.getAttribute('data-sign')],
				unit: within(rowOf(MAIDEN)).getByTestId('topline-result-avg').textContent,
			};
		};
		const dtps = {
			first: MAIDEN,
			drop: ['-5.00 (0.67%)', 'positive'],
			rise: ['+30.00 (4.00%)', 'negative'],
			unit: '745.00 sidebar.results.metrics.dtps.label',
		};
		expect(shows()).toEqual(dtps);
		expect(screen.getByTestId('drops-results').hasAttribute('data-stale')).toBe(false);

		act(() => setDropsMetric(player, PrecisionMetric.PrecisionMetricTps));
		const { first, drop, rise, unit } = shows();
		expect([first, drop[0], rise[0], unit]).toEqual([dtps.first, dtps.drop[0], dtps.rise[0], dtps.unit]);
		const note = await within(screen.getByTestId('drops-stale-note')).findByTestId('sim-toast');
		expect(within(note).getByTestId('sim-toast-body').textContent).toContain(`${RESULTS}.stale.setup`);
		expect(within(note).getByTestId('sim-toast-body').textContent).not.toContain(`${RESULTS}.stale.setup_count`);
	});

	it('says the results are outdated once the shown metric differs from the run’s, and not for a stored pick the display settings hide', async () => {
		mount({ tank: true });
		act(() => setDropsMetric(player, PrecisionMetric.PrecisionMetricTmi));
		expect(screen.getByTestId('drops-results').hasAttribute('data-stale')).toBe(false);

		act(() => patchSlice(player.sim.store, 'ui', { showThreatMetrics: true }));

		const note = await within(screen.getByTestId('drops-stale-note')).findByTestId('sim-toast');
		expect(within(note).getByTestId('sim-toast-body').textContent).toContain(`${RESULTS}.stale.setup`);
		expect(within(note).getByTestId('sim-toast-body').textContent).not.toContain(`${RESULTS}.stale.setup_count`);
	});

	it('reads a row with a paired error but no paired difference by the averages', () => {
		mount({
			view: 'items',
			chains: chains => {
				chains.flat()[0].pairedDiffToBaseline = 0;
				return chains;
			},
		});

		// Warp Splinter's Thorn's 780 against 750 at stdev 100 and 10,000 iterations each: z = 30 / sqrt(2) ≈ 21.213.
		const diff = within(rowOf(THORN)).getByTestId('results-reference-diff');
		expect(diff.textContent).toBe('+30.00 (4.00%)');
		expect(diff.getAttribute('data-tooltip-content')).toBe('Difference is significantly different (Z = 21.213).');
	});

	it('marks an item that binds on equip and shows a row’s enchant on its own line, with the CSV export beside the view switch', async () => {
		mount();
		fireEvent.click(view('items'));

		expect(within(rowOf(ARMWRAPS)).getByTestId('drops-item-boe').textContent).toBe(`${RESULTS}.boe`);
		expect(within(rowOf(THORN)).queryByTestId('drops-item-boe')).toBeNull();
		expect(await within(rowOf(MAIDEN)).findByText('Enchant Gloves - Greater Agility')).toBeTruthy();
		expect(within(rowOf(MAIDEN)).getByTestId('drops-item-label').textContent).not.toContain('(');
		expect(within(rowOf(THORN)).queryByTestId('drops-item-enchant')).toBeNull();
		act(() => patchBulkState(player, { mode: 'drops' }));
		expect(within(screen.getByTestId('drops-results')).getByTestId('bulk-results-export-csv')).toBeTruthy();
	});

	it('equips a row’s gear in place and announces it', () => {
		mount();
		fireEvent.click(view('items'));

		fireEvent.click(within(rowOf(THORN)).getByRole('button', { name: 'bulk_tab.results.equip_button' }));

		expect(player.getGear().getEquippedItem(ItemSlot.ItemSlotMainHand)?.item.id).toBe(THORN);
		expect(toastAdd).toHaveBeenCalledTimes(1);
	});

	it('equips an item’s best row from the [+] on its card icon, and leaves a worn item without one', () => {
		mount();
		const thorn = cards()
			.flatMap(card => within(card).getAllByTestId('drops-source-strip-item'))
			.find(entry => stripName(entry) === "Warp Splinter's Thorn")!;

		fireEvent.click(within(thorn).getByTestId('drops-source-equip'));

		expect(player.getGear().getEquippedItem(ItemSlot.ItemSlotMainHand)?.item.id).toBe(THORN);
		expect(toastAdd).toHaveBeenCalledTimes(1);
		for (const worn of screen.queryAllByTestId('drops-source-strip-item').filter(entry => entry.hasAttribute('data-worn'))) {
			expect(within(worn).queryByTestId('drops-source-equip')).toBeNull();
		}
	});

	it('orders the cards by the stored pick, with the rank under Recommended alone, and leaves Farm first on the Recommended first card', async () => {
		mount();
		expect(orderField().textContent).toBe(`${RESULTS}.order.recommended`);
		expect(ranks()).toEqual(['1', '2', '3', null]);

		const options = await orderOptions();
		expect(options.map(option => option.textContent)).toEqual(['recommended', 'gain', 'upgrades', 'zone'].map(order => `${RESULTS}.order.${order}`));
		await press(options[2]);

		expect([bulkState(player).dropsOrder, loadStoredBulkDropsSettings(player)?.dropsOrder]).toEqual(['upgrades', 'upgrades']);
		expect(cardLabels()).toEqual(['High Botanist Freywinn', 'Warp Splinter', 'Gatewatcher Iron-Hand', 'Commander Sarannis']);
		expect(ranks()).toEqual([null, null, null, null]);
		expect(cards().map(card => card.getAttribute('data-upgrade'))).toEqual([null, null, null, 'none']);
		expect(screen.getByTestId('drops-summary-farm-first').textContent).toContain('Warp Splinter');
	});

	it('offers Combined gain on a run with combined results, the cards with one first', async () => {
		const freywinn = `drop:${BOTANICA}:${FREYWINN}`;
		mount({ combined: new Map([[freywinn, { itemIds: [RING, ARMWRAPS], leftOutIds: [], gain: 19, margin: 1.9, baselineAvg: 760 }]]) });

		const options = await orderOptions();
		expect(options.at(-1)!.textContent).toBe(`${RESULTS}.order.combined`);
		await press(options.at(-1)!);

		expect(loadStoredBulkDropsSettings(player)?.dropsOrder).toBe('combined');
		expect(cardLabels()).toEqual(['High Botanist Freywinn', 'Warp Splinter', 'Gatewatcher Iron-Hand', 'Commander Sarannis']);
	});

	it('reads a stored Combined gain order as Recommended on a run without combined results, and keeps it stored', async () => {
		mount();
		act(() => setDropsOrder(player, 'combined'));

		expect(orderField().textContent).toBe(`${RESULTS}.order.recommended`);
		expect(ranks()).toEqual(['1', '2', '3', null]);
		expect((await orderOptions()).map(option => option.textContent)).not.toContain(`${RESULTS}.order.combined`);
		expect(loadStoredBulkDropsSettings(player)?.dropsOrder).toBe('combined');
	});

	it('orders the Items view by slot on a pick: the current gear on top, then a section per slot group with its upgrades, rows by gain within it', async () => {
		mount({ view: 'items', itemOrder: 'gain' });
		expect(itemOrderField().textContent).toBe(`${RESULTS}.item_order.gain`);
		expect(screen.queryByTestId('drops-order')).toBeNull();
		expect(slotSections()).toEqual([]);

		await press(itemOrderField());
		const options = screen.getAllByRole('option');
		expect(options.map(option => option.textContent)).toEqual([`${RESULTS}.item_order.gain`, `${RESULTS}.item_order.slot`]);
		await press(options[1]);

		// Ring of a Thousand Marks upgrades in both ring slots and counts once. Lionheart Champion loses.
		expect(rowIds()[0]).toBe('current');
		expect(slotSections()).toEqual([
			[`slots.hands: ${RESULTS}.slot_upgrades#1`, ARMWRAPS, MAIDEN],
			[`slots.rings: ${RESULTS}.slot_upgrades#1`, RING, RING],
			[`slots.weapons: ${RESULTS}.slot_upgrades#1`, THORN, CHAMPION],
		]);
		expect([bulkState(player).dropsItemOrder, loadStoredBulkDropsSettings(player)?.dropsItemOrder]).toEqual(['slot', 'slot']);
	});

	it('opens the Items view by slot when it is the stored order, and names a slot group with no upgrade', () => {
		mount({
			view: 'items',
			itemOrder: 'slot',
			chains: chains => chains.map(chain => chain.filter(row => row.dpsMetrics.avg !== 749)),
		});

		expect(itemOrderField().textContent).toBe(`${RESULTS}.item_order.slot`);
		expect(rowIds()[0]).toBe('current');
		expect(slotSections().map(([heading]) => heading)).toEqual([
			`slots.hands: ${RESULTS}.no_upgrade`,
			`slots.rings: ${RESULTS}.slot_upgrades#1`,
			`slots.weapons: ${RESULTS}.slot_upgrades#1`,
		]);
		expect(slotSections()[0]).toEqual([`slots.hands: ${RESULTS}.no_upgrade`, MAIDEN]);
	});

	it('keeps a card’s source filter in the slot order', () => {
		mount({ itemOrder: 'slot' });
		fireEvent.click(within(cards()[0]).getByTestId('drops-source-filter-button'));

		expect(rowIds()[0]).toBe('current');
		expect(slotSections()).toEqual([[`slots.weapons: ${RESULTS}.slot_upgrades#1`, THORN]]);
	});

	it('offers Run again on the equip toast once the recount is in', () => {
		mount();
		act(() => patchBulkState(player, { mode: 'drops', dropsSources: bulkState(player).dropsRunSources, combinationsPending: true, combinations: 3 }));
		fireEvent.click(view('items'));
		fireEvent.click(within(rowOf(THORN)).getByRole('button', { name: 'bulk_tab.results.equip_button' }));

		const [[toast]] = toastAdd.mock.calls as unknown as [[{ variant: string; body: ReactNode }]];
		render(<SimHostProvider host={{ player, sim: player.sim } as never}>{toast.body}</SimHostProvider>);
		const again = screen.getByTestId('drops-run-again') as HTMLButtonElement;
		expect(again.textContent).toBe(`${RESULTS}.run_again`);
		expect(again.disabled).toBe(true);

		act(() => patchBulkState(player, { combinationsPending: false }));
		expect(again.disabled).toBe(false);
		fireEvent.click(again);

		expect(toastClose).toHaveBeenCalledWith('toast-1');
		expect(runBulkBatch).toHaveBeenCalledTimes(1);
	});

	it('turns Run again on the equip toast, outside the tab, off and on as the selection changes', () => {
		mount();
		const runSources = bulkState(player).dropsRunSources;
		act(() => {
			setDropsSources(player, runSources);
			patchBulkState(player, { combinations: 3 });
		});
		fireEvent.click(view('items'));
		fireEvent.click(within(rowOf(THORN)).getByRole('button', { name: 'bulk_tab.results.equip_button' }));

		const [[toast]] = toastAdd.mock.calls as unknown as [[{ variant: string; body: ReactNode }]];
		const { container } = render(<SimHostProvider host={{ player, sim: player.sim } as never}>{toast.body}</SimHostProvider>);
		const again = () => within(container).getByTestId('drops-run-again') as HTMLButtonElement;
		expect(again().disabled).toBe(false);

		act(() => setDropsSources(player, []));
		expect(again().disabled).toBe(true);

		act(() => setDropsSources(player, runSources));
		expect(again().disabled).toBe(false);
	});

	it('says the results are outdated once an item is equipped, marks its row and offers the run again', async () => {
		mount();
		act(() => patchBulkState(player, { mode: 'drops', dropsSources: bulkState(player).dropsRunSources, combinations: 3 }, ['settings']));
		fireEvent.click(view('items'));
		fireEvent.click(within(rowOf(THORN)).getByRole('button', { name: 'bulk_tab.results.equip_button' }));
		// The stub player's `setGear` holds the gear, and the store's player slice is what the results read.
		act(() => patchKeyed(player.sim.store, 'players', 0, { gear }));

		expect(screen.queryByTestId('drops-next-upgrade-note')).toBeNull();
		const note = await within(screen.getByTestId('drops-stale-note')).findByTestId('sim-toast');
		expect(within(note).getByTestId('sim-toast-title').textContent).toBe(`${RESULTS}.stale.title`);
		expect(within(note).getByTestId('sim-toast-body').textContent).toContain(`${RESULTS}.stale.gear`);
		expect(screen.getByTestId('drops-results').hasAttribute('data-stale')).toBe(true);
		expect(within(rowOf(THORN)).getByTestId('bulk-result-equipped').textContent).toBe('bulk_tab.results.equipped');
		expect(within(rowOf(THORN)).queryByRole('button', { name: 'bulk_tab.results.equip_button' })).toBeNull();

		fireEvent.click(within(note).getByTestId('drops-run-again'));
		expect(runBulkBatch).toHaveBeenCalledTimes(1);
	});

	it('says the results are outdated once the selection differs from the run’s, and goes back when they match', async () => {
		mount();
		expect(screen.getByTestId('drops-results').hasAttribute('data-stale')).toBe(false);

		act(() => patchBulkState(player, { dropsSources: bulkState(player).dropsRunSources }, ['settings']));

		const note = await within(screen.getByTestId('drops-stale-note')).findByTestId('sim-toast');
		expect(within(note).getByTestId('sim-toast-title').textContent).toBe(`${RESULTS}.stale.title`);
		expect(within(note).getByTestId('sim-toast-body').textContent).toContain(`${RESULTS}.stale.setup_count`);

		act(() => patchBulkState(player, { dropsSources: [] }, ['settings']));

		expect(screen.queryByTestId('drops-stale-note')).toBeNull();
		expect(screen.getByTestId('drops-next-upgrade-note')).toBeTruthy();
	});

	// The run and the Drops count each leave a `dropsRequestKey` on the slice; request.test.ts moves the count's key.
	it('says the results are outdated once the request’s key differs from the run’s, and goes back when the keys match again', async () => {
		mount();
		act(() => patchBulkState(player, { dropsRunKey: 'run', dropsCurrentKey: 'run' }));
		expect(screen.getByTestId('drops-results').hasAttribute('data-stale')).toBe(false);
		expect(screen.getByTestId('drops-next-upgrade-note')).toBeTruthy();

		act(() => patchBulkState(player, { dropsCurrentKey: 'edited' }));

		const note = await within(screen.getByTestId('drops-stale-note')).findByTestId('sim-toast');
		expect(within(note).getByTestId('sim-toast-title').textContent).toBe(`${RESULTS}.stale.title`);
		expect(within(note).getByTestId('sim-toast-body').textContent).toContain(`${RESULTS}.stale.setup`);
		expect(within(note).getByTestId('sim-toast-body').textContent).not.toContain(`${RESULTS}.stale.setup_count`);
		expect(within(note).getByTestId('drops-run-again')).toBeTruthy();

		act(() => patchBulkState(player, { dropsCurrentKey: 'run' }));

		expect(screen.queryByTestId('drops-stale-note')).toBeNull();
		expect(screen.getByTestId('drops-next-upgrade-note')).toBeTruthy();
	});

	it('keeps the run’s cards under a phase that lists none of its items', () => {
		mount({ phase: 0 });

		expect(cardLabels()).toEqual(['Warp Splinter', 'Gatewatcher Iron-Hand', 'High Botanist Freywinn', 'Commander Sarannis']);
	});

	it('opens on the Items view when it is the stored one', () => {
		mount({ view: 'items' });

		expect(cards()).toHaveLength(0);
		expect(view('items').getAttribute('aria-pressed')).toBe('true');
		expect(resultRows().length).toBeGreaterThan(0);
	});

	it('names no card to farm first when no selected source of the run holds an upgrade', () => {
		mount({ runSources: all => all.filter(key => ![WARP_SPLINTER, IRON_HAND, FREYWINN].some(npc => key.endsWith(`:${npc}`))) });

		expect(screen.getByTestId('drops-summary-best-drop').textContent).toContain("Warp Splinter's Thorn");
		expect(screen.getByTestId('drops-summary-farm-first').textContent).toBe(`${RESULTS}.farm_first—`);
	});

	it('draws a bracket around tied rows and keeps every row keyed once', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		// Ring of a Thousand Marks's two ring rows share a tie group. Energis Armwraps ties with the current gear by its paired error.
		mount({
			view: 'items',
			itemOrder: 'gain',
			chains: chains => {
				const rowAt = (avg: number) => chains.flat().find(row => row.dpsMetrics.avg === avg)!;
				rowAt(762.1).tieGroup = rowAt(765).tieGroup;
				rowAt(749).pairedErrorToBaseline = 10;
				return chains;
			},
		});

		expect(screen.getAllByTestId('bulk-results-tie-group')).toHaveLength(2);
		expect(resultRows()).toHaveLength(7);
		expect(error).not.toHaveBeenCalled();
		error.mockRestore();
	});

	it('groups by the sources the run started with, not the sources selected now', () => {
		mount();
		act(() => patchBulkState(player, { dropsSources: [`drop:${BOTANICA}:${SARANNIS}`] }));

		expect(cardLabels()).toEqual(['Warp Splinter', 'Gatewatcher Iron-Hand', 'High Botanist Freywinn', 'Commander Sarannis']);
	});

	it('shows nothing with no Drops results', () => {
		mount({ empty: true });

		expect(screen.queryByText(`${RESULTS}.run_simulation`)).toBeNull();
		expect(screen.queryByTestId('drops-results')).toBeNull();
	});

	it('reads a row’s margin from its paired error, and a row at fewer iterations with no paired difference at its own count', () => {
		mount({
			view: 'items',
			chains: chains => {
				const thorn = chains.flat()[0];
				thorn.dpsMetrics = { ...thorn.dpsMetrics, aggregatorData: { n: 2500, sumSq: 0 } };
				thorn.pairedDiffToBaseline = 0;
				return chains;
			},
		});

		// 1.96 * 100 / sqrt(2500) = 3.92 against 1.96 at the 10,000 iterations of the other rows.
		expect(within(rowOf(THORN)).getByTestId('topline-result-stdev').textContent).toBe('(4)');
		expect(within(rowOf(RING)).getByTestId('topline-result-stdev').textContent).toBe('(2)');
		// 1.96 * the paired error of 2, where the row's own ± is 1.96.
		expect(within(rowOf(MAIDEN)).getByTestId('topline-result-stdev').textContent).toBe('(4)');
	});

	it('lists the metrics the run did not rank on under each row’s value, coloured by what is better in each', () => {
		const { PrecisionMetricTps: TPS, PrecisionMetricDtps: DTPS } = PrecisionMetric;
		mount({
			view: 'items',
			threat: true,
			tank: true,
			chains: chains => {
				for (const row of chains.flat()) {
					const current = !row.pairedErrorToBaseline;
					const other = (metric: PrecisionMetric, avg: number, diff: number) =>
						current ? dropsOtherMetric(metric, avg) : dropsOtherMetric(metric, avg, diff, 1);
					row.otherMetrics = [other(TPS, 1000, -20), other(DTPS, 400, -8)];
				}
				return chains;
			},
		});

		const diffs = (row: HTMLElement) =>
			within(row)
				.getAllByTestId('bulk-other-metric-diff')
				.map(diff => [diff.textContent, diff.getAttribute('data-tone')]);
		expect(within(rowOf(THORN)).getByTestId('bulk-other-metrics').textContent).toMatch(/980\.0 ±2-2\.00%.*392\.0 ±2-2\.00%/);
		expect(diffs(rowOf(THORN))).toEqual([
			['-2.00%', 'negative'],
			['-2.00%', 'positive'],
		]);
		expect(diffs(resultRows().find(isCurrentRow)!)).toEqual([
			['', null],
			['', null],
		]);

		// Damage alone shows no other metric.
		act(() => patchSlice(player.sim.store, 'ui', { showThreatMetrics: false }));
		expect(screen.queryByTestId('bulk-other-metrics')).toBeNull();
	});

	it('hides the clear downgrades while the box is ticked, and stores the tick', async () => {
		mount({ view: 'items', itemOrder: 'slot' });
		const before = slotSections().flat();

		await userEvent.click(screen.getByRole('checkbox', { name: `${RESULTS}.hide_downgrades#2` }));

		// Champion and Maiden prove a loss.
		const downgrades = [CHAMPION, MAIDEN];
		expect(before).toEqual(expect.arrayContaining(downgrades));
		expect(slotSections().flat()).toEqual(before.filter(entry => !downgrades.includes(entry as number)));
		expect(loadStoredBulkDropsSettings(player)?.dropsHideDowngrades).toBe(true);
	});

	it('counts the filtered card’s downgrades alone, and keeps a loss that gains in another listed metric', () => {
		mount({
			itemOrder: 'gain',
			threat: true,
			tank: true,
			chains: chains => {
				for (const row of chains.flat()) {
					const gains = row.gear.getEquippedItem(ItemSlot.ItemSlotHands)?.id === MAIDEN;
					row.otherMetrics = [
						gains ? dropsOtherMetric(PrecisionMetric.PrecisionMetricDtps, 392, -8, 1) : dropsOtherMetric(PrecisionMetric.PrecisionMetricDtps, 400),
					];
				}
				return chains;
			},
		});
		fireEvent.click(view('items'));
		expect(screen.getByRole('checkbox', { name: `${RESULTS}.hide_downgrades#1` })).toBeTruthy();

		fireEvent.click(view('sources'));
		fireEvent.click(within(cards()[0]).getByTestId('drops-source-filter-button'));

		expect(screen.getByRole('checkbox', { name: `${RESULTS}.hide_downgrades#0` })).toBeTruthy();
	});

	it('keeps the run’s cards when the race changes after the run', () => {
		mount({
			runFaction: Faction.Alliance,
			liveFaction: Faction.Horde,
			itemsOf: items => items.map(item => (item.id === THORN ? { ...item, factionRestriction: UIItem_FactionRestriction.ALLIANCE_ONLY } : item)),
		});

		expect(stripName(within(cards()[0]).getAllByTestId('drops-source-strip-item')[0])).toBe("Warp Splinter's Thorn");
		expect(cardLabels()).toEqual(['Warp Splinter', 'Gatewatcher Iron-Hand', 'High Botanist Freywinn', 'Commander Sarannis']);
	});

	it('links each card’s item icons to the item’s wowhead page, whose tooltip they show', () => {
		mount();

		const icon = within(cards()[0]).getAllByTestId('drops-source-strip-icon')[0];
		expect(icon.getAttribute('href')).toBe(ActionId.makeItemUrl(THORN));
		expect(icon.getAttribute('aria-label')).toBe("Warp Splinter's Thorn");
		expect(icon.hasAttribute('data-tooltip-content')).toBe(false);
	});

	it('names a row’s new item beside its slot, with its slot and first source under it and every source behind its +N', async () => {
		mount({ view: 'items' });

		const label = within(rowOf(THORN)).getByTestId('drops-item-label');
		expect(label.firstElementChild!.textContent).toBe("Warp Splinter's Thorn");
		expect(label.lastElementChild!.textContent).toBe(`${translateSlotName(ItemSlot.ItemSlotMainHand)} · ${names.npc(WARP_SPLINTER)}+1`);
		// The label names the slot, so the cell carries no slot name under it.
		expect(within(rowOf(THORN)).getAllByText(translateSlotName(ItemSlot.ItemSlotMainHand), { exact: false })).toEqual([
			label.lastElementChild!.firstElementChild,
		]);

		fireEvent.click(within(label).getByRole('button', { name: 'gear_tab.gear_picker.more_sources#1' }));

		const list = await screen.findByTestId('drops-source-list');
		expect(
			within(list)
				.getAllByRole('listitem')
				.map(item => item.textContent),
		).toEqual([names.npc(WARP_SPLINTER), names.npc(IRON_HAND)]);
	});

	it('draws only the slots a row changes', () => {
		mount({ view: 'items' });

		expect(within(rowOf(THORN)).getAllByTestId('bulk-result-item')).toHaveLength(1);
	});

	it('shows the best DPS as the current gear plus the gain, not the raw mean', () => {
		mount({
			chains: chains => {
				const thorn = chains.flat()[0];
				thorn.pairedDiffToBaseline = 20;
				return chains;
			},
		});

		expect(within(cards()[0]).getByText('770.00')).toBeTruthy();
		expect(screen.getByTestId('drops-summary-best-drop').textContent).toContain('770.00');
	});

	describe('on a run that gemmed its baseline', () => {
		// The worn weapon with a gem in it, as the reforger's answer for the current gear.
		const regem = (worn: Gear, gem: UIGem): Gear => {
			const weapon = worn.getEquippedItem(ItemSlot.ItemSlotMainHand)!;
			return worn.withEquippedItem(ItemSlot.ItemSlotMainHand, new EquippedItem({ item: weapon.item, gems: [gem] }));
		};
		const RED = UIGem.create({ id: 24027, name: 'Bold Living Ruby', color: GemColor.GemColorRed });
		const META = UIGem.create({ id: 32409, name: 'Relentless Earthstorm Diamond', color: GemColor.GemColorMeta });
		// Every row wears `gem` beside its new item, as the baseline does.
		const gemmed =
			(baselineGems: BulkResults['baselineGems'], gem = RED) =>
			(results: BulkResults): Partial<BulkResults> => {
				const baseline = results.originalGearResults;
				for (const row of results.chains.flat()) {
					if (
						row === baseline ||
						row.gear.getEquippedItem(ItemSlot.ItemSlotMainHand)?.item.id === results.currentGear.getEquippedItem(ItemSlot.ItemSlotMainHand)?.item.id
					)
						row.gear = regem(row.gear, gem);
				}
				return { baselineGems };
			};
		const note = () => screen.queryByTestId('drops-baseline-note');
		const REGEMMED = 'bulk_tab.results.current_gear_regemmed';

		it('names the baseline as regemmed in the summary and in its row, with the slots its gems change', () => {
			mount({ view: 'items', itemOrder: 'slot', patchResults: gemmed('regemmed') });

			expect(screen.getByTestId('drops-summary-current').textContent).toContain(REGEMMED);
			const base = resultRows()[0];
			expect(within(base).getByText(REGEMMED)).toBeTruthy();
			expect(within(base).getAllByTestId('bulk-result-item')).toHaveLength(1);
			// Against the regemmed baseline, a drop changes its own slot alone.
			expect(within(rowOf(RING)).getAllByTestId('bulk-result-item')).toHaveLength(1);
		});

		it('equips the baseline’s gems from the note, whose button then goes, with no Run again on the toast, and leaves the results as they are', () => {
			mount({ patchResults: gemmed('regemmed') });
			expect(note()!.textContent).toContain(`${RESULTS}.baseline_gems.regemmed`);

			fireEvent.click(screen.getByTestId('drops-baseline-equip'));

			expect(player.getGear().getEquippedItem(ItemSlot.ItemSlotMainHand)?.gems[0]?.id).toBe(RED.id);
			const [[toast]] = toastAdd.mock.calls as unknown as [[{ body: ReactNode }]];
			expect(typeof toast.body).toBe('string');
			act(() => patchKeyed(player.sim.store, 'players', 0, { gear }));
			expect(screen.queryByTestId('drops-baseline-equip')).toBeNull();
			expect(screen.getByTestId('drops-results').hasAttribute('data-stale')).toBe(false);
		});

		it('says so when the baseline’s gems leave the stat constraints out, and when no gems were found', () => {
			mount({ patchResults: gemmed('regemmed_unconstrained') });
			expect(note()!.textContent).toContain(`${RESULTS}.baseline_gems.regemmed_unconstrained`);
			cleanup();

			mount({ patchResults: () => ({ baselineGems: 'failed' }) });
			expect(note()!.textContent).toContain(`${RESULTS}.baseline_gems.failed`);
			expect(screen.queryByTestId('drops-baseline-equip')).toBeNull();
			expect(screen.getByTestId('drops-summary-current').textContent).toContain('bulk_tab.results.current_gear');
			cleanup();

			mount({ patchResults: () => ({ baselineGems: 'worn' }) });
			expect(note()).toBeNull();
		});

		it('marks the rows whose gems leave the meta gem off, the baseline’s included', () => {
			mount({ view: 'items', itemOrder: 'gain', patchResults: gemmed('regemmed', META) });

			expect(within(rowOf(RING)).getByTestId('bulk-result-meta-inactive')).toBeTruthy();
			expect(within(rowOf(THORN)).queryByTestId('bulk-result-meta-inactive')).toBeNull();
			expect(within(resultRows().find(row => within(row).queryByText(REGEMMED))!).getByTestId('bulk-result-meta-inactive')).toBeTruthy();
		});
	});

	it('says how many items the stat constraints left out', () => {
		mount();
		expect(screen.queryByTestId('drops-skipped-note')).toBeNull();
		cleanup();

		mount({ patchResults: () => ({ skippedByConstraints: 2, checkedByConstraints: 9 }) });
		expect(screen.getByTestId('drops-skipped-note').textContent).toBe(`${RESULTS}.skipped_items 2/9`);
	});

	it('shows a dash for a card’s combined gain when the items together fail the stat constraints', () => {
		mount({
			combined: new Map([
				[`drop:${BOTANICA}:${FREYWINN}`, { itemIds: [RING, ARMWRAPS], leftOutIds: [], gain: 0, margin: 0, baselineAvg: 0, failsConstraints: true }],
			]),
		});

		const combined = screen.getByTestId('drops-source-combined');
		expect(within(combined).getByTestId('drops-source-combined-constraints').textContent).toBe(`${RESULTS}.combined_constraints`);
		expect(combined.textContent).toContain('—');
		expect(within(combined).queryByTestId('drops-gain-margin')).toBeNull();
	});
});
