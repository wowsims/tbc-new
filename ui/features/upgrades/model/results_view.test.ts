import { describe, expect, it } from 'vitest';

import { fixtureRow, RANKING_FIXTURE, STOPPED_FIXTURE } from '../testing/ranking_fixture';
import type { RankedItem, Ranking } from './engine/rank';
import { applyView } from './engine/view';
import {
	ALL_SLOTS_PANE,
	appliedToggles,
	dpsSortKeyFor,
	effectiveSlot,
	hasBisRows,
	hiddenOfferedSourcesOf,
	NO_VIEW_TOGGLES,
	offeredSourceKeys,
	offeredToggles,
	paneRows,
	resultsViewFor,
	simmedBestFirst,
	slotTabs,
	sourcesView,
	stoppedView,
	type ViewSourceOptions,
	type ViewToggleState,
	withHiddenSourceToggled,
	withOfferedSourcesHidden,
} from './results_view';
import type { RunState } from './run_state';
import { sourceOptions } from './settings_pool';

const ids = (rows: ReadonlyArray<{ itemId: number }>) => rows.map(row => row.itemId);
const VIEW = applyView(RANKING_FIXTURE);
const helm = fixtureRow(5);

describe('effectiveSlot', () => {
	it('takes the sim slot the engine chose, else the first one the pool slot maps to', () => {
		expect(effectiveSlot(fixtureRow(0))).toBe('mainhand');
		expect(effectiveSlot(fixtureRow(7))).toBe('trinket1');
	});
});

const offHandRow: RankedItem = { ...fixtureRow(1), itemId: 30049, name: 'Fathomstone', slotChoice: 'offhand' };

describe('a weapon row placed in the off hand', () => {
	const view = applyView({ ...RANKING_FIXTURE, items: [...RANKING_FIXTURE.items, offHandRow] });

	it('has the off hand as its slot', () => {
		expect(effectiveSlot(offHandRow)).toBe('offhand');
	});

	it('gets an Off Hand tab and shows in that pane, not the Main Hand pane', () => {
		expect(slotTabs(view)).toContainEqual({ id: 'offhand', count: 1 });
		expect(ids(paneRows(view, 'offhand').main)).toEqual([30049]);
		expect(ids(paneRows(view, 'mainhand').main)).not.toContain(30049);
	});
});

describe('slotTabs', () => {
	it('lists the slots with a row in sim order, each with its above-cutoff count', () => {
		expect(slotTabs(VIEW)).toEqual([
			{ id: 'head', count: 2 },
			{ id: 'chest', count: 2 },
			{ id: 'legs', count: 1 },
			{ id: 'trinket1', count: 1 },
			{ id: 'mainhand', count: 4 },
		]);
	});

	it('keeps a slot whose rows are all below the cutoff, with a count of 0', () => {
		expect(slotTabs(applyView({ ...RANKING_FIXTURE, items: [helm] }))).toEqual([{ id: 'head', count: 0 }]);
	});
});

describe('paneRows', () => {
	it('splits the Upgrades pane into the shortlist and the below-cutoff rows', () => {
		const pane = paneRows(VIEW, ALL_SLOTS_PANE);
		expect(ids(pane.main)).toEqual([32332, 30902, 32235, 33688, 28830, 30989, 29993, 30990, 30993, 30905]);
		expect(ids(pane.belowCutoff)).toEqual([32373]);
		expect(pane.notUpgradeKeys.size).toBe(0);
	});

	it('splits a slot pane the same way over that slot’s rows', () => {
		const pane = paneRows(VIEW, 'head');
		expect(ids(pane.main)).toEqual([32235, 30989]);
		expect(ids(pane.belowCutoff)).toEqual([32373]);
	});

	it('leaves worn rows out of the below-cutoff group', () => {
		const wornHelm = { ...helm, itemId: 30987, owned: true };
		const pane = paneRows(applyView({ ...RANKING_FIXTURE, items: [helm, wornHelm] }), 'head');
		expect(ids(pane.belowCutoff)).toEqual([32373]);
	});
});

const bisHelm: RankedItem = { ...helm, bisTags: ['BiS'] };
const altChest: RankedItem = { ...fixtureRow(6), deltaDps: -4, belowCutoff: true, bisTags: ['Alt'] };
const WITH_BIS_BELOW: Ranking = {
	...RANKING_FIXTURE,
	items: RANKING_FIXTURE.items.map(row => (row.itemId === helm.itemId ? bisHelm : row.itemId === altChest.itemId ? altChest : row)),
};

