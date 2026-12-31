// The Results pane over a real Sim and Player, with the real rows, for one finished Builds encounter. No i18n mock: with
// no locale loaded every string is its key.
import { BulkMetricResult, DistributionMetrics, PrecisionMetric } from '@generated/proto/api';
import { APLRotation, APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import { HandType, ItemSlot, ItemType, Race, Stat, WeaponType } from '@generated/proto/common';
import { SavedSettings, UIEnchant, UIItem } from '@generated/proto/ui';
import i18n from '@i18n/config';
import type { BulkEncounterResults, BulkGearSetup, BulkPlayerSettingsSetup, BulkRankedResult } from '@sim/bulk/types';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { patchBulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { subscribeGated } from '@sim/state/batch';
import { patchSlice } from '@sim/state/sim_store';
import { classTalentsConfig } from '@sim/talents/factory';
import { parseTalentsString, treePointTotal } from '@sim/talents/talents_string';
import { renderWithHost } from '@testing/react';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { compareGearSet, CURRENT_ROTATION_SETUP, CURRENT_SETTINGS_SETUP, CURRENT_TALENT_SETUP } from '@testing/storybook/fixtures/bulk-compare';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { toastManager } from '@ui-kit/Toast';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { BulkEncounterResults as BulkEncounterList } from '../BulkEncounterResults';
import { BulkResults } from './BulkResults';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
vi.mock('@sim/hooks/useActionId', () => ({
	useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }),
}));

beforeAll(() => serveDatabase());

const STRENGTH = new Stats().withStat(Stat.StatStrength, 20);
const RAID: BulkGearSetup = { gearSet: 'Raid', gear: compareGearSet(2), gearSetGear: compareGearSet(2), bonusStats: STRENGTH };
const HELM_ENCHANT = UIEnchant.create({ effectId: 2545, name: 'Fixture Helm Enchant' });
const CURRENT_ENCHANTED: BulkGearSetup = {
	gearSet: '',
	gear: new Gear({ [ItemSlot.ItemSlotHead]: compareGearSet(1).getEquippedItem(ItemSlot.ItemSlotHead)!.withEnchant(HELM_ENCHANT) }),
	gearSetGear: compareGearSet(1),
	bonusStats: new Stats(),
};
// Within the warrior's Arms tree: the player keeps a string its trees accept as it is (ui/sim/talents/factory.ts).
const ARMS = { name: 'Arms', talentsString: '303231111', isCurrent: false };
const OPENER = {
	name: 'Opener',
	isCurrent: false,
	rotation: APLRotation.create({ type: APLRotationType.TypeSimple, simple: { specRotationJson: '{"useOpener":true}' } }),
};

const HEALER: BulkPlayerSettingsSetup = { name: 'Healer', isCurrent: false, settings: SavedSettings.create({ race: Race.RaceDwarf }) };

type Build = Pick<BulkRankedResult, 'talents' | 'rotation' | 'settings'>;

const ARMS_BUILD: Build = { talents: ARMS, rotation: OPENER, settings: HEALER };

const ranked = (avg: number, fields: Omit<BulkRankedResult, 'dpsMetrics'>): BulkRankedResult => ({
	...fields,
	dpsMetrics: DistributionMetrics.create({ avg, stdev: 10 }),
});

const entry = (settings: BulkPlayerSettingsSetup, build: Partial<Build> = {}): BulkEncounterResults => {
	const current = { talents: CURRENT_TALENT_SETUP, rotation: CURRENT_ROTATION_SETUP, settings };
	const base = ranked(1000, { gear: compareGearSet(1), ...current, gearSetup: null });
	const raid = ranked(1100, { gear: RAID.gear, ...current, ...build, gearSetup: RAID });
	const currentGear = ranked(1050, { gear: CURRENT_ENCHANTED.gear, ...current, gearSetup: CURRENT_ENCHANTED });
	return {
		name: '',
		isCurrent: true,
		duration: 180,
		durationVariation: 5,
		results: {
			chains: [[raid], [currentGear], [base]],
			originalGearResults: base,
			metric: PrecisionMetric.PrecisionMetricDps,
			referenceIsCurrent: true,
			currentGear: compareGearSet(1),
			iterations: 100,
			skippedByConstraints: 0,
			checkedByConstraints: 0,
		},
	};
};

