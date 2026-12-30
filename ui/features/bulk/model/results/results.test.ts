import { applySavedSettings } from '@features/settings/model/saved_settings';
import { BulkMetricResult, DistributionMetrics, PrecisionMetric } from '@generated/proto/api';
import { APLRotation, APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import { GemColor, ItemSlot, ItemType, Race, Stat } from '@generated/proto/common';
import { SavedSettings, UIEnchant, UIGem, UIItem } from '@generated/proto/ui';
import type { BulkGearSetup, BulkPlayerSettingsSetup, BulkRankedResult, BulkRotationSetup, BulkTalentSetup, TopGearResult } from '@sim/bulk/types';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear } from '@sim/proto/gear';
import { getGearKeyWithGems } from '@sim/proto/items';
import { Stats } from '@sim/proto/stats';
import type { IndividualSimHost } from '@sim/sim_host';
import { compareGearSet, CURRENT_ROTATION_SETUP, CURRENT_SETTINGS_SETUP, CURRENT_TALENT_SETUP } from '@testing/storybook/fixtures/bulk-compare';
import { toastManager } from '@ui-kit/Toast';
import { beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

import { rowGearLabel } from '../builds/gear_setups';
import { type BulkFinishedRequest, bulkResultKey, equipAndToast, rankEncounterResults } from './results';

vi.mock('@features/settings/model/saved_settings', () => ({ applySavedSettings: vi.fn() }));

const ARMS_SETUP: BulkTalentSetup = { name: 'Arms', talentsString: '3030500130', isCurrent: false };

const HEALER: BulkPlayerSettingsSetup = { name: 'Healer', isCurrent: false, settings: SavedSettings.create({ race: Race.RaceDwarf }) };

const current = compareGearSet(1);
const set2 = compareGearSet(2);
const set3 = compareGearSet(3);
const set4 = compareGearSet(4);
const set5 = compareGearSet(5);

const STRENGTH = new Stats().withStat(Stat.StatStrength, 20);

const setup = (gearSet: string, gear: Gear, bonusStats = STRENGTH): BulkGearSetup => ({ gearSet, gear, bonusStats });

const RAID_2 = setup('Raid', set2);
const RAID_3 = setup('Raid', set3);
const RAID_4 = setup('Raid', set4);
const RAID_5 = setup('Raid', set5);
// A preset whose enchants the current gear already wears.
const RAID_CURRENT = setup('Raid', current);
// Another bundle's gear set, which the live player does not wear.
const ARMS_GEAR = setup('Arms', compareGearSet(6));

const rotationNamed = (name: string, rotation: APLRotation): BulkRotationSetup => ({ name, isCurrent: false, rotation });

const simple = (specRotationJson: string) => APLRotation.create({ type: APLRotationType.TypeSimple, simple: { specRotationJson } });

// `n` is the iterations the row ran at, which a tie with the current gear reads when the row has no paired error.
const metrics = (avg: number, n = 100) => DistributionMetrics.create({ avg, stdev: 10, aggregatorData: { n, sumSq: 0 } });
const DPS = PrecisionMetric.PrecisionMetricDps;

const ALL = 0;

interface Sent {
	/** The setup a request that is not the reference sends first, as its baseline, or null when no candidate was kept. */
	baseline: BulkGearSetup | null;
	candidates: BulkGearSetup[];
}

// What a Builds request sent.
const sent = (baseline: BulkGearSetup | null, ...candidates: BulkGearSetup[]): Sent => ({ baseline, candidates });

const gearKey = (gear: Gear) => getGearKeyWithGems(gear.asSpec());

// One finished request: its baseline at `reference` DPS and the backend's top results, each with the extra fields given.
// A row ranks the sent candidate whose setup wears its gear, and none when no setup does. The reference request's
// baseline is the live gear; any other request's is its sent baseline, and with none it ranked nothing.
const finished = (
	reference: boolean,
	talents: BulkTalentSetup,
	referenceDps: number,
	rows: Array<[Gear, number, Partial<TopGearResult>?]>,
	{
		iterations = 100,
		rotation = CURRENT_ROTATION_SETUP,
		settings = null,
		setups = null,
	}: { iterations?: number; rotation?: BulkRotationSetup; settings?: BulkPlayerSettingsSetup | null; setups?: Sent | null } = {},
): BulkFinishedRequest => {
	const sentSetups = setups && (reference || !setups.baseline ? setups.candidates : [setups.baseline, ...setups.candidates]);
	const indexOf = (gear: Gear) => {
		const index = sentSetups?.findIndex(setup => gearKey(setup.gear) === gearKey(gear)) ?? -1;
		return index < 0 ? undefined : index;
	};
	const baseline = reference
		? { candidateIndex: -1, gear: current, dpsMetrics: metrics(referenceDps) }
		: setups?.baseline
			? { candidateIndex: 0, gear: setups.baseline.gear, dpsMetrics: metrics(referenceDps) }
			: null;
	return {
		reference,
		talents,
		rotation,
		settings,
		setups: sentSetups,
		result: {
			referenceDpsMetrics: metrics(referenceDps),
			baseline,
			topGearResults: rows.map(([gear, avg, extra]) => ({ candidateIndex: indexOf(gear), gear, dpsMetrics: metrics(avg), ...extra })),
			iterations,
			skippedByConstraints: 0,
			checkedByConstraints: 0,
			metrics: {},
		},
	};
};

const request = (...args: Parameters<typeof finished> extends [boolean, ...infer Rest] ? Rest : never) => finished(false, ...args);

// A request that sims the live gear as its baseline, the first of a batch that sims the current setup.
const referenceRequest = (...args: Parameters<typeof request>): BulkFinishedRequest => finished(true, ...args);

const row = (gear: Gear, overrides: Partial<BulkRankedResult> = {}): BulkRankedResult => ({
	gear,
	dpsMetrics: metrics(1100),
	talents: CURRENT_TALENT_SETUP,
	rotation: CURRENT_ROTATION_SETUP,
	gearSetup: null,
	settings: null,
	...overrides,
});

describe('rankEncounterResults', () => {
	it('gives the current gear’s row the reference request’s other metrics', () => {
		const finished = referenceRequest(CURRENT_TALENT_SETUP, 1000, [[set2, 1100]]);
		finished.result.referenceOtherMetrics = [BulkMetricResult.create({ metric: PrecisionMetric.PrecisionMetricTps })];

		expect(rankEncounterResults([finished], current, ALL, DPS).originalGearResults.otherMetrics).toEqual(finished.result.referenceOtherMetrics);
	});

	it('ranks a lone reference request with the current gear spliced in at its reference DPS, paired errors kept', () => {
		const { chains, originalGearResults, referenceIsCurrent, currentGear } = rankEncounterResults(
			[
				referenceRequest(CURRENT_TALENT_SETUP, 1000, [
					[set2, 1100, { pairedErrorToBaseline: 3 }],
					[current, 1050],
					[set3, 1020],
				]),
			],
			current,
			ALL,
			DPS,
		);
		expect(chains.flat().map(r => r.dpsMetrics.avg)).toEqual([1100, 1020, 1000]);
		expect(chains.flat()[0].pairedErrorToBaseline).toBe(3);
		expect(originalGearResults.talents).toBe(CURRENT_TALENT_SETUP);
		expect([referenceIsCurrent, currentGear]).toEqual([true, current]);
	});

	it('ranks by the metric the requests ranked on, the lowest DTPS first, and keeps the lowest as the top results', () => {
		const requests = [
			referenceRequest(CURRENT_TALENT_SETUP, 1000, [
				[set2, 1100],
				[set3, 900],
				[set4, 950],
			]),
		];
		const dtps = PrecisionMetric.PrecisionMetricDtps;
		const avgs = (topResults: number) =>
			rankEncounterResults(requests, current, topResults, dtps)
				.chains.flat()
				.map(r => r.dpsMetrics.avg);

		expect(avgs(ALL)).toEqual([900, 950, 1000, 1100]);
		expect(avgs(1)).toEqual([900, 1000]);
		expect(rankEncounterResults(requests, current, ALL, dtps).metric).toBe(dtps);
		expect(rankEncounterResults(requests, current, ALL, DPS).metric).toBe(DPS);
	});

	it('with no reference request ranks the best row as the reference, every other row below it, all unpaired', () => {
		const requests = [
			request(CURRENT_TALENT_SETUP, 1050, [[set3, 1020, { pairedErrorToBaseline: 0.01, tieGroup: 1 }]], {
				setups: sent(RAID_2, RAID_3),
			}),
			request(ARMS_SETUP, 1100, [[set4, 1080]], { setups: sent(ARMS_GEAR, RAID_4) }),
		];

		const { chains, originalGearResults, referenceIsCurrent, currentGear } = rankEncounterResults(requests, current, ALL, DPS);

		expect(chains.flat().map(r => [r.dpsMetrics.avg, r.gearSetup])).toEqual([
			[1100, ARMS_GEAR],
			[1080, RAID_4],
			[1050, RAID_2],
			[1020, RAID_3],
		]);
		expect(originalGearResults).toBe(chains[0][0]);
		expect([referenceIsCurrent, currentGear]).toEqual([false, current]);
		const pairing = chains.flat().map(r => [r.pairedErrorToBaseline, r.tieGroup]);
		expect(pairing).toEqual(Array(4).fill([undefined, undefined]));
		// The reference is one of the top results.
		expect(
			rankEncounterResults(requests, current, 2, DPS)
				.chains.flat()
				.map(r => r.dpsMetrics.avg),
		).toEqual([1100, 1080]);
	});

	// Seven rows at 1100 down to 1040, best first, and the reference at 1000.
	const SEVEN = [1100, 1090, 1080, 1070, 1060, 1050, 1040];

	it.each([
		[5, [...SEVEN.slice(0, 5), 1000]],
		[3, [...SEVEN.slice(0, 3), 1000]],
		[ALL, [...SEVEN, 1000]],
	])('keeps the best %i Gear-mode rows besides the reference, every row at 0', (topResults, expected) => {
		const rows = rankEncounterResults(
			[
				referenceRequest(
					CURRENT_TALENT_SETUP,
					1000,
					SEVEN.map((avg, index): [Gear, number] => [compareGearSet(index + 2), avg]),
				),
			],
			current,
			topResults,
			DPS,
		).chains.flat();
		expect(rows.map(r => r.dpsMetrics.avg)).toEqual(expected);
	});

	it('pools every Builds request and keeps every row besides the reference', () => {
		const candidates = [RAID_2, RAID_3, RAID_4, RAID_5];
		const rows = rankEncounterResults(
			[
				referenceRequest(
					CURRENT_TALENT_SETUP,
					1000,
					[
						[set2, 1100],
						[set3, 1080],
						[set4, 1040],
						[set5, 1020],
					],
					{ setups: sent(null, ...candidates) },
				),
				request(
					ARMS_SETUP,
					1090,
					[
						[set2, 1110],
						[set3, 1070],
						[set4, 1030],
						[set5, 1010],
					],
					{ setups: sent(RAID_CURRENT, ...candidates) },
				),
			],
			current,
			ALL,
			DPS,
		).chains.flat();
		expect(rows.map(r => [r.dpsMetrics.avg, r.talents.name])).toEqual([
			[1110, 'Arms'],
			[1100, ''],
			[1090, 'Arms'],
			[1080, ''],
			[1070, 'Arms'],
			[1040, ''],
			[1030, 'Arms'],
			[1020, ''],
			[1010, 'Arms'],
			[1000, ''],
		]);
	});

	it('keeps the current gear under another bundle’s talents as a row of its own', () => {
		const rows = rankEncounterResults(
			[referenceRequest(CURRENT_TALENT_SETUP, 1000, [], { setups: sent(null) }), request(ARMS_SETUP, 1080, [], { setups: sent(RAID_CURRENT) })],
			current,
			ALL,
			DPS,
		).chains.flat();
		expect(rows.map(r => [r.dpsMetrics.avg, r.talents.name])).toEqual([
			[1080, 'Arms'],
			[1000, ''],
		]);
		expect(new Set(rows.map(bulkResultKey)).size).toBe(2);
	});

	it('drops the paired errors and tie group of rows from another request, so their ties use the unpaired test', () => {
		const rows = rankEncounterResults(
			[
				referenceRequest(CURRENT_TALENT_SETUP, 1000, [], { setups: sent(null) }),
				request(ARMS_SETUP, 900, [[set2, 1001, { pairedErrorToBaseline: 0.01, tieGroup: 1 }]], {
					setups: sent(RAID_CURRENT, RAID_2),
				}),
			],
			current,
			ALL,
			DPS,
		).chains;
		const armsRow = rows.flat().find(r => r.talents === ARMS_SETUP && r.gear === set2)!;
		expect([armsRow.pairedErrorToBaseline, armsRow.tieGroup]).toEqual([undefined, undefined]);
		// Kept paired errors (0.01 against 1001) would split set2 from the reference, giving 3 chains. Dropped, 1001 against
		// 1000 at a spread of 10 over 100 iterations ties unpaired, and the Arms baseline at 900 stands apart: 2 chains.
		expect(rows).toHaveLength(2);
	});

	it('takes the fewest iterations any of its requests reached', () => {
		const requests = [referenceRequest(CURRENT_TALENT_SETUP, 1000, [], { iterations: 300 }), request(ARMS_SETUP, 1000, [], { iterations: 200 })];
		expect(rankEncounterResults(requests, current, ALL, DPS).iterations).toBe(200);
	});

	it('takes the reference from the first request’s baseline with no gear setup, even when a setup wears the current gear', () => {
		const { chains, originalGearResults } = rankEncounterResults(
			[
				referenceRequest(CURRENT_TALENT_SETUP, 1000, [[set2, 1100]], {
					settings: CURRENT_SETTINGS_SETUP,
					setups: sent(RAID_CURRENT, RAID_2),
				}),
			],
			current,
			ALL,
			DPS,
		);

		expect(originalGearResults).toEqual(
			expect.objectContaining({
				gear: current,
				dpsMetrics: metrics(1000),
				talents: CURRENT_TALENT_SETUP,
				rotation: CURRENT_ROTATION_SETUP,
				gearSetup: null,
				settings: CURRENT_SETTINGS_SETUP,
			}),
		);
		expect(chains.flat().map(r => [r.dpsMetrics.avg, r.gearSetup])).toEqual([
			[1100, RAID_2],
			[1000, null],
		]);
	});

	it('ranks a reference request with no candidates by its baseline alone', () => {
		const rows = rankEncounterResults(
			[
				referenceRequest(CURRENT_TALENT_SETUP, 1000, [], { setups: sent(null) }),
				request(CURRENT_TALENT_SETUP, 1200, [[set2, 1080]], { setups: sent(null, RAID_2) }),
			],
			current,
			ALL,
			DPS,
		).chains.flat();

		expect(rows.map(r => [r.dpsMetrics.avg, r.gear, r.gearSetup])).toEqual([
			[1080, set2, RAID_2],
			[1000, current, null],
		]);
	});

	it('names each candidate row’s gear setup and drops a row no setup stands for', () => {
		const rows = rankEncounterResults(
			[
				referenceRequest(
					CURRENT_TALENT_SETUP,
					1000,
					[
						[set2, 1100],
						[set4, 1090],
						[set3, 1080],
					],
					{ setups: sent(null, RAID_2, RAID_3) },
				),
				request(ARMS_SETUP, 900, [[set4, 1070]], { setups: sent(null, RAID_2) }),
			],
			current,
			ALL,
			DPS,
		).chains.flat();

		expect(rows.map(r => [r.dpsMetrics.avg, r.gearSetup])).toEqual([
			[1100, RAID_2],
			[1080, RAID_3],
			[1000, null],
		]);
	});

	it('adds a later request’s baseline named by its setup, and none when no setup stands for its baseline', () => {
		const rows = rankEncounterResults(
			[
				referenceRequest(CURRENT_TALENT_SETUP, 1000, []),
				request(CURRENT_TALENT_SETUP, 1090, [], { setups: sent(RAID_CURRENT, RAID_CURRENT) }),
				request(ARMS_SETUP, 1200, [], { setups: sent(null) }),
			],
			current,
			ALL,
			DPS,
		).chains.flat();

		expect(rows.map(r => [r.dpsMetrics.avg, r.gear, r.talents, r.gearSetup])).toEqual([
			[1090, current, CURRENT_TALENT_SETUP, RAID_CURRENT],
			[1000, current, CURRENT_TALENT_SETUP, null],
		]);
	});

	it('adds a later request’s baseline as a row with its setup’s own gear, whatever gear is live', () => {
		const sentWithoutRings: BulkGearSetup = { ...setup('Fury', set3), ownGear: set5 };
		const rows = rankEncounterResults(
			[
				referenceRequest(CURRENT_TALENT_SETUP, 1000, [], { setups: sent(null) }),
				request(ARMS_SETUP, 1050, [], { setups: sent(ARMS_GEAR) }),
				request(ARMS_SETUP, 1020, [], { setups: sent(sentWithoutRings) }),
			],
			current,
			ALL,
			DPS,
		).chains.flat();

		expect(rows.map(r => [r.dpsMetrics.avg, r.gear, r.gearSetup])).toEqual([
			[1050, ARMS_GEAR.gear, ARMS_GEAR],
			[1020, set5, sentWithoutRings],
			[1000, current, null],
		]);
	});

	it('keeps a later Builds request’s candidate that wears the live gear', () => {
		const rows = rankEncounterResults(
			[
				referenceRequest(CURRENT_TALENT_SETUP, 1000, [], { setups: sent(null) }),
				request(ARMS_SETUP, 1040, [[current, 1080]], { setups: sent(ARMS_GEAR, RAID_CURRENT) }),
			],
			current,
			ALL,
			DPS,
		).chains.flat();

		expect(rows.map(r => [r.dpsMetrics.avg, r.gear, r.talents, r.gearSetup])).toEqual([
			[1080, current, ARMS_SETUP, RAID_CURRENT],
			[1040, ARMS_GEAR.gear, ARMS_SETUP, ARMS_GEAR],
			[1000, current, CURRENT_TALENT_SETUP, null],
		]);
	});

	it('gives every row its request’s settings and the reference row the first request’s', () => {
		const { chains, originalGearResults } = rankEncounterResults(
			[
				referenceRequest(CURRENT_TALENT_SETUP, 1000, [[set2, 1100]], {
					settings: CURRENT_SETTINGS_SETUP,
					setups: sent(null, RAID_2),
				}),
				request(ARMS_SETUP, 1020, [[set3, 1050]], { settings: HEALER, setups: sent(ARMS_GEAR, RAID_3) }),
			],
			current,
			ALL,
			DPS,
		);

		expect(originalGearResults.settings).toBe(CURRENT_SETTINGS_SETUP);
		expect(chains.flat().map(r => [r.dpsMetrics.avg, r.settings])).toEqual([
			[1100, CURRENT_SETTINGS_SETUP],
			[1050, HEALER],
			[1020, HEALER],
			[1000, CURRENT_SETTINGS_SETUP],
		]);
	});

	describe('with the gem pre-pass and the stat constraints', () => {
		const socketedHelm = (gem: number) =>
			new EquippedItem({
				item: UIItem.create({
					id: 40,
					name: 'Socketed Helm',
					type: ItemType.ItemTypeHead,
					gemSockets: [GemColor.GemColorRed],
					scalingOptions: { 0: { ilvl: 60 } },
				}),
				gems: [UIGem.create({ id: gem, color: GemColor.GemColorRed })],
			});
		const ring = (enchant: number | null) =>
			new EquippedItem({
				item: UIItem.create({ id: 41, name: 'Ring', type: ItemType.ItemTypeFinger, scalingOptions: { 0: { ilvl: 60 } } }),
				enchant: enchant === null ? null : UIEnchant.create({ effectId: enchant, name: `Enchant ${enchant}`, type: ItemType.ItemTypeFinger }),
			});
		const gearOf = (gem: number, enchant: number | null) =>
			new Gear({ [ItemSlot.ItemSlotHead]: socketedHelm(gem), [ItemSlot.ItemSlotFinger1]: ring(enchant) });
		const ENCHANTED = 7;
		const OWN_GEM = 1;
		const NEW_GEM = 2;

		it('names a regemmed row by the candidate it ranks, in its new gems and its setup’s ring enchants', () => {
			// Sent without Enchanting: the setup holds its ring enchant, the sim never saw it.
			const fury: BulkGearSetup = { ...setup('Fury', gearOf(OWN_GEM, null)), ownGear: gearOf(OWN_GEM, ENCHANTED) };
			const rows = rankEncounterResults(
				[
					referenceRequest(CURRENT_TALENT_SETUP, 1000, []),
					request(ARMS_SETUP, 1010, [[gearOf(NEW_GEM, null), 1080, { candidateIndex: 1 }]], { setups: sent(ARMS_GEAR, fury) }),
				],
				current,
				ALL,
				DPS,
			).chains.flat();

			const regemmed = rows.find(r => r.gearSetup === fury)!;
			expect(regemmed.dpsMetrics.avg).toBe(1080);
			expect(getGearKeyWithGems(regemmed.gear.asSpec())).toBe(getGearKeyWithGems(gearOf(NEW_GEM, ENCHANTED).asSpec()));
		});

		it('takes a request’s baseline from the candidate the sim kept, regemmed, and names it by that candidate', () => {
			const raid = setup('Raid', gearOf(OWN_GEM, ENCHANTED));
			const base = request(ARMS_SETUP, 1050, [], { setups: sent(ARMS_GEAR, raid) });
			// The Arms gear set failed a constraint: the Raid gear set, regemmed, is the baseline.
			const keptRaid = {
				...base,
				result: { ...base.result, baseline: { candidateIndex: 1, gear: gearOf(NEW_GEM, ENCHANTED), dpsMetrics: metrics(1050) } },
			};
			const rows = rankEncounterResults([referenceRequest(CURRENT_TALENT_SETUP, 1000, []), keptRaid], current, ALL, DPS).chains.flat();

			expect(rows.map(r => [r.dpsMetrics.avg, r.gearSetup])).toEqual([
				[1050, raid],
				[1000, null],
			]);
			expect(rows[0].gear.getEquippedItem(ItemSlot.ItemSlotHead)!.gems[0]!.id).toBe(NEW_GEM);
		});

		it('adds no row for a request whose every gear set failed a constraint, and sums the constraint counts', () => {
			const skipped = request(ARMS_SETUP, 0, [], { setups: sent(null, ARMS_GEAR, RAID_2) });
			const counted = (request: BulkFinishedRequest, checked: number, skippedCount: number): BulkFinishedRequest => ({
				...request,
				result: { ...request.result, checkedByConstraints: checked, skippedByConstraints: skippedCount },
			});
			const results = rankEncounterResults(
				[counted(referenceRequest(CURRENT_TALENT_SETUP, 1000, [[set3, 1020]], { setups: sent(null, RAID_3, RAID_4) }), 2, 1), counted(skipped, 2, 2)],
				current,
				ALL,
				DPS,
			);

			expect(results.chains.flat().map(r => [r.dpsMetrics.avg, r.gearSetup])).toEqual([
				[1020, RAID_3],
				[1000, null],
			]);
			expect([results.skippedByConstraints, results.checkedByConstraints]).toEqual([3, 4]);
		});

		it('names the live gear the reference request sent to be regemmed by no setup, with the live ring enchants', () => {
			const live = gearOf(OWN_GEM, ENCHANTED);
			const reference = referenceRequest(CURRENT_TALENT_SETUP, 1000, [[gearOf(NEW_GEM, null), 1030, { candidateIndex: 0 }]]);
			const rows = rankEncounterResults([{ ...reference, setups: [null] }], live, ALL, DPS).chains.flat();

			expect(rows.map(r => [r.dpsMetrics.avg, r.gearSetup, getGearKeyWithGems(r.gear.asSpec())])).toEqual([
				[1030, null, getGearKeyWithGems(gearOf(NEW_GEM, ENCHANTED).asSpec())],
				[1000, null, getGearKeyWithGems(live.asSpec())],
			]);
			// Both stand for no setup: the gear label tells the regemmed copy from the reference row.
			expect(rows.map(r => rowGearLabel(r, live))).toEqual(['bulk_tab.results.current_gear_regemmed', 'bulk_tab.results.current_gear']);
		});
	});

	it('keys a row by gear, bonus stats, talents, rotation and settings', () => {
		const condition = (uuid: string) => APLRotation.create({ priorityList: [{ action: { condition: { uuid: { value: uuid } } } }] });
		const base = row(set2, { gearSetup: RAID_2, rotation: rotationNamed('Opener', condition('a')), settings: CURRENT_SETTINGS_SETUP });
		const keyOf = (overrides: Partial<BulkRankedResult>) => bulkResultKey({ ...base, ...overrides });

		// Names, DPS and uuids are not part of the key, and two current settings are the same settings.
		expect(
			keyOf({
				gearSetup: setup('Saved', set2),
				dpsMetrics: metrics(900),
				rotation: rotationNamed('Renamed', condition('b')),
				settings: { name: '', isCurrent: true, settings: null },
			}),
		).toBe(bulkResultKey(base));
		expect(keyOf({ settings: { ...HEALER, name: 'Renamed' } })).toBe(keyOf({ settings: HEALER }));
		expect(
			new Set([
				bulkResultKey(base),
				keyOf({ gear: set3 }),
				keyOf({ gearSetup: setup('Raid', set2, new Stats()) }),
				keyOf({ gearSetup: null }),
				keyOf({ talents: ARMS_SETUP }),
				keyOf({ rotation: CURRENT_ROTATION_SETUP }),
				keyOf({ rotation: rotationNamed('Opener', simple('{"useOpener":true}')) }),
				keyOf({ rotation: rotationNamed('Opener', simple('{"useOpener":false}')) }),
				keyOf({ settings: HEALER }),
			]).size,
		).toBe(9);
	});
});

describe('equipAndToast', () => {
	const hostWith = () => {
		const player = { setGear: vi.fn(), setTalentsString: vi.fn(), setAplRotation: vi.fn(), setBonusStats: vi.fn() };
		return { player, host: { player } as unknown as IndividualSimHost<any> };
	};
	const opener = rotationNamed('Opener', simple('{"useOpener":true}'));
	let toast: MockInstance<typeof toastManager.add>;
	const equip = (host: IndividualSimHost<any>, result: BulkRankedResult) => {
		equipAndToast(host, result);
		return toast.mock.lastCall?.[0].body;
	};

	beforeEach(() => {
		vi.mocked(applySavedSettings).mockClear();
		toast = vi.spyOn(toastManager, 'add').mockReturnValue('toast');
	});

	it('sets gear, talents, rotation, bonus stats and the row’s settings for a Builds row and says it equipped a build', () => {
		const build = row(set2, { talents: ARMS_SETUP, rotation: opener, gearSetup: RAID_2, settings: HEALER });
		const { player, host } = hostWith();

		expect(equip(host, build)).toBe('bulk_tab.results.build_equipped');
		expect(toast).toHaveBeenCalledWith({ variant: 'success', body: 'bulk_tab.results.build_equipped' });
		expect(player.setGear).toHaveBeenCalledWith(set2);
		expect(player.setTalentsString).toHaveBeenCalledWith(ARMS_SETUP.talentsString);
		expect(player.setAplRotation).toHaveBeenCalledWith(opener.rotation);
		expect(player.setBonusStats).toHaveBeenCalledWith(STRENGTH);
		expect(applySavedSettings).toHaveBeenCalledOnce();
		expect(applySavedSettings).toHaveBeenCalledWith(host, HEALER.settings);
	});

	it('leaves the settings alone for a row under the current settings', () => {
		const build = row(set2, { talents: ARMS_SETUP, rotation: opener, gearSetup: RAID_2, settings: CURRENT_SETTINGS_SETUP });
		const { player, host } = hostWith();

		// Still a build: its gear setup's talents, rotation and bonus stats apply.
		expect(equip(host, build)).toBe('bulk_tab.results.build_equipped');
		expect(player.setTalentsString).toHaveBeenCalledWith(ARMS_SETUP.talentsString);
		expect(applySavedSettings).not.toHaveBeenCalled();
	});

	it('sets only the gear for a Gear-mode row and says it equipped gear', () => {
		const { player, host } = hostWith();

		expect(equip(host, row(set2, { talents: ARMS_SETUP }))).toBe('bulk_tab.results.gear_equipped');
		expect(player.setGear).toHaveBeenCalledWith(set2);
		expect(player.setTalentsString).not.toHaveBeenCalled();
		expect(player.setAplRotation).not.toHaveBeenCalled();
		expect(player.setBonusStats).not.toHaveBeenCalled();
		expect(applySavedSettings).not.toHaveBeenCalled();
	});
});
