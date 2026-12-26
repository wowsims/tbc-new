// The crit-cap row is the last row of the Physical group for this display-stat list, so it is the last row while the
// stats are in flight and once they settle.
import { PlayerStats } from '@generated/proto/api';
import { Class, ConsumesSpec, Debuffs, PseudoStat, Race, Stat } from '@generated/proto/common';
import { DatabaseFilters } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { Stats, UnitStat } from '@sim/proto/stats';
import { createSimStore, patchKeyed, patchSlice, PLAYER_FIELDS, type PlayerSlice, seedKeyed, type SimStore, zeroVersions } from '@sim/state/sim_store';
import { renderWithHost } from '@testing/react';
import { CRIT_CAP_INFO, VERSUS_BONUSES, VERSUS_TARGETS } from '@testing/storybook/fixtures/character-stats';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CharacterStats } from './CharacterStats';
import { statDisplayString } from './utils/stat_display';

const KEY = 7;

const DISPLAY_STATS = [
	UnitStat.fromStat(Stat.StatAttackPower),
	UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeHitPercent),
	UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeCritPercent),
];

interface SheetSetup {
	displayStats: Array<UnitStat>;
	currentStats: object;
	inFrontOfTarget?: boolean;
	player: Record<string, unknown>;
}

const renderSheet = ({ displayStats, currentStats, inFrontOfTarget = false, player }: SheetSetup) => {
	const store = createSimStore();
	patchSlice(store, 'encounter', { targets: VERSUS_TARGETS });
	seedKeyed(store, 'players', KEY, {
		name: 'P',
		race: Race.RaceOrc,
		gear: { id: 'gear' },
		bonusStats: new Stats(),
		inFrontOfTarget,
		currentStats: PlayerStats.create(currentStats),
		v: zeroVersions(PLAYER_FIELDS),
	} as unknown as PlayerSlice);

	const view = renderWithHost(<CharacterStats />, {
		player: {
			sim: { store },
			storeKey: KEY,
			getClass: () => Class.ClassWarrior,
			getRace: () => Race.RaceOrc,
			getCurrentStats: () => currentStats,
			getDebuffStats: () => new Stats(),
			getEquippedItem: () => null,
			isDualWielding: () => false,
			...player,
		},
		sim: {
			store,
			getFilters: () => DatabaseFilters.clone(store.getState().sim.filters),
			setFilters: (filters: DatabaseFilters) => patchSlice(store, 'sim', { filters: DatabaseFilters.clone(filters) }),
		},
		individualConfig: { displayStats },
		getStorageKey: (keyPart: string) => `test${keyPart}`,
	});
	const rows = Array.from(view.container.querySelectorAll('[data-testid="character-stats-table-row"]'));
	return { view, rows, store };
};

const statsWhen = (settled: boolean) => (settled ? { finalStats: new Stats().toProto() } : {});

const renderStats = (settled: boolean, player: Record<string, unknown> = {}) =>
	renderSheet({
		displayStats: DISPLAY_STATS,
		currentStats: statsWhen(settled),
		player: {
			// Melee DPS but not a tank: the crit cap row is shown, the miss/avoidance/crit-immunity trio is not.
			getPlayerSpec: () => ({ isTankSpec: false, isMeleeDpsSpec: true }),
			getMeleeCritCapInfo: () => (settled ? CRIT_CAP_INFO : undefined),
			getOffHandMeleeCritCapInfo: () => undefined,
			getBaseDefense: () => 300,
			...player,
		},
	});

// The tank trio is appended to the Defense group, so that group has to be populated for the rows to exist.
const TANK_DISPLAY_STATS = [...DISPLAY_STATS, UnitStat.fromStat(Stat.StatDefenseRating), UnitStat.fromPseudoStat(PseudoStat.PseudoStatDodgePercent)];