describe('BiS-list rows below the cutoff', () => {
	const view = applyView(WITH_BIS_BELOW);

	it('show in the main table in gain order, marked as not upgrades, and leave the below-cutoff group', () => {
		const pane = paneRows(view, ALL_SLOTS_PANE);
		expect(ids(pane.main)).toEqual([32332, 30902, 32235, 33688, 28830, 30989, 29993, 30990, 30993, 32373, 30905]);
		expect([...pane.notUpgradeKeys]).toEqual(['32373:head', '30905:chest']);
		expect(pane.belowCutoff).toEqual([]);
		expect(ids(paneRows(view, 'head').main)).toEqual([32235, 30989, 32373]);
	});

	it('count in neither the slot tabs nor the shortlist the export reads', () => {
		expect(slotTabs(view)).toEqual([
			{ id: 'head', count: 2 },
			{ id: 'chest', count: 1 },
			{ id: 'legs', count: 1 },
			{ id: 'trinket1', count: 1 },
			{ id: 'mainhand', count: 4 },
		]);
		expect(ids(view.shortlist)).not.toContain(32373);
		expect(ids(view.shortlist)).not.toContain(30905);
	});

	it('stay out of the main table when worn, as a worn row stays out of the below-cutoff group', () => {
		const pane = paneRows(applyView({ ...RANKING_FIXTURE, items: [{ ...bisHelm, owned: true }] }), 'head');
		expect(pane.main).toEqual([]);
		expect(pane.belowCutoff).toEqual([]);
	});

	it('keep the rule under BiS only and with Set potential, judged on the same effective DPS as the cutoff', () => {
		const bisOnly = resultsViewFor(done(WITH_BIS_BELOW), ONLY_BIS)!;
		const bisPane = paneRows(bisOnly, ALL_SLOTS_PANE);
		expect(ids(bisPane.main)).toEqual([32332, 32235, 28830, 32373, 30905]);
		expect([...bisPane.notUpgradeKeys]).toEqual(['32373:head', '30905:chest']);
		expect(slotTabs(bisOnly).find(tab => tab.id === 'head')).toEqual({ id: 'head', count: 1 });

		const credited: RankedItem = {
			...altChest,
			itemId: 900001,
			name: 'Lightbringer Battlechest',
			setContext: {
				...fixtureRow(10).setContext!,
				futureBonuses: [{ threshold: 2, piecesNeeded: 1, sameGearDps: 20, sameGearSe: 1, bonusGearDps: 24.46, pieces: [], breaks: [] }],
			},
		};
		const withPotential = resultsViewFor(
			done({ ...WITH_BIS_BELOW, items: WITH_BIS_BELOW.items.map(row => (row.itemId === altChest.itemId ? credited : row)) }),
			SET_POTENTIAL,
		)!;
		const pane = paneRows(withPotential, ALL_SLOTS_PANE);
		expect([...pane.notUpgradeKeys]).toEqual(['32373:head']);
		expect(ids(withPotential.shortlist)).toContain(credited.itemId);
	});
});

describe('simmedBestFirst', () => {
	it('drops rows Stop never simmed and orders the rest by ΔDPS, highest first', () => {
		const rows = [fixtureRow(4), STOPPED_FIXTURE.items.at(-1)!, fixtureRow(1), fixtureRow(9)];
		expect(ids(simmedBestFirst(rows))).toEqual([30902, 30990, 30993]);
	});
});

describe('stoppedView', () => {
	const view = stoppedView(STOPPED_FIXTURE);

	it('shows the simmed rows in engine order and drops the placeholders', () => {
		expect(ids(view.rows)).toEqual([32332, 30902, 32235, 33688, 28830, 30989, 29993, 30990, 30993, 30905, 32373]);
	});

	it('splits on the engine’s own cutoff verdict', () => {
		expect(ids(view.shortlist)).toEqual([32332, 30902, 32235, 33688, 28830, 30989, 29993, 30990, 30993, 30905]);
		expect(view.belowCutoffCount).toBe(1);
		expect(view.rows.find(row => row.itemId === 32373)?.belowCutoffInView).toBe(true);
	});

	it('offers no BiS pin and no groups', () => {
		expect(view.pinBisAvailable).toBe(false);
		expect(view.groups).toBeUndefined();
	});
});