const mount = async (shown: BulkEncounterResults) => {
	const { sim, player } = await makeIndividualSim();
	seedBulkSettings(player);
	patchBulkState(player, { mode: 'gear', gearResults: [shown] });
	const onActivateTab = vi.fn();
	renderWithHost(<BulkResults onActivateTab={onActivateTab} selected={0} />, { sim, player });
	return { sim, player, onActivateTab };
};

const rows = () => screen.getAllByTestId('bulk-sim-result-root');
const buildLine = (row: HTMLElement) => within(row).queryByTestId('bulk-result-talents');
// The build line in order: the gear pill, then its enchant count and each pill by their test ids.
const lineParts = (row: HTMLElement) =>
	Array.from(buildLine(row)?.childNodes ?? []).flatMap(part => {
		if (part.nodeType === Node.TEXT_NODE) return [['text', part.textContent]];
		const tagged = part instanceof Element ? (part.matches('[data-testid]') ? part : part.querySelector('[data-testid]')) : null;
		return tagged ? [[tagged.getAttribute('data-testid'), tagged.textContent]] : [];
	});

const CURRENT_PILLS = [
	['bulk-result-talents-anchor', 'bulk_tab.results.talentsbulk_tab.results.current_talents'],
	['bulk-result-rotation', 'bulk_tab.results.rotationbulk_tab.results.current_rotation'],
	['bulk-result-settings', 'bulk_tab.results.settingsbulk_tab.results.current_settings'],
];

it('lists a Combinations row’s other metrics, and none in Builds', async () => {
	const shown = entry(CURRENT_SETTINGS_SETUP);
	for (const row of shown.results.chains.flat())
		row.otherMetrics = [BulkMetricResult.create({ metric: PrecisionMetric.PrecisionMetricTps, distribution: { avg: 2000, stdev: 10 } })];
	const { sim, player } = await mount(shown);
	act(() => patchSlice(sim.store, 'ui', { showThreatMetrics: true, showPowerTools: true }));
	expect(screen.getAllByTestId('bulk-other-metrics')).toHaveLength(rows().length);

	act(() => patchBulkState(player, { mode: 'builds', buildsResults: [shown] }));

	expect(rows().length).toBeGreaterThan(0);
	expect(screen.queryByTestId('bulk-other-metrics')).toBeNull();
});

