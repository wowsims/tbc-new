import { APLRotation } from '@generated/proto/apl';
import { EquipmentSpec, HealingModel, ItemSlot, ItemSpec, Profession, Race } from '@generated/proto/common';
import {
	BulkBuildBundle,
	BulkGearSetRef,
	BulkRotationRef,
	BulkSettingsRef,
	BulkTalentRef,
	SavedGearSet,
	SavedRotation,
	SavedSettings,
	SavedTalents,
} from '@generated/proto/ui';
import i18n from '@i18n/config';
import type { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { bulkState, loadStoredBulkBundles } from '@sim/settings/bulk_settings';
import type { IndividualSimHost } from '@sim/sim_host';
import type { IndividualSimUIConfig } from '@sim/spec_config';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { compareGearSet } from '../../../../testing/sim/bulk_compare';
import { makeBulkPlayer } from '../../../../testing/sim/bulk_player';
import {
	addBulkBundle,
	bulkBundleList,
	type BulkBundleParts,
	bulkBundleRuns,
	bundleNameTaken,
	bundleOptions,
	bundleProblem,
	bundleRefs,
	countMissing,
	type CurrentBundle,
	type MissingPart,
	removeBulkBundle,
	repairBulkBundles,
	replaceBulkBundle,
	setBulkBundleChecked,
	setBulkCurrentBundleChecked,
	takenBundleLabels,
} from './bundles';
import { bulkGearSets } from './gear_sets';
import { bulkRotationEntries } from './rotations';
import { bulkSettingsEntries } from './settings_entries';
import { bulkTalentEntries } from './talents';

// No i18n mock: the labels are the real copy, and the test setup loads no locale, so this suite loads the English one.
beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

const FURY_TALENTS = '-0505000540501';
const ARMS_TALENTS = '3030500130';
const LIVE_TALENTS = '30305001302';

// One list item whose notes tell rotations apart.
const rotation = (notes: string) => APLRotation.create({ priorityList: [{ notes }] });

const LIVE_ROTATION = rotation('live');
const LIVE_SETTINGS = SavedSettings.create({ race: Race.RaceOrc, professions: [Profession.Alchemy, Profession.Herbalism] });

// The helm id stands for the whole set: the stubbed database turns a spec into the set wearing its first item's id.
const spec = (id: number) => EquipmentSpec.create({ items: [ItemSpec.create({ id })] });

const helmId = (gear: Gear) => gear.getEquippedItem(ItemSlot.ItemSlotHead)?.item.id;

const gearPlayer = () => makeBulkPlayer({ sim: { db: { lookupEquipmentSpec: (equipment: EquipmentSpec) => compareGearSet(equipment.items[0]?.id ?? 0) } } });

const CURRENT: CurrentBundle = {
	gear: compareGearSet(1),
	bonusStats: new Stats(),
	talentsString: LIVE_TALENTS,
	rotation: LIVE_ROTATION,
	settings: LIVE_SETTINGS,
};

// Among these parts, "Live copy" wears the current gear, the talents "Live" hold the current string, the saved rotation
// "Live list" holds the current list and the saved "Live settings" entry sims as the current settings.
const PARTS: BulkBundleParts = {
	gearSets: bulkGearSets(
		[
			{ name: 'Pre-BiS', gear: spec(2), group: 'Fury' },
			{ name: 'Pre-BiS', gear: spec(3), group: 'Arms' },
		],
		[
			{ name: 'Live copy', data: SavedGearSet.create({ gear: spec(1) }) },
			{ name: 'Raid', data: SavedGearSet.create({ gear: spec(4) }) },
		],
		gearPlayer(),
	).gearSets,
	unavailableGearSets: [BulkGearSetRef.create({ name: 'Pre-BiS', preset: true, group: 'Prot' })],
	talents: bulkTalentEntries(
		[
			{ name: 'Fury', data: SavedTalents.create({ talentsString: FURY_TALENTS }) },
			{ name: 'Arms', data: SavedTalents.create({ talentsString: ARMS_TALENTS }) },
			{ name: 'Live', data: SavedTalents.create({ talentsString: LIVE_TALENTS }) },
		],
		[{ name: 'Mine', data: SavedTalents.create({ talentsString: '0505' }) }],
	),
	rotations: bulkRotationEntries(
		[
			{ name: 'Fury APL', rotation: SavedRotation.create({ rotation: rotation('fury') }) },
			{ name: 'Arms APL', rotation: SavedRotation.create({ rotation: rotation('arms') }) },
		],
		[{ name: 'Live list', data: SavedRotation.create({ rotation: LIVE_ROTATION }) }],
	),
	settings: bulkSettingsEntries(
		{
			settings: [
				{ name: 'Pre-BiS - Fury', race: Race.RaceOrc },
				{ name: 'Pre-BiS - Arms', race: Race.RaceHuman },
			],
		} as unknown as IndividualSimUIConfig<any>['presets'],
		[{ name: 'Live settings', data: SavedSettings.create({ ...LIVE_SETTINGS, darkIntentUptime: 50 }) }],
		{} as IndividualSimHost<any>,
	),
};

const gearRef = (name: string, preset = false, group = '', phase = 0) => BulkGearSetRef.create({ name, preset, group, phase });
const talentRef = (name: string, preset = true) => BulkTalentRef.create({ name, preset });
const rotationRef = (name: string, preset = true) => BulkRotationRef.create({ name, preset });
const settingsRef = (name: string, preset = true) => BulkSettingsRef.create({ name, preset });

type BundleRefs = Partial<Pick<BulkBuildBundle, 'gearSet' | 'talents' | 'rotation' | 'settings'>>;

const bundle = (refs: BundleRefs, checked = true) => BulkBuildBundle.create({ ...refs, checked });

const FURY_REFS: BundleRefs = {
	gearSet: gearRef('Pre-BiS', true, 'Fury'),
	talents: talentRef('Fury'),
	rotation: rotationRef('Fury APL'),
	settings: settingsRef('Pre-BiS - Fury'),
};
const FURY = bundle(FURY_REFS);
const ARMS = bundle({
	gearSet: gearRef('Pre-BiS', true, 'Arms'),
	talents: talentRef('Arms'),
	rotation: rotationRef('Arms APL'),
	settings: settingsRef('Pre-BiS - Arms'),
});
const FURY_LABEL = 'Pre-BiS (Fury) · Fury · Fury APL · Pre-BiS - Fury';

const storedOf = (player: ReturnType<typeof makeBulkPlayer>) =>
	bulkState(player).bundles.map(stored => [stored.talents?.name ?? '', stored.settings?.name ?? '', stored.checked]);

describe('bundle pickers and labels', () => {
	it('offers Current first in each picker, then the presets, then the saved entries, a grouped preset gear set named with its group', () => {
		const options = bundleOptions(PARTS);

		expect(options.gearSets.map(option => [option.ref.name, option.ref.preset, option.ref.group ?? '', option.label])).toEqual([
			['', false, '', 'Current gear'],
			['Pre-BiS', true, 'Fury', 'Pre-BiS (Fury)'],
			['Pre-BiS', true, 'Arms', 'Pre-BiS (Arms)'],
			['Live copy', false, '', 'Live copy'],
			['Raid', false, '', 'Raid'],
		]);
		expect(options.talents.map(option => [option.ref.name, option.ref.preset, option.label])).toEqual([
			['', false, 'Current talents'],
			['Fury', true, 'Fury'],
			['Arms', true, 'Arms'],
			['Live', true, 'Live'],
			['Mine', false, 'Mine'],
		]);
		expect(options.rotations.map(option => [option.ref.name, option.ref.preset, option.label])).toEqual([
			['', false, 'Current rotation'],
			['Fury APL', true, 'Fury APL'],
			['Arms APL', true, 'Arms APL'],
			['Live list', false, 'Live list'],
		]);
		expect(options.settings.map(option => [option.ref.name, option.ref.preset, option.label])).toEqual([
			['', false, 'Current settings'],
			['Pre-BiS - Fury', true, 'Pre-BiS - Fury'],
			['Pre-BiS - Arms', true, 'Pre-BiS - Arms'],
			['Live settings', false, 'Live settings'],
		]);
	});

	it('names a bundle from its four parts, a current part reading as current', () => {
		expect(bulkBundleList(CURRENT, PARTS, [FURY, bundle({ gearSet: gearRef('Raid') }), bundle({})], true).map(row => row.label)).toEqual([
			'Pre-BiS (Fury) · Fury · Fury APL · Pre-BiS - Fury',
			'Raid · Current talents · Current rotation · Current settings',
			'Current gear · Current talents · Current rotation · Current settings',
		]);
	});

	it('labels a named bundle by its name, keeps its four parts, and names it for a later bundle with the same parts', () => {
		const rows = bulkBundleList(CURRENT, PARTS, [{ ...FURY, name: 'Fury raid' }, FURY], true);

		expect(rows.map(row => [row.label, row.duplicateOf])).toEqual([
			['Fury raid', null],
			[FURY_LABEL, 'Fury raid'],
		]);
		expect(rows[0].parts).toEqual({ gear: 'Pre-BiS (Fury)', talents: 'Fury', rotation: 'Fury APL', settings: 'Pre-BiS - Fury' });
		expect(bulkBundleRuns(CURRENT, PARTS, [{ ...FURY, name: 'Fury raid' }, ARMS], true).map(run => run.name)).toEqual(['', 'Fury raid', '']);
	});
});

describe('bundle names', () => {
	it('takes the Current bundle’s label, every other bundle’s label, broken ones included, and every other stored bundle’s name', () => {
		const broken = bundle({ ...FURY_REFS, talents: talentRef('Gone') });
		const bundles = [{ ...FURY, name: 'Fury raid' }, ARMS, { ...broken, name: 'Hidden' }, broken];
		const rows = bulkBundleList(CURRENT, PARTS, bundles, true);
		const armsLabel = 'Pre-BiS (Arms) · Arms · Arms APL · Pre-BiS - Arms';
		const brokenLabel = 'Pre-BiS (Fury) · Gone · Fury APL · Pre-BiS - Fury';

		expect(rows.map(row => row.index)).toEqual([0, 1, 2, 3]);
		expect(new Set(takenBundleLabels(rows, bundles, null))).toEqual(new Set(['Current bundle', 'Fury raid', armsLabel, 'Hidden', brokenLabel]));
		// Editing a bundle leaves its own label and name out.
		expect(new Set(takenBundleLabels(rows, bundles, 0))).toEqual(new Set(['Current bundle', armsLabel, 'Hidden', brokenLabel]));
	});

	it('finds a name taken trimmed and whatever the case, and an empty one never', () => {
		const taken = ['Current bundle', 'Fury raid'];

		expect(bundleNameTaken('  fury RAID ', taken)).toBe(true);
		expect(bundleNameTaken('current bundle', taken)).toBe(true);
		expect(bundleNameTaken('Fury raid 2', taken)).toBe(false);
		expect(bundleNameTaken('   ', [...taken, ''])).toBe(false);
	});
});

describe('stored bundles', () => {
	it('adds a bundle checked at the end and stores it so it loads back', () => {
		const player = makeBulkPlayer();
		const { settings } = bulkState(player).v;

		addBulkBundle(player, bundle(FURY_REFS, false));
		addBulkBundle(player, ARMS);

		expect(storedOf(player)).toEqual([
			['Fury', 'Pre-BiS - Fury', true],
			['Arms', 'Pre-BiS - Arms', true],
		]);
		expect(loadStoredBulkBundles(player)!.bundles).toEqual(bulkState(player).bundles);
		expect(bulkState(player).v.settings).toBe(settings);

		addBulkBundle(player, { ...ARMS, name: 'Arms raid' });
		expect(loadStoredBulkBundles(player)!.bundles[2].name).toBe('Arms raid');
	});

	it('replaces a bundle in place, keeping its checked state, and removes one by its index', () => {
		const player = makeBulkPlayer();
		addBulkBundle(player, FURY);
		addBulkBundle(player, ARMS);
		setBulkBundleChecked(player, 0, false);

		replaceBulkBundle(player, 0, bundle({ ...FURY_REFS, settings: settingsRef('Pre-BiS - Arms') }));

		expect(storedOf(player)).toEqual([
			['Fury', 'Pre-BiS - Arms', false],
			['Arms', 'Pre-BiS - Arms', true],
		]);

		removeBulkBundle(player, 1);

		expect(storedOf(player)).toEqual([['Fury', 'Pre-BiS - Arms', false]]);
		expect(loadStoredBulkBundles(player)!.bundles).toEqual(bulkState(player).bundles);
	});

	it('stores the Current bundle unticked, and ticks it on fresh storage', () => {
		const player = makeBulkPlayer();

		expect(bulkState(player).currentBundleChecked).toBe(true);

		addBulkBundle(player, FURY);
		expect(loadStoredBulkBundles(player)!.currentUnchecked).toBe(false);

		setBulkCurrentBundleChecked(player, false);

		expect(bulkState(player).currentBundleChecked).toBe(false);
		expect(loadStoredBulkBundles(player)!.currentUnchecked).toBe(true);
		expect(loadStoredBulkBundles(player)!.bundles).toEqual([FURY]);
	});
});

describe('bulkBundleList', () => {
	it('flags the later of two bundles with the same parts, naming the earlier, and keeps its checked state', () => {
		const bundles = [bundle(FURY_REFS, false), FURY, ARMS, FURY, bundle(FURY_REFS, false)];

		expect(bulkBundleList(CURRENT, PARTS, bundles, true).map(row => [row.index, row.checked, row.duplicateOf])).toEqual([
			[0, false, null],
			[1, true, null],
			[2, true, null],
			[3, true, FURY_LABEL],
			[4, false, FURY_LABEL],
		]);
		expect(bulkBundleRuns(CURRENT, PARTS, bundles, true).map(run => run.index)).toEqual([-1, 1, 2]);
	});

	it('flags a bundle that sims the same as the ticked Current bundle, whatever its parts are named, and runs it while the Current bundle is unticked', () => {
		const twin = bundle({ gearSet: gearRef('Live copy'), talents: talentRef('Live'), settings: settingsRef('Live settings', false) });
		const arms = bundle({ gearSet: gearRef('Raid'), talents: talentRef('Arms') });

		expect(bulkBundleList(CURRENT, PARTS, [twin], true).map(row => row.duplicateOf)).toEqual(['Current bundle']);
		expect(bulkBundleRuns(CURRENT, PARTS, [twin], true).map(run => run.index)).toEqual([-1]);
		expect(bulkBundleList(CURRENT, PARTS, [twin, twin], false).map(row => row.duplicateOf)).toEqual([
			null,
			'Live copy · Live · Current rotation · Live settings',
		]);
		expect(bulkBundleRuns(CURRENT, PARTS, [twin, arms], false).map(run => run.index)).toEqual([0, 1]);
	});

	it('tells apart two bundles that differ only in their Settings entry', () => {
		const bundles = [FURY, bundle({ ...FURY_REFS, settings: settingsRef('Pre-BiS - Arms') })];

		expect(bulkBundleList(CURRENT, PARTS, bundles, true).map(row => row.duplicateOf)).toEqual([null, null]);
		expect(bulkBundleRuns(CURRENT, PARTS, bundles, true).map(run => run.index)).toEqual([-1, 0, 1]);
	});

	it('tells the rotations apart as picked: the current rotation and a saved one holding the same list are two bundles', () => {
		const bundles = [
			bundle({ gearSet: gearRef('Raid'), talents: talentRef('Fury') }),
			bundle({ gearSet: gearRef('Raid'), talents: talentRef('Fury'), rotation: rotationRef('Live list', false) }),
		];

		expect(bulkBundleList(CURRENT, PARTS, bundles, true).map(row => row.duplicateOf)).toEqual([null, null]);
		expect(bulkBundleRuns(CURRENT, PARTS, bundles, true).map(run => run.index)).toEqual([-1, 0, 1]);
	});
});

describe('bulkBundleRuns', () => {
	it('runs the Current bundle first, then each checked bundle that duplicates none, with its parts and build key', () => {
		const runs = bulkBundleRuns(CURRENT, PARTS, [FURY, bundle({ ...FURY_REFS }, false), bundle({ gearSet: gearRef('Raid') })], true);

		expect(runs.map(run => run.index)).toEqual([-1, 0, 2]);
		expect(runs[0]).toEqual({
			index: -1,
			name: '',
			gearSet: { name: '', gear: CURRENT.gear, bonusStats: CURRENT.bonusStats },
			talents: { name: '', talentsString: LIVE_TALENTS, isCurrent: true },
			rotation: { name: '', isCurrent: true, rotation: LIVE_ROTATION },
			settings: { name: '', isCurrent: true, settings: null },
			buildKey: runs[0].buildKey,
		});
		expect(runs[1]).toMatchObject({
			gearSet: { name: 'Pre-BiS (Fury)' },
			talents: { name: 'Fury', talentsString: FURY_TALENTS, isCurrent: false },
			rotation: { name: 'Fury APL', isCurrent: false, rotation: rotation('fury') },
			settings: { name: 'Pre-BiS - Fury', isCurrent: false, settings: PARTS.settings[0].settings },
		});
		expect(helmId(runs[1].gearSet.gear)).toBe(2);
		expect(runs[2]).toMatchObject({
			gearSet: { name: 'Raid' },
			talents: { isCurrent: true, talentsString: LIVE_TALENTS },
			rotation: { isCurrent: true, rotation: LIVE_ROTATION },
			settings: { isCurrent: true, settings: null },
			buildKey: runs[0].buildKey,
		});
		expect(helmId(runs[2].gearSet.gear)).toBe(4);
		expect(runs[1].buildKey).not.toBe(runs[0].buildKey);
	});

	it('leaves the unticked Current bundle out, and runs nothing when no other bundle is ticked', () => {
		expect(bulkBundleRuns(CURRENT, PARTS, [ARMS], false).map(run => run.index)).toEqual([0]);
		expect(bulkBundleRuns(CURRENT, PARTS, [{ ...ARMS, checked: false }], false)).toEqual([]);
	});

	it('gives bundles the same build key exactly when their talents, rotation and Settings picks are the same', () => {
		const runs = bulkBundleRuns(
			CURRENT,
			PARTS,
			[
				FURY,
				bundle({ ...FURY_REFS, gearSet: gearRef('Raid') }),
				bundle({ gearSet: gearRef('Raid') }),
				bundle({ ...FURY_REFS, settings: settingsRef('Pre-BiS - Arms') }),
				bundle({ gearSet: gearRef('Pre-BiS', true, 'Arms'), talents: talentRef('Live') }),
			],
			true,
		);
		const keys = runs.map(run => run.buildKey);

		expect(runs.map(run => run.index)).toEqual([-1, 0, 1, 2, 3, 4]);
		expect(keys[1]).toBe(keys[2]);
		expect(keys[0]).toBe(keys[3]);
		expect(new Set([keys[0], keys[1], keys[4], keys[5]]).size).toBe(4);
	});
});

// Each part's entries with one more saved one named "Gone", and a third group of the Pre-BiS preset.
const PARTS_WITH_GONE: BulkBundleParts = {
	unavailableGearSets: PARTS.unavailableGearSets,
	gearSets: [
		...PARTS.gearSets,
		{ ref: gearRef('Gone'), name: 'Gone', gear: compareGearSet(8), bonusStats: new Stats() },
		{ ref: gearRef('Pre-BiS', true, 'Prot'), name: 'Pre-BiS', gear: compareGearSet(9), bonusStats: new Stats() },
	],
	talents: [...PARTS.talents, { ref: talentRef('Gone', false), name: 'Gone', talentsString: '1' }],
	rotations: [...PARTS.rotations, { ref: rotationRef('Gone', false), name: 'Gone', rotation: rotation('gone') }],
	settings: [
		...PARTS.settings,
		{ ref: settingsRef('Gone', false), name: 'Gone', settings: SavedSettings.create({ healingModel: HealingModel.create({ hps: 1 }) }) },
	],
};

describe('broken bundles', () => {
	it.each<[string, BundleRefs, MissingPart]>([
		['saved gear set', { gearSet: gearRef('Gone') }, { part: 'gearSet', ref: gearRef('Gone'), kind: 'missing' }],
		['saved talents', { talents: talentRef('Gone', false) }, { part: 'talents', ref: talentRef('Gone', false), kind: 'missing' }],
		['saved rotation', { rotation: rotationRef('Gone', false) }, { part: 'rotation', ref: rotationRef('Gone', false), kind: 'missing' }],
		['saved settings', { settings: settingsRef('Gone', false) }, { part: 'settings', ref: settingsRef('Gone', false), kind: 'missing' }],
		['renamed preset talents', { talents: talentRef('Old fury') }, { part: 'talents', ref: talentRef('Old fury'), kind: 'missing' }],
		['gated gear preset', { gearSet: gearRef('Pre-BiS', true, 'Prot') }, { part: 'gearSet', ref: gearRef('Pre-BiS', true, 'Prot'), kind: 'unavailable' }],
	])('lists a bundle with a %s in its place, with the part, and does not run it', (_, refs, missing) => {
		const stored = [FURY, bundle({ ...FURY_REFS, ...refs }), ARMS];
		const rows = bulkBundleList(CURRENT, PARTS, stored, true);
		expect(rows.map(row => [row.index, row.missing])).toEqual([
			[0, []],
			[1, [missing]],
			[2, []],
		]);
		expect(rows[1].checked).toBe(true);
		expect(bulkBundleRuns(CURRENT, PARTS, stored, true).map(run => run.index)).toEqual([-1, 0, 2]);
	});

	it('runs a bundle again once its saved part is back under that name', () => {
		const stored = [FURY, bundle({ ...FURY_REFS, talents: talentRef('Gone', false) })];
		expect(bulkBundleRuns(CURRENT, PARTS_WITH_GONE, stored, true).map(run => run.index)).toEqual([-1, 0, 1]);
	});

	it('labels a broken bundle with the missing names, and keeps it out of the duplicate check', () => {
		const broken = bundle({ ...FURY_REFS, talents: talentRef('Gone', false) });
		expect(bulkBundleList(CURRENT, PARTS, [broken, broken, FURY], true).map(row => [row.label, row.duplicateOf])).toEqual([
			['Pre-BiS (Fury) · Gone · Fury APL · Pre-BiS - Fury', null],
			['Pre-BiS (Fury) · Gone · Fury APL · Pre-BiS - Fury', null],
			[FURY_LABEL, null],
		]);
	});

	it('repairs every bundle missing the same ref, keeping names and ticks, and leaves others alone', () => {
		const player = makeBulkPlayer();
		const gone = talentRef('Gone', false);
		addBulkBundle(player, bundle({ ...FURY_REFS, talents: gone }));
		addBulkBundle(player, { ...bundle({ ...FURY_REFS, talents: gone }), name: 'Orc' });
		setBulkBundleChecked(player, 1, false);
		addBulkBundle(player, bundle({ ...FURY_REFS, talents: talentRef('Other gone', false) }));
		repairBulkBundles(player, [{ part: 'talents', from: gone, to: talentRef('Mine', false) }]);
		expect(storedOf(player)).toEqual([
			['Mine', 'Pre-BiS - Fury', true],
			['Mine', 'Pre-BiS - Fury', false],
			['Other gone', 'Pre-BiS - Fury', true],
		]);
		expect(bulkState(player).bundles[1].name).toBe('Orc');
		expect(loadStoredBulkBundles(player)!.bundles).toEqual(bulkState(player).bundles);
	});

	it('writes nothing when no bundle is missing the ref', () => {
		const player = makeBulkPlayer();
		addBulkBundle(player, FURY);
		const setItem = vi.spyOn(player.sim.env.storage, 'setItem');
		repairBulkBundles(player, [{ part: 'talents', from: talentRef('Gone', false), to: talentRef('Mine', false) }]);
		expect(setItem).not.toHaveBeenCalled();
	});

	it('counts the other rows missing a ref, never an unavailable one', () => {
		const gone = talentRef('Gone', false);
		const prot = gearRef('Pre-BiS', true, 'Prot');
		const rows = bulkBundleList(
			CURRENT,
			PARTS,
			[
				bundle({ ...FURY_REFS, talents: gone }),
				bundle({ ...FURY_REFS, talents: gone, settings: settingsRef('Pre-BiS - Arms') }),
				bundle({ ...FURY_REFS, gearSet: prot }),
			],
			true,
		);
		expect(countMissing(rows, 'talents', gone, 0)).toBe(1);
		expect(countMissing(rows, 'talents', gone, null)).toBe(2);
		expect(countMissing(rows, 'gearSet', prot, null)).toBe(0);
	});

	it('keeps the group of a gear ref when picks become stored refs', () => {
		const picks = {
			gearSet: gearRef('Pre-BiS', true, 'Fury'),
			talents: talentRef('Fury'),
			rotation: rotationRef('Fury APL'),
			settings: settingsRef('Pre-BiS - Fury'),
		};

		expect(bundleRefs(picks).gearSet).toEqual(gearRef('Pre-BiS', true, 'Fury'));
	});

	it('words a bundle problem: danger and fixable when a part is missing, muted when parts are only unavailable', () => {
		const talents: MissingPart = { part: 'talents', ref: talentRef('Gone', false), kind: 'missing' };
		const gear: MissingPart = { part: 'gearSet', ref: gearRef('Pre-BiS', true, 'Prot'), kind: 'unavailable' };

		expect(bundleProblem({ missing: [] })).toBeUndefined();
		expect(bundleProblem({ missing: [talents] })).toEqual({ text: 'Missing: Talents "Gone"', tone: 'danger', fixable: true });
		expect(bundleProblem({ missing: [gear, talents] })).toEqual({
			text: 'Missing: Talents "Gone". Not available right now: Gear set "Pre-BiS (Prot)"',
			tone: 'danger',
			fixable: true,
		});
		expect(bundleProblem({ missing: [gear] })).toEqual({ text: 'Not available right now: Gear set "Pre-BiS (Prot)"', tone: 'muted', fixable: false });
	});
});

// TBC reuses a preset's name and group across phases: "BIS" in the Fury group is one preset per phase.
describe('gear presets across phases', () => {
	const PHASED_PARTS: BulkBundleParts = {
		...PARTS,
		...bulkGearSets(
			[
				{ name: 'BIS', gear: spec(11), group: 'Fury', phase: 1 },
				{ name: 'BIS', gear: spec(13), group: 'Fury', phase: 3 },
				{ name: 'Preraid', gear: spec(10), group: 'Fury', phase: 1 },
				{ name: 'Heroic', gear: spec(14), group: 'Fury', phase: 1 },
				{ name: 'Heroic', gear: spec(12), group: 'Fury', phase: 2, enableWhen: () => false },
			],
			[],
			gearPlayer(),
		),
	};
	const runGear = (gearSet: BulkGearSetRef) => bulkBundleRuns(CURRENT, PHASED_PARTS, [bundle({ gearSet })], false).map(run => helmId(run.gearSet.gear));
	const missingOf = (gearSet: BulkGearSetRef) => bulkBundleList(CURRENT, PHASED_PARTS, [bundle({ gearSet })], false)[0].missing;

	it('keeps two presets of one name and group in two phases apart, each named with its phase', () => {
		expect(bundleOptions(PHASED_PARTS).gearSets.map(option => [option.ref.phase ?? 0, option.label])).toEqual([
			[0, 'Current gear'],
			[1, 'BIS (Fury, Phase 1)'],
			[3, 'BIS (Fury, Phase 3)'],
			[1, 'Preraid (Fury, Phase 1)'],
			[1, 'Heroic (Fury, Phase 1)'],
		]);
		expect(runGear(gearRef('BIS', true, 'Fury', 3))).toEqual([13]);
		expect(runGear(gearRef('BIS', true, 'Fury', 1))).toEqual([11]);
		const picks = {
			gearSet: gearRef('BIS', true, 'Fury', 3),
			talents: talentRef('Fury'),
			rotation: rotationRef('Fury APL'),
			settings: settingsRef('Fury'),
		};
		expect(bundleRefs(picks).gearSet).toEqual(gearRef('BIS', true, 'Fury', 3));
	});

	it('loads a ref stored without a phase as the one preset of its name and group', () => {
		expect(runGear(gearRef('Preraid', true, 'Fury'))).toEqual([10]);
		expect(missingOf(gearRef('Preraid', true, 'Fury'))).toEqual([]);
	});

	it('finds a ref stored without a phase missing when two phases hold its name and group, a gated one included', () => {
		for (const name of ['BIS', 'Heroic']) {
			expect(missingOf(gearRef(name, true, 'Fury'))).toEqual([{ part: 'gearSet', ref: gearRef(name, true, 'Fury'), kind: 'missing' }]);
			expect(runGear(gearRef(name, true, 'Fury'))).toEqual([]);
		}
	});

	it('names a gated preset of another phase as unavailable, not missing', () => {
		expect(missingOf(gearRef('Heroic', true, 'Fury', 2))).toEqual([{ part: 'gearSet', ref: gearRef('Heroic', true, 'Fury', 2), kind: 'unavailable' }]);
	});
});