const MISS_INFO = { base: 5, defense: 2, debuffs: 0, total: 7 };
const AVOIDANCE_INFO = { miss: 7, dodge: 18, parry: 14, block: 25, total: 64, shear: 57 };
const CRIT_IMMUNITY_INFO = { total: 5.6, delta: 0, defense: 4.6, resilience: 0, talents: 1 };

const renderTankStats = (settled: boolean) =>
	renderSheet({
		displayStats: TANK_DISPLAY_STATS,
		currentStats: statsWhen(settled),
		inFrontOfTarget: true,
		player: {
			getPlayerSpec: () => ({ isTankSpec: true, isMeleeDpsSpec: false }),
			isSpec: () => false,
			getMissChanceInfo: () => MISS_INFO,
			getAvoidanceInfo: () => AVOIDANCE_INFO,
			getCritImmunityInfo: () => CRIT_IMMUNITY_INFO,
			getCritImmunity: () => CRIT_IMMUNITY_INFO.delta,
			getBaseDefense: () => 350,
		},
	});

const critCapRow = (rows: Array<Element>) => {
	const row = rows.at(-1)!;
	expect(row.querySelector('.ui-character-stats-label')!.textContent).toBe(i18n.t('sidebar.character_stats.melee_crit_cap'));
	return row;
};

const groupTriggers = () => screen.queryAllByTestId(/^character-stats-group-[a-z]+-trigger$/);
const groupTrigger = (key: string) => screen.getByTestId(`character-stats-group-${key}-trigger`);
const expandedGroups = () => groupTriggers().filter(trigger => trigger.getAttribute('aria-expanded') === 'true');
const rowLabels = () => screen.queryAllByTestId('character-stats-table-row').map(row => row.firstElementChild!.textContent);

const filterTrigger = () => screen.getByTestId('character-stats-filter-button');
const openFilter = () =>
	act(async () => {
		fireEvent.click(filterTrigger());
	});
const toggleStats = async (...stats: UnitStat[]) => {
	await openFilter();
	screen
		.queryAllByTestId(/^character-stats-filter-group-[a-z]+-trigger$/)
		.filter(trigger => trigger.getAttribute('aria-expanded') !== 'true')
		.forEach(trigger => act(() => fireEvent.click(trigger)));
	for (const stat of stats) {
		act(() => {
			fireEvent.click(document.getElementById(`character-stats-filter-${stat.getKey()}`)!);
		});
	}
};
const showAll = async () => {
	await openFilter();
	act(() => {
		fireEvent.click(screen.getByTestId('character-stats-filter-all'));
	});
};

const STAMINA = UnitStat.fromStat(Stat.StatStamina);
const DEFENSE_RATING = UnitStat.fromStat(Stat.StatDefenseRating);

describe('CharacterStats stat filter', () => {
	afterEach(() => {
		window.localStorage.clear();
	});

	it('shows the spec display stats and the crit cap while the filter is unset', () => {
		renderStats(true);

		expect(rowLabels()).toEqual([...DISPLAY_STATS.map(stat => stat.getShortName(Class.ClassWarrior)), i18n.t('sidebar.character_stats.melee_crit_cap')]);
	});

	it('drops the row of a stat hidden in the filter', async () => {
		renderStats(true);

		await toggleStats(DISPLAY_STATS[0]);

		expect(rowLabels()).toEqual([
			...DISPLAY_STATS.slice(1).map(stat => stat.getShortName(Class.ClassWarrior)),
			i18n.t('sidebar.character_stats.melee_crit_cap'),
		]);
	});

	it('adds the row of an off-spec stat shown in the filter, in its own group', async () => {
		renderStats(true);

		await toggleStats(STAMINA);

		const staminaLabel = STAMINA.getShortName(Class.ClassWarrior);
		const stamina = screen.getAllByTestId('character-stats-table-row').find(row => row.firstElementChild!.textContent === staminaLabel)!;
		expect(screen.getByTestId('character-stats-group-attributes').contains(stamina)).toBe(true);
	});

	it('shows every group once the filter shows every stat', async () => {
		renderStats(true);

		await showAll();

		expect(groupTriggers().map(trigger => trigger.getAttribute('data-testid'))).toEqual(
			['attributes', 'physical', 'spell', 'defense', 'resistance'].map(key => `character-stats-group-${key}-trigger`),
		);
	});
});