const faceguard: RankedItem = {
	...fixtureRow(10),
	setContext: {
		...fixtureRow(10).setContext!,
		futureBonuses: [{ threshold: 2, piecesNeeded: 1, sameGearDps: 20, sameGearSe: 1, bonusGearDps: 24.46, pieces: [], breaks: [] }],
	},
};
const WITH_POTENTIAL: Ranking = { ...RANKING_FIXTURE, items: RANKING_FIXTURE.items.map(row => (row.itemId === faceguard.itemId ? faceguard : row)) };
const done = (result: Ranking) => ({ status: 'done' as const, runId: 1, result });
const SET_POTENTIAL = { ...NO_VIEW_TOGGLES, withSetPotential: true };
const ONLY_BIS = { ...NO_VIEW_TOGGLES, onlyBis: true };
const bySource = (run: RunState, toggles: ViewToggleState, hidden: readonly string[]) => sourcesView(resultsViewFor(run, toggles)!, hidden);

describe('resultsViewFor', () => {
	it('has no view before a run settles', () => {
		expect(resultsViewFor({ status: 'idle' }, NO_VIEW_TOGGLES)).toBeUndefined();
		expect(resultsViewFor({ status: 'running', runId: 1, startedAt: 0, landedRows: [], stopping: false }, NO_VIEW_TOGGLES)).toBeUndefined();
	});

	it('with Set potential, ranks a row by its ΔDPS plus its set credit', () => {
		const faceguardBeforeTrophy = (toggles: typeof NO_VIEW_TOGGLES) => {
			const order = ids(resultsViewFor(done(WITH_POTENTIAL), toggles)!.shortlist);
			return order.indexOf(30989) < order.indexOf(28830);
		};
		expect(faceguardBeforeTrophy(NO_VIEW_TOGGLES)).toBe(false);
		expect(faceguardBeforeTrophy(SET_POTENTIAL)).toBe(true);
	});

	it('with BiS only, keeps the rows on a BiS list and recounts the rows below the cutoff', () => {
		const view = resultsViewFor(done(RANKING_FIXTURE), ONLY_BIS)!;
		expect(ids(view.rows)).toEqual([32332, 32235, 28830]);
		expect(ids(view.shortlist)).toEqual([32332, 32235, 28830]);
		expect(view.belowCutoffCount).toBe(0);
	});

	it('with BiS only, keeps every slot tab and counts only the BiS-list rows above the cutoff', () => {
		const view = resultsViewFor(done(RANKING_FIXTURE), ONLY_BIS)!;
		expect(slotTabs(view)).toEqual([
			{ id: 'head', count: 1 },
			{ id: 'chest', count: 0 },
			{ id: 'legs', count: 0 },
			{ id: 'trinket1', count: 1 },
			{ id: 'mainhand', count: 1 },
		]);
		expect(paneRows(view, 'chest')).toEqual({
			main: [],
			notUpgradeKeys: new Set(),
			belowCutoff: [],
			emptyReason: 'no-upgrades',
		});
	});

	it('under BiS only, gives a slot pane with no BiS-list row the no-upgrades reason', () => {
		expect(paneRows(applyView(RANKING_FIXTURE), 'chest').emptyReason).toBe('no-upgrades');
		expect(paneRows(resultsViewFor(done(RANKING_FIXTURE), ONLY_BIS)!, 'chest').emptyReason).toBe('no-upgrades');
		expect(paneRows(resultsViewFor(done(RANKING_FIXTURE), ONLY_BIS)!, ALL_SLOTS_PANE).emptyReason).toBe('no-upgrades');
	});

	it('under BiS only, gives a pane whose BiS-list rows are all worn the no-upgrades text', () => {
		const view = resultsViewFor(done({ ...RANKING_FIXTURE, items: [{ ...bisHelm, owned: true }] }), ONLY_BIS)!;
		expect(paneRows(view, 'head')).toMatchObject({ main: [], emptyReason: 'no-upgrades' });
		expect(paneRows(view, ALL_SLOTS_PANE)).toMatchObject({ main: [], emptyReason: 'no-upgrades' });
	});

	it('says no shown source before no upgrades', () => {
		const wornZulAmanHelm: RankedItem = { ...bisHelm, owned: true, source: { kind: 'raid', zone: "Zul'Aman", boss: "Zul'jin" } };
		const view = bySource(done(replacing(wornZulAmanHelm)), ONLY_BIS, ['Black Temple']);
		expect(ids(view.rows.filter(row => effectiveSlot(row) === 'head'))).toEqual([wornZulAmanHelm.itemId]);
		expect(paneRows(view, 'head')).toMatchObject({ main: [], emptyReason: 'no-source-row' });
	});
});

