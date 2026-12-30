import { UIItem } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { dbPoolFor, RANKED_SPEC_IDS, TEST_DB, TEST_MISSING_IDS, TEST_PRESETS, testItem, testItemPhase } from '../testing/db_pool';
import { isHeroicFiveManDrop } from '../utils/item_sources';
import { isKaelTempLegendary } from './engine/kael-temp';
import type { SpecId } from './engine/types';
import { bisGearSetsFor, hasEffectRecord, type PresetGearSet, presetPhase, selectPool, twinIdsOf } from './pool_source';
import { effectiveExcludedSources, effectivePool, sourceKeysInPool } from './settings_pool';

const isHeroicFiveManOnly = (id: number): boolean => {
	const { sources } = testItem(id)!;
	return sources.length > 0 && sources.every(s => s.source.oneofKind === 'drop' && isHeroicFiveManDrop(s.source.drop));
};
const excludePoolOf = (spec: SpecId, phase: number) => dbPoolFor(spec, phase).filter(e => !isHeroicFiveManOnly(e.itemId));

const CELL_NAMES = RANKED_SPEC_IDS.flatMap(spec => [1, 2, 3, 4, 5].map(phase => `${spec}-p${phase}`));

describe('selectPool over db.json and the specs’ presets', () => {
	it('has presets for every ranked spec', () => {
		expect(Object.keys(TEST_PRESETS).sort()).toEqual([...RANKED_SPEC_IDS].sort());
	});

	it('gives every ranked spec a pool with BiS-tagged items at phases 1-5', () => {
		const lacking = CELL_NAMES.filter(name => {
			const [spec, phase] = name.split('-p') as [SpecId, string];
			return !dbPoolFor(spec, Number(phase)).some(e => e.bisTags?.includes('BiS'));
		});
		expect(lacking).toEqual([]);
	});

	it.each(CELL_NAMES)('%s: the default source ticks rank exactly the pool without heroic-only items', name => {
		const [spec, phase] = name.split('-p') as [SpecId, string];
		const pool = dbPoolFor(spec, Number(phase));
		const excluded = effectiveExcludedSources([], sourceKeysInPool(pool));
		const ranked = effectivePool(pool, { excludedSources: excluded, selectedGearSetItemIds: [], prune: false }).map(e => e.itemId);
		const exclude = excludePoolOf(spec, Number(phase)).map(e => e.itemId);
		expect(ranked.sort()).toEqual(exclude.sort());
	});

	it('keeps Magisters’ Terrace heroic epics such as 34472 Shard of Contempt without heroic-only items', () => {
		expect(excludePoolOf('feral', 5).some(e => e.itemId === 34472)).toBe(true);
	});

	it('drops 19019 Thunderfury: below item level 100 and no effect record in db.json', () => {
		expect(hasEffectRecord(testItem(19019)!, TEST_MISSING_IDS)).toBe(false);
		expect(dbPoolFor('ret', 5).some(e => e.itemId === 19019)).toBe(false);
	});

	it('leaves Kael’thas’s temporary legendaries out of every ranked spec’s pool', () => {
		const holding = RANKED_SPEC_IDS.filter(spec => dbPoolFor(spec, 5).some(e => isKaelTempLegendary(e.itemId)));
		expect(holding).toEqual([]);
	});

	it('keeps both Mark of the Champion items on their effect record', () => {
		const ids = new Set(dbPoolFor('ret', 5).map(e => e.itemId));
		expect([ids.has(23206), ids.has(23207)]).toEqual([true, true]);
	});

	it('offers each Sergeant’s cape and cloak once and keeps both Mark of the Champion items', () => {
		const pool = dbPoolFor('ret', 5);
		const count = (name: string) => pool.filter(e => e.name === name).length;
		expect([count("Sergeant's Heavy Cape"), count("Sergeant's Heavy Cloak"), count('Mark of the Champion')]).toEqual([1, 1, 2]);
	});

	it.each(CELL_NAMES)('%s offers no two items db.json describes the same but the id', name => {
		const [spec, phase] = name.split('-p') as [SpecId, string];
		const items = dbPoolFor(spec, Number(phase)).map(e => testItem(e.itemId)!);
		const twins = items.flatMap((a, i) =>
			items
				.slice(i + 1)
				.filter(b => b.name === a.name && UIItem.equals(a, { ...b, id: a.id }))
				.map(b => [a.id, b.id]),
		);
		expect(twins).toEqual([]);
	});

	it('maps each id db.json describes the same as another but the id to every id of the group, and leaves the Marks apart', () => {
		const twins = twinIdsOf(TEST_DB.items);
		expect([28377, 28380, 28378, 28379, 23206, 23207].map(id => twins.get(id))).toEqual([
			[28377, 28380],
			[28377, 28380],
			[28378, 28379],
			[28378, 28379],
			undefined,
			undefined,
		]);
	});

	describe('keeps the id the player wears, else one a preset holds, with the group’s tags', () => {
		const capes = [testItem(28378)!, testItem(28379)!];
		const cloaks = [testItem(28377)!, testItem(28380)!];
		const presets: PresetGearSet[] = [{ name: 'P1', phase: 1, itemIds: [28380] }];
		const kept = (items: UIItem[], wornIds: number[], sets: PresetGearSet[] = []) =>
			selectPool(items, () => true, sets, TEST_MISSING_IDS, 5, undefined, new Set(wornIds)).map(e => ({
				itemId: e.itemId,
				bisSets: e.bisSets,
				curatedSets: e.curatedSets,
			}));

		it('a worn 28379 over the lower 28378', () => {
			expect(kept(capes, [28379])).toEqual([{ itemId: 28379 }]);
		});

		it('with nothing worn, the preset’s 28380 over the lower 28377', () => {
			expect(kept(cloaks, [], presets)).toEqual([{ itemId: 28380, bisSets: ['P1'], curatedSets: ['P1'] }]);
		});

		it('a worn 28380 over the preset’s 28377, keeping the preset’s tags', () => {
			const lowInPreset: PresetGearSet[] = [{ name: 'P1', phase: 1, itemIds: [28377] }];
			expect(kept(cloaks, [28380], lowInPreset)).toEqual([{ itemId: 28380, bisSets: ['P1'], curatedSets: ['P1'] }]);
		});
	});
});