describe('CharacterStats groups', () => {
	afterEach(() => {
		window.localStorage.clear();
	});

	it('keeps health and mana above the groups, under no header', async () => {
		renderStats(true);
		await showAll();

		const healthLabel = UnitStat.fromStat(Stat.StatHealth).getShortName(Class.ClassWarrior);
		const health = screen.getAllByTestId('character-stats-table-row').find(row => row.firstElementChild!.textContent === healthLabel)!;
		expect(screen.getByTestId('character-stats-groups').contains(health)).toBe(false);
	});

	it.each([
		['a melee spec', renderStats, 'physical'],
		['a tank', renderTankStats, 'defense'],
	])('opens Attributes and the main group for %s, and leaves the rest closed', async (_spec, render, main) => {
		render(true);
		await showAll();

		expect(expandedGroups()).toEqual([groupTrigger('attributes'), groupTrigger(main)]);
	});

	it('keeps the open groups under the spec storage key, and a remount reads them back', async () => {
		const { view } = renderStats(true);
		await showAll();

		fireEvent.click(groupTrigger('spell'));
		fireEvent.click(groupTrigger('attributes'));
		expect(JSON.parse(window.localStorage.getItem('test__characterStatsGroups')!)).toEqual(['physical', 'spell']);

		view.unmount();
		renderStats(true);
		await showAll();
		expect(expandedGroups()).toEqual([groupTrigger('physical'), groupTrigger('spell')]);
	});
});

describe('CharacterStats loading state', () => {
	it('shows a skeleton in every row, crit cap included, while the stats are still loading', () => {
		const { view, rows } = renderStats(false);

		expect(rows.length).toBe(DISPLAY_STATS.length + 1);
		expect(view.container.querySelector('table')!.getAttribute('aria-busy')).toBe('true');
		for (const row of rows) expect(row.querySelector('.ui-character-stats-value > .ui-skeleton')).not.toBeNull();
		expect(view.container.querySelectorAll('[data-testid="stat-value-link"]').length).toBe(0);
		expect(critCapRow(rows).textContent).toBe(i18n.t('sidebar.character_stats.melee_crit_cap'));
	});

	it('replaces every skeleton with its value once the stats arrive', () => {
		const { view, rows } = renderStats(true);

		expect(rows.length).toBe(DISPLAY_STATS.length + 1);
		expect(view.container.querySelector('table')!.hasAttribute('aria-busy')).toBe(false);
		expect(view.container.querySelectorAll('.ui-skeleton').length).toBe(0);
		expect(view.container.querySelectorAll('[data-testid="stat-value-link"]').length).toBe(rows.length);
		expect(critCapRow(rows).querySelector('[data-testid="stat-value-link"]')!.textContent).toContain(`${Math.abs(CRIT_CAP_INFO.delta).toFixed(2)}%`);
	});

	it('gives the crit cap row a line for each hand once the off hand has another cap', () => {
		const { rows } = renderStats(true, { getOffHandMeleeCritCapInfo: () => ({ ...CRIT_CAP_INFO, delta: 2 }) });

		expect(critCapRow(rows).querySelectorAll('[data-testid="stat-value-link"]').length).toBe(2);
	});

	it('leaves the crit cap row out while the sim sends no melee crit cap', () => {
		const { rows } = renderStats(true, { getMeleeCritCapInfo: () => undefined });

		expect(rows.length).toBe(DISPLAY_STATS.length);
		const labels = rows.map(row => row.querySelector('.ui-character-stats-label')!.textContent);
		expect(labels).not.toContain(i18n.t('sidebar.character_stats.melee_crit_cap'));
	});
});

