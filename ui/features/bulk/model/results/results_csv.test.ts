import { BulkMetricResult, PrecisionMetric } from '@generated/proto/api';
import { APLRotation } from '@generated/proto/apl';
import { ItemSlot } from '@generated/proto/common';
import { SavedSettings } from '@generated/proto/ui';
import type { BulkEncounterResults, BulkPlayerSettingsSetup, BulkRankedResult } from '@sim/bulk/types';
import { ActionId } from '@sim/proto/action_id';
import type { EquippedItem } from '@sim/proto/equipped_item';
import type { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { stDevToConf95 } from '@sim/utils/math';
import { ROUND_Z95 } from '@sim/wasm/rounds_constants_auto_gen';
import { CURRENT_ROTATION_SETUP, CURRENT_SETTINGS_SETUP, CURRENT_TALENT_SETUP } from '@testing/storybook/fixtures/bulk-compare';
import { dropsResultsFixture } from '@testing/storybook/fixtures/bulk-drops';
import { describe, expect, it } from 'vitest';

import { bulkResultsCsv, bulkResultsCsvFileName } from './results_csv';

const SLOTS = [ItemSlot.ItemSlotHead, ItemSlot.ItemSlotMainHand];

const equipped = (id: number, name: string, enchant?: { name: string; effectId: number }, suffix?: { id: number; name: string }, gems: number[] = []) =>
	({
		id,
		item: { id, name },
		gems: gems.map(gem => (gem ? { id: gem } : null)),
		enchant: enchant ?? null,
		randomSuffix: suffix ?? null,
	}) as unknown as EquippedItem;

// A gear set over two slots. Two sets are equal when they are the same object.
const gear = (head: EquippedItem | null, mainHand: EquippedItem | null): Gear => {
	const set = {
		getItemSlots: () => SLOTS,
		getEquippedItem: (slot: ItemSlot) => (slot === ItemSlot.ItemSlotHead ? head : mainHand),
		equals: (other: Gear) => other === set,
	};
	return set as unknown as Gear;
};

const GEAR_MODE: Pick<BulkRankedResult, 'rotation' | 'gearSetup' | 'settings'> = { rotation: CURRENT_ROTATION_SETUP, gearSetup: null, settings: null };

const result = (set: Gear, avg: number, stdev = 0, talents = CURRENT_TALENT_SETUP, build = GEAR_MODE): BulkRankedResult => ({
	gear: set,
	dpsMetrics: { avg, stdev } as never,
	talents,
	...build,
});

const ARMS = '3030500130';
const LIVE = CURRENT_TALENT_SETUP.talentsString;

const LIONHEART = equipped(12640, 'Lionheart Helm', undefined, undefined, [32409, 0]);
const THUNDERFURY = equipped(19019, 'Thunderfury, Blessed Blade of the Windseeker', { name: 'Crusader', effectId: 1900 });
const BEAR_HELM = equipped(10001, 'Helm of "the" Wild', undefined, { id: 23, name: 'of the Bear' });
const ASHKANDI = equipped(19364, 'Ashkandi');
const CURRENT_GEAR = gear(LIONHEART, THUNDERFURY);
const UPGRADE = gear(BEAR_HELM, ASHKANDI);

// An encounter of 180 ±5 seconds whose rows ran under `settings`.
const entry = (name: string, isCurrent: boolean, best: number, upgrade = UPGRADE, settings: BulkPlayerSettingsSetup | null = null): BulkEncounterResults => {
	const build = { ...GEAR_MODE, settings };
	const base = result(CURRENT_GEAR, 1000, 10, CURRENT_TALENT_SETUP, build);
	return {
		name,
		isCurrent,
		duration: 180,
		durationVariation: 5,
		results: {
			metric: PrecisionMetric.PrecisionMetricDps,
			chains: [[result(upgrade, best, 10, CURRENT_TALENT_SETUP, build)], [base]],
			originalGearResults: base,
			referenceIsCurrent: true,
			currentGear: CURRENT_GEAR,
			iterations: 100,
			skippedByConstraints: 0,
			checkedByConstraints: 0,
		},
	};
};

const lines = (csv: string) => csv.trimEnd().split('\n');

describe('bulkResultsCsv', () => {
	it('heads the file with the result columns, then five columns per gear slot', () => {
		expect(lines(bulkResultsCsv([entry('', true, 1100)], {}))[0]).toBe(
			[
				'encounter,duration,variation,rank,current_gear,dps,dps_margin_95,diff,diff_pct,talents,talents_string,gear_set,changed_enchants,rotation,settings,bundle',
				'slots.head,slots.head wowhead,slots.head item id,slots.head enchant id,slots.head gem ids',
				'slots.main_hand,slots.main_hand wowhead,slots.main_hand item id,slots.main_hand enchant id,slots.main_hand gem ids',
			].join(','),
		);
	});

	it('gives each other metric four columns behind the ranked one’s, empty on a row that does not hold it', () => {
		const tps = (avg: number, pairedDiffToBaseline = 0, pairedErrorToBaseline = 0) => [
			BulkMetricResult.create({
				metric: PrecisionMetric.PrecisionMetricTps,
				distribution: { avg, stdev: 0 },
				pairedDiffToBaseline,
				pairedErrorToBaseline,
			}),
		];
		const shown = entry('', true, 1100);
		const [[upgrade], [base]] = shown.results.chains;
		base.otherMetrics = tps(2000);
		upgrade.otherMetrics = tps(2100, 100, 1);
		shown.results.chains.push([result(gear(null, null), 900)]);

		const [head, ...rows] = lines(bulkResultsCsv([shown], { otherMetrics: [PrecisionMetric.PrecisionMetricTps] })).map(line => line.split(','));

		const from = head.indexOf('tps');
		expect(head.slice(from - 1, from + 5)).toEqual(['diff_pct', 'tps', 'tps_margin_95', 'tps_diff', 'tps_diff_pct', 'talents']);
		expect(rows.map(row => row.slice(from, from + 4))).toEqual([
			['2100', '0', '100', '5'],
			['2000', '0', '0', '0'],
			['', '', '', ''],
		]);
	});

	it('names the value columns after the metric the results ranked on', () => {
		const shown = entry('', true, 1100);
		const byTps = { ...shown, results: { ...shown.results, metric: PrecisionMetric.PrecisionMetricTps } };

		expect(
			lines(bulkResultsCsv([byTps], {}))[0]
				.split(',')
				.slice(5, 7),
		).toEqual(['tps', 'tps_margin_95']);
	});

	it('writes one row per ranked set of every encounter, in ranked order, with the length in seconds', () => {
		const rows = lines(bulkResultsCsv([entry('', true, 1100), entry('Patchwerk', false, 1050)], {})).slice(1);

		expect(rows.map(row => row.split(',').slice(0, 5))).toEqual([
			['bulk_tab.results.current', '180', '5', '1', ''],
			['bulk_tab.results.current', '180', '5', '2', 'yes'],
			['Patchwerk', '180', '5', '1', ''],
			['Patchwerk', '180', '5', '2', 'yes'],
		]);
	});

	it('keeps the DPS and the difference from the current gear at full precision', () => {
		const [, upgrade, current] = lines(bulkResultsCsv([entry('', true, 1036.125)], {}));

		expect(upgrade.split(',').slice(5, 9)).toEqual(['1036.125', String(stDevToConf95(10, 100)), '36.125', '3.6125']);
		expect(current.split(',').slice(7, 9)).toEqual(['0', '0']);
	});

	it('takes each difference from the best set when the batch did not sim the current setup, and still marks the rows wearing the current gear', () => {
		const arms = { name: 'Arms', talentsString: ARMS, isCurrent: false };
		const best = result(UPGRADE, 1250, 10, arms);
		const noCurrent: BulkEncounterResults = {
			...entry('', true, 1250),
			results: {
				metric: PrecisionMetric.PrecisionMetricDps,
				chains: [[best], [result(CURRENT_GEAR, 1000, 10, arms)]],
				originalGearResults: best,
				referenceIsCurrent: false,
				currentGear: CURRENT_GEAR,
				iterations: 100,
				skippedByConstraints: 0,
				checkedByConstraints: 0,
			},
		};
		const rows = lines(bulkResultsCsv([noCurrent], {}))
			.slice(1)
			.map(row => row.split(','));

		expect(rows.map(row => [row[3], row[4], row[7], row[8]])).toEqual([
			['1', '', '0', '0'],
			// In percent of the best set's 1250, not of the row's own 1000.
			['2', 'yes', '-250', '-20'],
		]);
	});

	it('writes each slot as its name, wowhead link, item id, enchant id and gem ids, quoting names holding commas or quotes', () => {
		const [, upgrade, current] = lines(bulkResultsCsv([entry('', true, 1100)], {}));
		const link = (id: number, suffixId?: number) => ActionId.makeItemUrl(id, suffixId);

		const thunderfury = `"Thunderfury, Blessed Blade of the Windseeker (Crusader)",${link(19019)},19019,1900,`;
		expect(upgrade.endsWith(`,"Helm of ""the"" Wild of the Bear",${link(10001, 23)},10001,,,Ashkandi,${link(19364)},19364,,`)).toBe(true);
		expect(current.endsWith(`,Lionheart Helm,${link(12640)},12640,,32409; 0,${thunderfury}`)).toBe(true);
	});

	it('links a suffixed item to wowhead with the suffix as its random enchant', () => {
		const [, upgrade] = lines(bulkResultsCsv([entry('', true, 1100)], {}));

		expect(upgrade).toMatch(/,https:\/\/wowhead\.com\/tbc\/item=10001\?level=\d+&rand=23,10001,/);
	});

	it('adds the talents’ name and string to every row', () => {
		const arms = { name: 'Arms', talentsString: ARMS, isCurrent: false };
		const base = result(CURRENT_GEAR, 1000, 10);
		const twoSetups: BulkEncounterResults = {
			name: '',
			isCurrent: true,
			duration: 180,
			durationVariation: 5,
			results: {
				metric: PrecisionMetric.PrecisionMetricDps,
				chains: [[result(UPGRADE, 1100, 10, arms)], [result(CURRENT_GEAR, 1050, 10, arms)], [base]],
				originalGearResults: base,
				referenceIsCurrent: true,
				currentGear: CURRENT_GEAR,
				iterations: 100,
				skippedByConstraints: 0,
				checkedByConstraints: 0,
			},
		};
		const [header, ...rows] = lines(bulkResultsCsv([twoSetups], {}));

		expect(header.split(',').slice(9, 11)).toEqual(['talents', 'talents_string']);
		expect(rows.map(row => row.split(',').slice(9, 11))).toEqual([
			['Arms', ARMS],
			['Arms', ARMS],
			['bulk_tab.results.current_talents', LIVE],
		]);
	});

	it('makes a saved name a spreadsheet would run as a formula read as text, in every name column', () => {
		const formula = '=HYPERLINK("x")';
		const quoted = `"'=HYPERLINK(""x"")"`;
		const talents = { name: formula, talentsString: ARMS, isCurrent: false };
		const build = {
			rotation: { name: formula, isCurrent: false, rotation: APLRotation.create() },
			gearSetup: { gearSet: formula, gear: UPGRADE, gearSetGear: UPGRADE, bonusStats: new Stats(), bundle: formula },
			settings: { name: formula, isCurrent: false, settings: SavedSettings.create() },
		};
		const named: BulkEncounterResults = {
			...entry(formula, false, 1100),
			results: {
				metric: PrecisionMetric.PrecisionMetricDps,
				chains: [[result(UPGRADE, 1100, 10, talents, build)]],
				originalGearResults: result(CURRENT_GEAR, 1000, 10),
				referenceIsCurrent: true,
				currentGear: CURRENT_GEAR,
				iterations: 100,
				skippedByConstraints: 0,
				checkedByConstraints: 0,
			},
		};

		const [, row] = lines(bulkResultsCsv([named], {}));

		expect(row.startsWith(`${quoted},180,5,1,`)).toBe(true);
		expect(row).toContain(`,${quoted},${ARMS},${quoted},,${quoted},${quoted},${quoted},`);
	});

	it('keeps negative numbers and a talents string that opens with a dash as they are', () => {
		const talents = { name: 'Fury', talentsString: '-2305', isCurrent: false };
		const below: BulkEncounterResults = {
			...entry('Patchwerk', false, 900),
			results: {
				metric: PrecisionMetric.PrecisionMetricDps,
				chains: [[result(UPGRADE, 900, 10, talents)]],
				originalGearResults: result(CURRENT_GEAR, 1000, 10),
				referenceIsCurrent: true,
				currentGear: CURRENT_GEAR,
				iterations: 100,
				skippedByConstraints: 0,
				checkedByConstraints: 0,
			},
		};

		const cells = lines(bulkResultsCsv([below], {}))[1].split(',');

		expect(cells.slice(7, 11)).toEqual(['-100', '-10', 'Fury', '-2305']);
	});

	it('writes the diff and leaves the diff in percent empty over a baseline of 0', () => {
		const zero: BulkEncounterResults = {
			...entry('Patchwerk', false, 5),
			results: {
				metric: PrecisionMetric.PrecisionMetricDps,
				chains: [[result(UPGRADE, 5, 10)]],
				originalGearResults: result(CURRENT_GEAR, 0, 10),
				referenceIsCurrent: true,
				currentGear: CURRENT_GEAR,
				iterations: 100,
				skippedByConstraints: 0,
				checkedByConstraints: 0,
			},
		};

		const cells = lines(bulkResultsCsv([zero], {}))[1].split(',');

		expect(cells.slice(7, 9)).toEqual(['5', '']);
	});

	it('leaves all five cells of an empty slot empty', () => {
		const [, upgrade] = lines(bulkResultsCsv([entry('', true, 1100, gear(null, ASHKANDI))], {}));

		expect(upgrade).toContain(`,,,,,,Ashkandi,${ActionId.makeItemUrl(19364)},19364,,`);
	});

	it('writes each row’s gear set, changed enchants, rotation, settings and bundle name, the current gear on the Builds reference row, none on Gear mode', () => {
		const healer: BulkPlayerSettingsSetup = { name: 'Healer', isCurrent: false, settings: SavedSettings.create() };
		const opener = { name: 'Opener', isCurrent: false, rotation: APLRotation.create() };
		const enchantedUpgrade = gear(
			equipped(10001, 'Helm', { name: 'Arcanum', effectId: 2545 }),
			equipped(19364, 'Ashkandi', { name: 'Crusader', effectId: 1900 }),
		);
		const raid = { gearSet: 'Raid', gear: enchantedUpgrade, gearSetGear: UPGRADE, bonusStats: new Stats(), bundle: 'Healer raid' };
		const currentGearSet = { gearSet: '', gear: CURRENT_GEAR, gearSetGear: CURRENT_GEAR, bonusStats: new Stats() };
		const base = result(CURRENT_GEAR, 1000, 10, CURRENT_TALENT_SETUP, { ...GEAR_MODE, settings: CURRENT_SETTINGS_SETUP });
		const builds: BulkEncounterResults = {
			...entry('Patchwerk', false, 1100),
			results: {
				metric: PrecisionMetric.PrecisionMetricDps,
				chains: [
					[result(enchantedUpgrade, 1100, 10, CURRENT_TALENT_SETUP, { rotation: opener, gearSetup: raid, settings: healer })],
					[result(CURRENT_GEAR, 1050, 10, CURRENT_TALENT_SETUP, { ...GEAR_MODE, gearSetup: currentGearSet, settings: CURRENT_SETTINGS_SETUP })],
					[base],
				],
				originalGearResults: base,
				referenceIsCurrent: true,
				currentGear: CURRENT_GEAR,
				iterations: 100,
				skippedByConstraints: 0,
				checkedByConstraints: 0,
			},
		};
		const rows = lines(bulkResultsCsv([builds, entry('', true, 1100)], {}))
			.slice(1)
			.map(row => row.split(','));

		expect(rows.map(row => [row[0], ...row.slice(11, 16)])).toEqual([
			['Patchwerk', 'Raid', 'slots.head: Arcanum; slots.main_hand: Crusader', 'Opener', 'Healer', 'Healer raid'],
			['Patchwerk', 'bulk_tab.results.current_gear', '', 'bulk_tab.results.current_rotation', 'bulk_tab.results.current_settings', ''],
			['Patchwerk', 'bulk_tab.results.current_gear', '', 'bulk_tab.results.current_rotation', 'bulk_tab.results.current_settings', ''],
			['bulk_tab.results.current', '', '', 'bulk_tab.results.current_rotation', '', ''],
			['bulk_tab.results.current', '', '', 'bulk_tab.results.current_rotation', '', ''],
		]);
	});

	describe('in Drops', () => {
		const { dropsResults } = dropsResultsFixture();
		const armwraps = () =>
			lines(bulkResultsCsv(dropsResults, { drops: true }))
				.find(line => line.includes('Band 2101') && line.includes('28317'))!
				.split(',');

		it('takes the diff from the paired difference to the current gear, not from the averages', () => {
			// Energis Armwraps averages 749 against 750 and pairs +3.
			expect(armwraps().slice(7, 9)).toEqual(['3', String((3 / 750) * 100)]);
			expect(
				lines(bulkResultsCsv(dropsResults, {}))
					.find(line => line.includes('28317'))!
					.split(',')[7],
			).toBe('-1');
		});

		it('ranks the rows after the current gear’s without a rank on its own row, as the pane does', () => {
			const rows = lines(bulkResultsCsv(dropsResults, { drops: true }))
				.slice(1)
				.map(row => row.split(','));
			const current = rows.filter(row => row[4] === 'yes');

			expect(current.map(row => row[3])).toEqual(['']);
			expect(rows.map(row => row[3]).filter(Boolean)).toEqual(rows.slice(1).map((_, i) => String(i + 1)));
		});

		it('shows a paired row at the current gear’s DPS plus its gain, ± its paired error, above the current gear', () => {
			const rows = lines(bulkResultsCsv(dropsResults, { drops: true })).map(line => line.split(','));
			const armwrapsRow = rows.findIndex(row => row.includes('28317') && row.includes('Band 2101'));

			expect(rows[armwrapsRow].slice(5, 7)).toEqual(['753', String(ROUND_Z95)]);
			expect(armwrapsRow).toBeLessThan(rows.findIndex(row => row[4] === 'yes'));
		});

		it('names the value columns after a DTPS run’s metric and lists its lowest row first', () => {
			const byDtps = dropsResults.map(entry => ({ ...entry, results: { ...entry.results, metric: PrecisionMetric.PrecisionMetricDtps } }));
			const [header, first] = lines(bulkResultsCsv(byDtps, { drops: true })).map(line => line.split(','));

			expect(header.slice(5, 7)).toEqual(['dtps', 'dtps_margin_95']);
			// Iron Gauntlets of the Maiden pair 5 below the current gear's 750.
			expect(first.slice(5, 9)).toEqual(['745', String(2 * ROUND_Z95), '-5', String((-5 / 750) * 100)]);
		});

		it('takes the margin of a row with no paired difference at its own iteration count', () => {
			const thorn = dropsResults[0].results.chains.flat()[0];
			thorn.pairedErrorToBaseline = undefined;
			thorn.pairedDiffToBaseline = undefined;
			thorn.dpsMetrics = { ...thorn.dpsMetrics, aggregatorData: { n: 2500, sumSq: 0 } };
			const csv = lines(bulkResultsCsv(dropsResults, { drops: true }));

			expect(csv.find(line => line.includes('28345'))!.split(',')[6]).toBe(String(stDevToConf95(100, 2500)));
		});
	});
});

describe('bulkResultsCsvFileName', () => {
	it('adds .csv to the typed name once, and takes the default name for a blank name or a bare extension', () => {
		expect(['my-results', ' my-results.CSV ', '', '   ', '.csv'].map(bulkResultsCsvFileName)).toEqual([
			'my-results.csv',
			'my-results.csv',
			'wowsims-upgrades-results.csv',
			'wowsims-upgrades-results.csv',
			'wowsims-upgrades-results.csv',
		]);
	});
});