describe('presetPhase', () => {
	it('takes the declared phase, else the newest item phase, else none', () => {
		expect(presetPhase({ phase: 2, itemIds: [34472] }, testItemPhase)).toBe(2);
		expect(presetPhase({ itemIds: [28963, 34472] }, testItemPhase)).toBe(Math.max(testItemPhase(28963)!, testItemPhase(34472)!));
		expect(presetPhase({ itemIds: [] }, testItemPhase)).toBeUndefined();
	});

	it('reads warlock’s tier-named sets as phases 1-5', () => {
		const phases = Object.fromEntries(TEST_PRESETS.warlock!.map(p => [p.name, presetPhase(p, testItemPhase)]));
		expect(phases).toMatchObject({ T4: 1, T5: 2, T6: 3, "Zul'Aman": 4, 'Sunwell Plateau': 5 });
	});
});

describe('bisGearSetsFor', () => {
	it('takes every set of the newest preset phase at or below the phase, whatever its name', () => {
		const sets: PresetGearSet[] = [
			{ name: 'Pre-Raid', phase: 1, itemIds: [1] },
			{ name: 'P2', phase: 2, itemIds: [2] },
			{ name: 'P3', phase: 3, itemIds: [3] },
			{ name: 'P3 - Bulwark', phase: 3, itemIds: [4] },
			{ name: 'P3 Alt', phase: 3, itemIds: [5] },
			{ name: 'P4', phase: 4, itemIds: [6] },
		];
		expect(bisGearSetsFor(sets, 3, () => undefined)).toEqual({ phase: 3, gearSets: [sets[2], sets[3], sets[4]] });
		expect(bisGearSetsFor(sets, 1, () => undefined)).toEqual({ phase: 1, gearSets: [sets[0]] });
		expect(bisGearSetsFor(sets.slice(1), 1, () => undefined)).toBeUndefined();
	});

	it.each([
		['ret', 3, [28485]],
		['feral', 2, [30222, 30223, 30229, 30230, 30834]],
		['shadow', 2, [25295, 28245, 28555, 30832, 31166, 31199, 31201, 31225]],
	] as const)('%s p%i tags the items of its pre-raid and alternative sets', (spec, phase, ids) => {
		const tagged = new Set(
			dbPoolFor(spec, phase)
				.filter(e => e.bisTags?.includes('BiS'))
				.map(e => e.itemId),
		);
		expect(ids.filter(id => !tagged.has(id))).toEqual([]);
	});

	it('tags ret p3 from its P3 and Bulwark presets', () => {
		const pool = dbPoolFor('ret', 3);
		const tagged = pool.filter(e => e.bisTags?.includes('BiS'));
		expect(new Set(tagged.flatMap(e => e.bisSets ?? []))).toEqual(new Set(['P3', 'Bulwark']));
	});
});