describe('CharacterStats tank rows', () => {
	const labels = [
		i18n.t('sidebar.character_stats.tank_caps.miss_label'),
		i18n.t('sidebar.character_stats.tank_caps.avoidance_label'),
		i18n.t('sidebar.character_stats.tank_caps.crit_immunity_label'),
	];

	const tankRows = (rows: Array<Element>) => rows.filter(row => labels.includes(row.querySelector('.ui-character-stats-label')!.textContent ?? ''));

	it('skeletons miss, avoidance and crit immunity while the stats are still loading', () => {
		const { rows } = renderTankStats(false);
		const trio = tankRows(rows);

		expect(trio.length).toBe(3);
		for (const row of trio) {
			expect(row.querySelector('.ui-character-stats-value > .ui-skeleton')).not.toBeNull();
			expect(row.querySelector('[data-testid="stat-value-link"]')).toBeNull();
		}
	});

	it('replaces those three skeletons with their values once the stats arrive', () => {
		const { rows } = renderTankStats(true);
		const trio = tankRows(rows);

		expect(trio.length).toBe(3);
		for (const row of trio) {
			expect(row.querySelector('.ui-skeleton')).toBeNull();
			expect(row.querySelector('[data-testid="stat-value-link"]')).not.toBeNull();
		}
		expect(trio[0].querySelector('[data-testid="stat-value-link"]')!.textContent).toContain('7.00%');
		expect(trio[1].querySelector('[data-testid="stat-value-link"]')!.textContent).toContain('64.00%');
	});

	it('drops the three with the Defense group once the filter hides every defense stat', async () => {
		renderTankStats(true);
		await toggleStats(DEFENSE_RATING, UnitStat.fromPseudoStat(PseudoStat.PseudoStatDodgePercent));

		expect(screen.queryByTestId('character-stats-group-defense')).toBeNull();
		expect(rowLabels().filter(label => labels.includes(label ?? ''))).toEqual([]);
	});
});

const MELEE_HIT = UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeHitPercent);

const MELEE_HIT_STATS = new Stats().withPseudoStat(PseudoStat.PseudoStatMeleeHitPercent, 3).withPseudoStat(PseudoStat.PseudoStatOffHandHitPercent, 2);

// i18next is stubbed empty under vitest, so `statDisplayString` is used to compute these rather than hardcoding its output.
const MAIN_HAND_VALUE = statDisplayString({} as never, MELEE_HIT_STATS, MELEE_HIT, true);
const OFF_HAND_VALUE = statDisplayString({} as never, MELEE_HIT_STATS, UnitStat.fromPseudoStat(PseudoStat.PseudoStatOffHandHitPercent), true);

const EVEN_HANDS_STATS = MELEE_HIT_STATS.withPseudoStat(PseudoStat.PseudoStatOffHandHitPercent, 3);

const renderMeleeHitRow = (dualWielding: boolean, stats = MELEE_HIT_STATS) => {
	const { rows } = renderSheet({
		displayStats: [MELEE_HIT],
		currentStats: { finalStats: stats.toProto() },
		player: {
			getPlayerSpec: () => ({ isTankSpec: false, isMeleeDpsSpec: false }),
			isDualWielding: () => dualWielding,
		},
	});
	const meleeHitLabel = MELEE_HIT.getShortName(Class.ClassWarrior);
	return { meleeHitRow: rows.find(row => row.firstElementChild!.textContent === meleeHitLabel)! };
};

const MAIN_HAND_LABEL = i18n.t('slots.main_hand', { ns: 'character' });
const OFF_HAND_LABEL = i18n.t('slots.off_hand', { ns: 'character' });