describe('BulkResults in Builds', () => {
	it('names each row’s gear setup pill by its gear set, the current gear set’s and the reference row’s reading "Current gear"', async () => {
		await mount(entry(CURRENT_SETTINGS_SETUP));

		const [build, currentGear, reference] = rows();
		const gearPill = (row: HTMLElement) => within(row).getByTestId('bulk-result-gear-set').textContent;
		expect([build, currentGear, reference].map(gearPill)).toEqual([
			'bulk_tab.results.gearRaid',
			'bulk_tab.results.gearbulk_tab.results.current_gear',
			'bulk_tab.results.gearbulk_tab.results.current_gear',
		]);
		expect(within(reference).getByTestId('results-sim-dps').firstElementChild!.textContent).toBe('bulk_tab.results.current_gear');
	});

	it('counts the enchants a setup changes on its gear set after its label and lists them by slot on hover', async () => {
		await mount(entry(CURRENT_SETTINGS_SETUP));

		const [build, currentGear] = rows();
		expect(within(build).queryByTestId('bulk-enchants-differ')).toBeNull();
		const count = within(currentGear).getByTestId('bulk-enchants-differ');
		expect(count.tabIndex).toBe(0);

		fireEvent.mouseEnter(count);

		const tooltip = await screen.findByRole('tooltip');
		expect(
			within(tooltip)
				.getAllByRole('listitem')
				.map(item => item.textContent),
		).toEqual(['slots.head: Fixture Helm Enchant']);
	});

	it('shows the gear, talents, rotation and settings pills on every Builds row, in that order, even when every row shares them', async () => {
		await mount(entry(CURRENT_SETTINGS_SETUP));

		const [build, currentGear, reference] = rows();
		expect(lineParts(build)).toEqual([['bulk-result-gear-set', 'bulk_tab.results.gearRaid'], ...CURRENT_PILLS]);
		expect(lineParts(currentGear)).toEqual([
			['bulk-result-gear-set', 'bulk_tab.results.gearbulk_tab.results.current_gear'],
			['bulk-enchants-differ', 'bulk_tab.compare.enchants_differ'],
			...CURRENT_PILLS,
		]);
		expect(lineParts(reference)).toEqual([['bulk-result-gear-set', 'bulk_tab.results.gearbulk_tab.results.current_gear'], ...CURRENT_PILLS]);

		cleanup();
		await mount(entry(CURRENT_SETTINGS_SETUP, ARMS_BUILD));

		const [arms] = rows();
		expect(lineParts(arms)).toEqual([
			['bulk-result-gear-set', 'bulk_tab.results.gearRaid'],
			['bulk-result-talents-anchor', 'bulk_tab.results.talentsArms'],
			['bulk-result-rotation', 'bulk_tab.results.rotationOpener'],
			['bulk-result-settings', 'bulk_tab.results.settingsHealer'],
		]);
		for (const testId of ['bulk-result-rotation', 'bulk-result-settings']) {
			const pill = within(arms).getByTestId(testId);
			expect(pill.hasAttribute('tabindex')).toBe(false);
			expect(pill.hasAttribute('data-tooltip-id')).toBe(false);
		}
	});

	it('shows a named bundle’s name in place of its four pills, its parts in the name’s tooltip, and leaves an unnamed bundle’s row as it is', async () => {
		const shown = entry(CURRENT_SETTINGS_SETUP, ARMS_BUILD);
		const [[raid], ...rest] = shown.results.chains;
		await mount({ ...shown, results: { ...shown.results, chains: [[{ ...raid, gearSetup: { ...RAID, bundle: 'Arms raid' } }], ...rest] } });

		const [arms, currentGear] = rows();
		expect(lineParts(arms)).toEqual([['bulk-result-bundle', 'Arms raid']]);
		expect(lineParts(currentGear)[0]).toEqual(['bulk-result-gear-set', 'bulk_tab.results.gearbulk_tab.results.current_gear']);

		const name = within(arms).getByTestId('bulk-result-bundle');
		expect(document.getElementById(name.getAttribute('aria-describedby')!)!.textContent).toBe(
			'bulk_tab.results.gear Raid, bulk_tab.results.talents Arms, bulk_tab.results.rotation Opener, bulk_tab.results.settings Healer',
		);
		fireEvent.mouseEnter(name);

		const tooltip = await screen.findByRole('tooltip');
		expect(tooltip.textContent).toBe('bulk_tab.results.gearRaidbulk_tab.results.talentsArmsbulk_tab.results.rotationOpenerbulk_tab.results.settingsHealer');
	});

	it('names the metric the batch ranked by on every row and counts a fall as the gain for one that ranks lower values first', async () => {
		const shown = entry(CURRENT_SETTINGS_SETUP);
		const [[raid], [currentGear], [base]] = shown.results.chains;
		raid.dpsMetrics = DistributionMetrics.create({ avg: 700, stdev: 10 });
		currentGear.dpsMetrics = DistributionMetrics.create({ avg: 1300, stdev: 10 });
		const { sim } = await mount({
			...shown,
			results: { ...shown.results, metric: PrecisionMetric.PrecisionMetricDtps, chains: [[raid], [base], [currentGear]] },
		});

		const [lower, , higher] = rows();
		const delta = (row: HTMLElement) => within(row).getByTestId('results-reference-diff');
		expect(rows().map(row => within(row).getByTestId('results-sim-dps').textContent)).toEqual(
			rows().map(() => expect.stringContaining('sidebar.results.metrics.dtps.label')),
		);
		expect([delta(lower).textContent, delta(lower).getAttribute('data-sign')]).toEqual(['-300.00 (30.00%)', 'positive']);
		expect([delta(higher).textContent, delta(higher).getAttribute('data-sign')]).toEqual(['+300.00 (30.00%)', 'negative']);

		act(() => patchSlice(sim.store, 'ui', { showDamageMetrics: false }));
		expect(rows().map(row => within(row).queryByTestId('results-sim-dps') !== null)).toEqual([true, true, true]);
	});

	it('names the metric the batch ranked by in the encounter list caption, not DPS', async () => {
		const shown = entry(CURRENT_SETTINGS_SETUP);
		const { sim, player } = await makeIndividualSim();
		seedBulkSettings(player);
		patchBulkState(player, {
			mode: 'gear',
			gearResults: [{ ...shown, results: { ...shown.results, metric: PrecisionMetric.PrecisionMetricDtps } }],
		});
		const translate = vi.spyOn(i18n, 't');

		renderWithHost(<BulkEncounterList selected={0} onSelect={vi.fn()} />, { sim, player });

		const captions = (translate.mock.calls as unknown[][]).filter(([key]) => key === 'bulk_tab.results.encounters_caption');
		translate.mockRestore();
		expect(captions.length).toBeGreaterThan(0);
		expect(captions.map(([, options]) => options)).toEqual(captions.map(() => ({ metric: 'sidebar.results.metrics.dtps.label' })));
	});

	it('shows no talents, rotation or settings pill on a Gear-mode row', async () => {
		const gearMode = { talents: CURRENT_TALENT_SETUP, rotation: CURRENT_ROTATION_SETUP, gearSetup: null, settings: null };
		const base = ranked(1000, { gear: compareGearSet(1), ...gearMode });
		await mount({
			name: '',
			isCurrent: true,
			duration: 180,
			durationVariation: 5,
			results: {
				chains: [[ranked(1100, { gear: RAID.gear, ...gearMode })], [base]],
				originalGearResults: base,
				metric: PrecisionMetric.PrecisionMetricDps,
				referenceIsCurrent: true,
				currentGear: compareGearSet(1),
				iterations: 100,
				skippedByConstraints: 0,
				checkedByConstraints: 0,
			},
		});

		expect(rows().map(buildLine)).toEqual([null, null]);
	});

	it('colours a Gear-mode delta by the paired test: a gap inside the means’ error reads as a gain when its paired error is small', async () => {
		const gearMode = { talents: CURRENT_TALENT_SETUP, rotation: CURRENT_ROTATION_SETUP, gearSetup: null, settings: null };
		const base = ranked(1000, { gear: compareGearSet(1), ...gearMode });
		// Unpaired z = 2 / √(10²/100 · 2) ≈ 1.41, paired z = 2 / 0.5 = 4.
		const upgrade = { ...ranked(1002, { gear: RAID.gear, ...gearMode }), pairedDiffToBaseline: 2, pairedErrorToBaseline: 0.5 };
		await mount({
			name: '',
			isCurrent: true,
			duration: 180,
			durationVariation: 5,
			results: {
				chains: [[upgrade], [base]],
				originalGearResults: base,
				metric: PrecisionMetric.PrecisionMetricDps,
				referenceIsCurrent: true,
				currentGear: compareGearSet(1),
				iterations: 100,
				skippedByConstraints: 0,
				checkedByConstraints: 0,
			},
		});

		const diff = within(rows()[0]).getByTestId('results-reference-diff');
		expect(diff.getAttribute('data-sign')).toBe('positive');
		expect(diff.textContent).toBe('+2.00 (0.20%)');
	});

	it('lists the talents that hold points under their trees in the talent pill’s tooltip, each with its rank', async () => {
		const { player } = await mount(entry(CURRENT_SETTINGS_SETUP, ARMS_BUILD));
		const config = classTalentsConfig[player.getClass()];
		const points = parseTalentsString(config, ARMS.talentsString);
		const spent = points.flatMap((tree, treeIdx) =>
			tree.flatMap((value, talentIdx) => (value > 0 ? [`${value}/${config[treeIdx].talents[talentIdx].maxPoints}`] : [])),
		);
		const treesWithPoints = config.filter((_, treeIdx) => treePointTotal(points, treeIdx) > 0);

		fireEvent.mouseEnter(within(rows()[0]).getByTestId('bulk-result-talents-anchor'));

		const grid = await screen.findByTestId('bulk-talents-grid');
		const trees = within(grid).getAllByTestId('bulk-talents-grid-tree');
		expect(trees.map(tree => tree.firstElementChild!.textContent)).toEqual(
			treesWithPoints.map(tree => `${tree.name}${treePointTotal(points, config.indexOf(tree))}`),
		);
		const talents = within(grid).getAllByTestId('bulk-talents-grid-talent');
		expect(talents.map(talent => talent.querySelector('.ui-talent-picker-points')!.textContent)).toEqual(spent);
	});

	it('says the gear is unchanged on a row that wears the current gear with another bundle’s talents, and offers Equip', async () => {
		const base = ranked(1000, {
			gear: compareGearSet(1),
			talents: CURRENT_TALENT_SETUP,
			rotation: CURRENT_ROTATION_SETUP,
			gearSetup: null,
			settings: CURRENT_SETTINGS_SETUP,
		});
		const wearsCurrentGear: BulkGearSetup = { gearSet: '', gear: compareGearSet(1), gearSetGear: compareGearSet(1), bonusStats: new Stats() };
		const arms = ranked(1100, {
			gear: compareGearSet(1),
			talents: ARMS,
			rotation: CURRENT_ROTATION_SETUP,
			gearSetup: wearsCurrentGear,
			settings: CURRENT_SETTINGS_SETUP,
		});
		await mount({
			...entry(CURRENT_SETTINGS_SETUP),
			results: {
				chains: [[arms], [base]],
				originalGearResults: base,
				metric: PrecisionMetric.PrecisionMetricDps,
				referenceIsCurrent: true,
				currentGear: compareGearSet(1),
				iterations: 100,
				skippedByConstraints: 0,
				checkedByConstraints: 0,
			},
		});

		const [armsRow, reference] = rows();
		expect(within(armsRow).getByTestId('bulk-result-gear-unchanged').textContent).toBe('bulk_tab.results.gear_unchanged');
		expect(within(armsRow).getByTestId('bulk-equip-btn').hasAttribute('data-hidden')).toBe(false);
		expect(within(reference).queryByTestId('bulk-result-gear-unchanged')).toBeNull();
	});

	it('stands the best row as the reference when the current setup did not run: no delta, with its items and Equip, the others a loss', async () => {
		const current = { talents: CURRENT_TALENT_SETUP, rotation: CURRENT_ROTATION_SETUP, settings: CURRENT_SETTINGS_SETUP };
		const raid = ranked(156.45, { gear: RAID.gear, ...current, gearSetup: RAID });
		const enchanted = ranked(71.17, { gear: CURRENT_ENCHANTED.gear, ...current, gearSetup: CURRENT_ENCHANTED });
		await mount({
			...entry(CURRENT_SETTINGS_SETUP),
			results: {
				chains: [[raid], [enchanted]],
				originalGearResults: raid,
				metric: PrecisionMetric.PrecisionMetricDps,
				referenceIsCurrent: false,
				currentGear: compareGearSet(1),
				iterations: 100,
				skippedByConstraints: 0,
				checkedByConstraints: 0,
			},
		});

		const [best, other] = rows();
		expect(within(best).queryByTestId('results-reference-diff')).toBeNull();
		expect(within(best).getByTestId('results-sim-dps').textContent).not.toContain('bulk_tab.results.current_gear');
		expect(within(best).getByTestId('bulk-equip-btn').hasAttribute('data-hidden')).toBe(false);
		expect(within(best).getAllByTestId('bulk-result-item').length).toBeGreaterThan(0);
		expect(within(other).getByTestId('results-reference-diff').getAttribute('data-sign')).toBe('negative');
		expect(within(other).getByTestId('results-reference-diff').textContent).toContain('-85.28');
		expect(within(other).getByTestId('bulk-equip-btn').hasAttribute('data-hidden')).toBe(false);
	});

	it('draws a cell with its slot name for each slot that changed and none for the others, an emptied slot, an enchant change and one ring of the pair included', async () => {
		const shown = entry(CURRENT_SETTINGS_SETUP);
		const [[raid], [enchanted], [base]] = shown.results.chains;
		const emptied = { ...raid, gear: new Gear({}) };
		await mount({ ...shown, results: { ...shown.results, chains: [[raid], [enchanted], [emptied], [base]] } });

		const [swapped, reenchanted, dropped, reference] = rows();
		for (const row of [swapped, reenchanted, dropped]) {
			const cells = within(row).getAllByTestId('bulk-result-item');
			expect(cells).toHaveLength(1);
			expect(cells[0].nextElementSibling?.textContent).toBe('slots.head');
		}
		expect(within(reference).queryAllByTestId('bulk-result-item')).toEqual([]);

		cleanup();
		const ring = (id: number) =>
			new EquippedItem({ item: UIItem.create({ id, name: `Ring ${id}`, type: ItemType.ItemTypeFinger, scalingOptions: { 0: { ilvl: 60 } } }) });
		const worn = new Gear({ [ItemSlot.ItemSlotFinger1]: ring(11), [ItemSlot.ItemSlotFinger2]: ring(12) });
		const ringed = { ...base, gear: worn };
		const upgraded = { ...raid, gear: new Gear({ [ItemSlot.ItemSlotFinger1]: ring(13), [ItemSlot.ItemSlotFinger2]: ring(12) }) };
		await mount({ ...shown, results: { ...shown.results, chains: [[upgraded], [ringed]], originalGearResults: ringed, currentGear: worn } });

		const cells = within(rows()[0]).getAllByTestId('bulk-result-item');
		expect(cells.map(cell => cell.nextElementSibling?.textContent)).toEqual(['slots.finger_1']);
	});

	it('draws both weapons with their slot names where the hands change places, and no ring where the rings do', async () => {
		const shown = entry(CURRENT_SETTINGS_SETUP);
		const [[raid], , [base]] = shown.results.chains;
		const item = (id: number, type: ItemType) =>
			new EquippedItem({
				item: UIItem.create({
					id,
					name: `Item ${id}`,
					type,
					handType: HandType.HandTypeOneHand,
					weaponType: WeaponType.WeaponTypeSword,
					scalingOptions: { 0: { ilvl: 60 } },
				}),
			});
		const wearing = (mainHand: number, offHand: number, finger1: number, finger2: number) =>
			new Gear({
				[ItemSlot.ItemSlotMainHand]: item(mainHand, ItemType.ItemTypeWeapon),
				[ItemSlot.ItemSlotOffHand]: item(offHand, ItemType.ItemTypeWeapon),
				[ItemSlot.ItemSlotFinger1]: item(finger1, ItemType.ItemTypeFinger),
				[ItemSlot.ItemSlotFinger2]: item(finger2, ItemType.ItemTypeFinger),
			});
		const worn = wearing(20, 21, 11, 12);
		const current = { ...base, gear: worn };
		const swapped = { ...raid, gear: wearing(21, 20, 12, 11) };
		await mount({ ...shown, results: { ...shown.results, chains: [[swapped], [current]], originalGearResults: current, currentGear: worn } });

		const cells = within(rows()[0]).getAllByTestId('bulk-result-item');
		expect(cells.map(cell => cell.nextElementSibling?.textContent)).toEqual(['slots.main_hand', 'slots.off_hand']);
	});

	it('equips the row’s gear setup, talents, rotation and settings with one build toast', async () => {
		const { sim, player, onActivateTab } = await mount(entry(CURRENT_SETTINGS_SETUP, ARMS_BUILD));
		player.setRace(Race.RaceOrc);
		const toast = vi.spyOn(toastManager, 'add').mockReturnValue('toast');
		let notified = 0;
		const unsubscribe = subscribeGated(
			sim.store.subscribe,
			state => state.players[player.storeKey],
			() => notified++,
		);

		act(() => {
			fireEvent.click(within(rows()[0]).getByTestId('bulk-equip-btn'));
		});
		unsubscribe();

		expect(player.getGear().equals(RAID.gear)).toBe(true);
		expect(player.getTalentsString()).toBe(ARMS.talentsString);
		expect(APLRotation.equals(player.aplRotation, OPENER.rotation)).toBe(true);
		expect(player.getBonusStats().equals(STRENGTH)).toBe(true);
		expect(player.getRace()).toBe(Race.RaceDwarf);
		expect(notified).toBe(1);
		expect(toast).toHaveBeenCalledOnce();
		expect(toast).toHaveBeenCalledWith({ variant: 'success', body: 'bulk_tab.results.build_equipped' });
		expect(onActivateTab).toHaveBeenCalledWith('gear-tab');
	});
});