const twoRaidEdge: RankedItem = {
	...fixtureRow(1),
	sources: [
		{ kind: 'raid', zone: 'Hyjal Summit', boss: 'Archimonde' },
		{ kind: 'raid', zone: 'Black Temple', boss: 'Illidan Stormrage' },
	],
};
const badgeSword: RankedItem = { ...fixtureRow(3), source: { kind: 'badge', cost: 150 } };
const badgeOrRaidSword: RankedItem = {
	...badgeSword,
	itemId: 900002,
	sources: [
		{ kind: 'badge', cost: 150 },
		{ kind: 'raid', zone: 'Black Temple' },
	],
};
const withRows = (rows: readonly RankedItem[]): Ranking => ({ ...RANKING_FIXTURE, items: [...rows] });
const replacing = (row: RankedItem): Ranking => withRows(RANKING_FIXTURE.items.map(item => (item.itemId === row.itemId ? row : item)));

describe('sourcesView over resultsViewFor', () => {
	const hidingBlackTemple = bySource(done(RANKING_FIXTURE), NO_VIEW_TOGGLES, ['Black Temple']);

	it('drops every row whose only source is a hidden raid and recounts the shortlist', () => {
		expect(ids(hidingBlackTemple.rows)).toEqual([30902, 33688, 28830, 30989, 29993, 30905]);
		expect(ids(hidingBlackTemple.shortlist)).toEqual([30902, 33688, 28830, 30989, 29993, 30905]);
		expect(hidingBlackTemple.belowCutoffCount).toBe(0);
		expect(hidingBlackTemple.sourcesHidden).toBe(true);
	});

	it('keeps every slot tab of the unfiltered view, at 0 where the filter emptied it', () => {
		expect(slotTabs(hidingBlackTemple)).toEqual([
			{ id: 'head', count: 1 },
			{ id: 'chest', count: 1 },
			{ id: 'legs', count: 0 },
			{ id: 'trinket1', count: 1 },
			{ id: 'mainhand', count: 3 },
		]);
	});

	it('keeps a row from two raids while either is shown, as the pre-run Sources filter does', () => {
		const ranking = replacing(twoRaidEdge);
		expect(ids(bySource(done(ranking), NO_VIEW_TOGGLES, ['Black Temple']).rows)).toContain(30902);
		expect(ids(bySource(done(ranking), NO_VIEW_TOGGLES, ['Hyjal Summit']).rows)).toContain(30902);
		expect(ids(bySource(done(ranking), NO_VIEW_TOGGLES, ['Hyjal Summit', 'Black Temple']).rows)).not.toContain(30902);
	});

	const hyjalOrZulAman: RankedItem = {
		...twoRaidEdge,
		sources: [twoRaidEdge.sources![0]!, { kind: 'raid', zone: "Zul'Aman", boss: "Zul'jin" }],
	};

	it('keeps a row from two raids while its second is not hidden, though no row has that raid first', () => {
		expect(ids(bySource(done(replacing(hyjalOrZulAman)), NO_VIEW_TOGGLES, ['Hyjal Summit']).rows)).toContain(30902);
	});

	it('offers every zone a row matches, so Hide all leaves no row', () => {
		const ranking = replacing(hyjalOrZulAman);
		const options = sourceOptions(applyView(ranking).rows);
		expect(options.raids).toContainEqual({ key: "Zul'Aman", count: 1 });
		const view = bySource(done(ranking), NO_VIEW_TOGGLES, withOfferedSourcesHidden([], offeredSourceKeys(options)));
		expect(view.rows).toEqual([]);
	});

	it('hides with a zoneless bucket only the rows that have no zone', () => {
		const ranking = withRows([...RANKING_FIXTURE.items.filter(row => row.itemId !== badgeSword.itemId), badgeSword, badgeOrRaidSword]);
		const view = bySource(done(ranking), NO_VIEW_TOGGLES, ['Badge vendor']);
		expect(ids(view.rows)).not.toContain(badgeSword.itemId);
		expect(ids(view.rows)).toContain(badgeOrRaidSword.itemId);
		expect(view.rows).toHaveLength(ranking.items.length - 1);
	});

	it('changes nothing when no hidden source is one the view offers', () => {
		expect(bySource(done(RANKING_FIXTURE), NO_VIEW_TOGGLES, [])).toEqual(VIEW);
		expect(bySource(done(RANKING_FIXTURE), NO_VIEW_TOGGLES, ['Molten Core'])).toEqual(VIEW);
	});

	it('with BiS only, keeps the rows both filters keep, and offers only the BiS-list rows’ sources', () => {
		const bisOnly = resultsViewFor(done(RANKING_FIXTURE), ONLY_BIS)!;
		expect(sourceOptions(bisOnly.rows)).toEqual({
			raids: [
				{ key: 'Black Temple', count: 2 },
				{ key: "Gruul's Lair", count: 1 },
			],
			other: [],
		});
		expect(ids(bySource(done(RANKING_FIXTURE), ONLY_BIS, ['Black Temple']).rows)).toEqual([28830]);
	});

	it('says a pane has no row from the shown sources when the filter emptied it', () => {
		expect(paneRows(hidingBlackTemple, 'legs')).toEqual({
			main: [],
			notUpgradeKeys: new Set(),
			belowCutoff: [],
			emptyReason: 'no-source-row',
		});
		expect(paneRows(hidingBlackTemple, 'head').emptyReason).toBe('no-upgrades');
		expect(paneRows(VIEW, 'legs').emptyReason).toBe('no-upgrades');

		const everySource = ['Black Temple', 'Hyjal Summit', "Gruul's Lair", 'Tempest Keep', 'PvP vendor'];
		const allHidden = bySource(done(RANKING_FIXTURE), NO_VIEW_TOGGLES, everySource);
		expect(paneRows(allHidden, ALL_SLOTS_PANE)).toEqual({
			main: [],
			notUpgradeKeys: new Set(),
			belowCutoff: [],
			emptyReason: 'no-source-row',
		});
		expect(slotTabs(allHidden).map(tab => tab.id)).toEqual(['head', 'chest', 'legs', 'trinket1', 'mainhand']);
	});

	it('says a pane whose upgrades the filter hid has no row from the shown sources, and keeps its below-cutoff rows', () => {
		const zulAmanHelm: RankedItem = { ...helm, source: { kind: 'raid', zone: "Zul'Aman", boss: "Zul'jin" } };
		const everyOtherSource = ['Black Temple', 'Hyjal Summit', "Gruul's Lair", 'Tempest Keep', 'PvP vendor'];
		const view = bySource(done(replacing(zulAmanHelm)), NO_VIEW_TOGGLES, everyOtherSource);
		for (const pane of ['head', ALL_SLOTS_PANE] as const) {
			expect(paneRows(view, pane)).toMatchObject({ main: [], emptyReason: 'no-source-row' });
			expect(ids(paneRows(view, pane).belowCutoff)).toEqual([zulAmanHelm.itemId]);
		}
	});

	it('does not blame the shown sources for a pane whose rows were all below the cutoff before the source filter', () => {
		const view = bySource(done(withRows([helm, fixtureRow(1)])), NO_VIEW_TOGGLES, ['Hyjal Summit']);
		expect(view.sourcesHidden).toBe(true);
		expect(paneRows(view, 'head')).toMatchObject({ main: [], emptyReason: 'no-upgrades' });
		expect(ids(paneRows(view, 'head').belowCutoff)).toEqual([helm.itemId]);
	});

	it('says the Upgrades pane has no row from the shown sources when the filter hid every row, all of them below the cutoff', () => {
		const lowChest: RankedItem = { ...fixtureRow(6), deltaDps: -4, belowCutoff: true };
		const view = bySource(done(withRows([helm, lowChest])), NO_VIEW_TOGGLES, ['Black Temple', 'Hyjal Summit']);
		expect(view.rows).toEqual([]);
		expect(view.panesWithMainBeforeSourceFilter).toEqual([]);
		expect(paneRows(view, ALL_SLOTS_PANE).emptyReason).toBe('no-source-row');
	});

	it('under BiS only, says no row comes from the shown sources only for a slot that had a BiS-list row before the source filter', () => {
		const view = bySource(done(RANKING_FIXTURE), ONLY_BIS, ['Black Temple']);
		expect(paneRows(view, 'chest')).toMatchObject({ main: [], belowCutoff: [], emptyReason: 'no-upgrades' });
		expect(paneRows(view, 'head')).toMatchObject({ main: [], emptyReason: 'no-source-row' });
		expect(paneRows(view, 'trinket1')).toMatchObject({ emptyReason: 'no-upgrades' });
	});

	it('filters a stopped run’s table too', () => {
		const view = bySource({ status: 'stopped', runId: 1, result: STOPPED_FIXTURE }, NO_VIEW_TOGGLES, ['Black Temple']);
		expect(ids(view.rows)).toEqual([30902, 33688, 28830, 30989, 29993, 30905]);
	});
});