describe('CharacterStats combined melee hand rows', () => {
	it.each([
		['single wielding', false, MELEE_HIT_STATS, [MAIN_HAND_VALUE]],
		['dual wielding with even hands', true, EVEN_HANDS_STATS, [MAIN_HAND_VALUE]],
		[
			'dual wielding with uneven hands',
			true,
			MELEE_HIT_STATS,
			[`${i18n.t('sidebar.character_stats.hands.main')} ${MAIN_HAND_VALUE}`, `${i18n.t('sidebar.character_stats.hands.off')} ${OFF_HAND_VALUE}`],
		],
	])('shows one value while %s, and each hand prefixed MH and OH only when they differ', (_case, dualWielding, stats, lines) => {
		const { meleeHitRow } = renderMeleeHitRow(dualWielding, stats);
		const links = meleeHitRow.querySelectorAll('[data-testid="stat-value-link"]');

		expect([...links].map(link => link.parentElement!.textContent)).toEqual(lines);
	});

	it.each([
		['main', 0, MAIN_HAND_LABEL, MAIN_HAND_VALUE],
		['off', 1, OFF_HAND_LABEL, OFF_HAND_VALUE],
	])("opens the %s hand's own breakdown, headed by its hand, when its half is hovered", async (_hand, index, label, value) => {
		const { meleeHitRow } = renderMeleeHitRow(true);
		const links = meleeHitRow.querySelectorAll('[data-testid="stat-value-link"]');

		fireEvent.mouseEnter(links[index]);
		expect((await screen.findByTestId('character-stats-tooltip-hand')).textContent).toBe(label);
		expect((await screen.findAllByText(value)).length).toBeGreaterThan(1);
	});
});

describe('CharacterStats versus bonuses', () => {
	const renderVersus = (bonuses: object) =>
		renderSheet({
			displayStats: DISPLAY_STATS,
			currentStats: { finalStats: new Stats().toProto(), ...bonuses },
			player: { getPlayerSpec: () => ({ isTankSpec: false, isMeleeDpsSpec: false }) },
		});

	it('adds a group for them once the sim reports one', () => {
		const { view } = renderVersus({});
		expect(screen.queryByTestId('character-stats-group-versus')).toBeNull();
		view.unmount();

		renderVersus(VERSUS_BONUSES);
		expect(screen.getByTestId('character-stats-group-versus')).toBeTruthy();
	});
});

// The sheet reads these through the player and sim facades, so each needs its own subscription.
describe('what the CharacterStats values follow', () => {
	it.each<[string, (store: SimStore) => void]>([
		['the current stats', store => patchKeyed(store, 'players', KEY, { currentStats: PlayerStats.create(statsWhen(false)) }, ['currentStats'])],
		['the gear', store => patchKeyed(store, 'players', KEY, { gear: { id: 'other' } } as unknown as Partial<PlayerSlice>, ['gear'])],
		['the race', store => patchKeyed(store, 'players', KEY, { race: Race.RaceHuman }, ['race'])],
		['the consumables', store => patchKeyed(store, 'players', KEY, { consumables: ConsumesSpec.create({ foodId: 1 }) }, ['consumables'])],
		['the talents', store => patchKeyed(store, 'players', KEY, { talentsString: '5' }, ['talentsString'])],
		['the bonus stats', store => patchKeyed(store, 'players', KEY, { bonusStats: new Stats().withStat(Stat.StatStrength, 1) }, ['bonusStats'])],
		['the raid debuffs', store => patchSlice(store, 'raid', { debuffs: Debuffs.create({ curseOfRecklessness: true }) })],
	])('reads the stats again when %s changes', (_name, write) => {
		const getDebuffStats = vi.fn(() => new Stats());
		const { store } = renderStats(true, { getDebuffStats });
		getDebuffStats.mockClear();

		act(() => write(store));

		expect(getDebuffStats).toHaveBeenCalled();
	});

	it('does not for state the sheet does not show', () => {
		const getDebuffStats = vi.fn(() => new Stats());
		const { store } = renderStats(true, { getDebuffStats });
		getDebuffStats.mockClear();

		act(() => {
			patchSlice(store, 'encounter', { duration: 42 });
			patchKeyed(store, 'players', KEY, { reactionTime: 250 }, ['reactionTime']);
		});

		expect(getDebuffStats).not.toHaveBeenCalled();
	});
});