describe('the source filter’s next states', () => {
	it('toggles one source in or out of the hidden list', () => {
		expect(withHiddenSourceToggled([], 'Black Temple')).toEqual(['Black Temple']);
		expect(withHiddenSourceToggled(['Karazhan', 'Black Temple'], 'Black Temple')).toEqual(['Karazhan']);
	});

	it('hides every offered source and keeps a hidden one the view does not offer', () => {
		expect(withOfferedSourcesHidden(['Molten Core', 'Karazhan'], ['Karazhan', 'Black Temple'])).toEqual(['Molten Core', 'Karazhan', 'Black Temple']);
	});
});

describe('hiddenOfferedSourcesOf', () => {
	const offered: ViewSourceOptions = {
		raids: [
			{ key: 'Black Temple', count: 5 },
			{ key: 'Hyjal Summit', count: 3 },
		],
		other: [{ key: 'PvP vendor', count: 1 }],
	};

	it('keeps only the hidden sources the view offers, in offered order', () => {
		expect(hiddenOfferedSourcesOf(offered, ['PvP vendor', 'Molten Core', 'Black Temple'])).toEqual(['Black Temple', 'PvP vendor']);
		expect(hiddenOfferedSourcesOf(offered, ['Molten Core'])).toEqual([]);
		expect(hiddenOfferedSourcesOf(offered, [])).toEqual([]);
	});
});

describe('hasBisRows', () => {
	it('is true when any row carries a BiS or Alt tag', () => {
		expect(hasBisRows(RANKING_FIXTURE)).toBe(true);
		expect(hasBisRows({ items: [fixtureRow(1)] })).toBe(false);
		expect(hasBisRows({ items: [fixtureRow(7)] })).toBe(true);
	});
});

describe('offeredToggles and appliedToggles', () => {
	const stopped = { status: 'stopped' as const, runId: 1, result: STOPPED_FIXTURE };
	const untagged = { ...RANKING_FIXTURE, items: RANKING_FIXTURE.items.map(row => ({ ...row, bisTags: [] })) };
	const both = { withSetPotential: true, onlyBis: true };

	it('offers both toggles on a finished run with a BiS-list row, Set potential alone without one, and neither otherwise', () => {
		expect(offeredToggles(done(RANKING_FIXTURE))).toEqual(both);
		expect(offeredToggles(done(untagged))).toEqual(SET_POTENTIAL);
		expect(offeredToggles(stopped)).toEqual(NO_VIEW_TOGGLES);
		expect(offeredToggles({ status: 'idle' })).toEqual(NO_VIEW_TOGGLES);
	});

	it('applies only the toggles on offer, so a hidden BiS only never filters rows', () => {
		const applied = (run: Parameters<typeof offeredToggles>[0]) => appliedToggles(offeredToggles(run), both);
		expect(applied(done(RANKING_FIXTURE))).toEqual(both);
		expect(applied(done(untagged))).toEqual(SET_POTENTIAL);
		expect(applied(stopped)).toEqual(NO_VIEW_TOGGLES);
	});
});

describe('dpsSortKeyFor', () => {
	it('is the bare ΔDPS (undefined) with Set potential off or no finished ranking', () => {
		expect(dpsSortKeyFor(WITH_POTENTIAL, false)).toBeUndefined();
		expect(dpsSortKeyFor(undefined, true)).toBeUndefined();
	});

	it('adds the set credit the view ranked on, so the column sort agrees with the view', () => {
		const key = dpsSortKeyFor(WITH_POTENTIAL, true)!;
		expect(key(faceguard)).toBeGreaterThan(5.2);
		expect(key(fixtureRow(7))).toBe(5.2);
	});
});
