// The gear-planner hash is Wowhead's own format. Nothing about it is readable, so the test that
// means anything is a round trip: the *exporter* beside it carries an independent writer
// (`writeTalents`/`writeHash`), and every field the reader recovers has to come back out of what
// the writer put in.
import { WOWHEAD_DOMAIN } from '@sim/proto/wowhead';
import { fakeHost } from '@testing/sim/fake_host';
import { describe, expect, it, vi } from 'vitest';

import { createWowheadGearPlannerLink, type WowheadGearPlannerData } from '../exporters/wowhead_gear_planner';
import { finishIndividualImport } from './finish_individual_import';
import { parseWowheadGearLink, WOWHEAD_GEAR_PLANNER_IMPORTER } from './wowhead_gear_planner';

vi.mock('./finish_individual_import', () => ({ finishIndividualImport: vi.fn() }));

const link = (data: WowheadGearPlannerData, classId = 'warrior', raceId = 'human') =>
	`https://www.wowhead.com/${WOWHEAD_DOMAIN}/gear-planner/${classId}/${raceId}/${createWowheadGearPlannerLink(data)}`;

describe('parseWowheadGearLink', () => {
	it('recovers class and race from the path', () => {
		const parsed = parseWowheadGearLink(link({ level: 70, talents: '', items: [] }, 'death-knight', 'horde-blood-elf'));
		expect(parsed.classId).toBe('death-knight');
		expect(parsed.raceId).toBe('horde-blood-elf');
	});

	it('round-trips the three-tree talent string and the level', () => {
		const parsed = parseWowheadGearLink(link({ level: 70, talents: '05002001-0550000502-05032', items: [] }));
		expect(parsed.talentString).toBe('05002001-0550000502-05032');
		expect(parsed.level).toBe(70);
	});

	// An empty talent string writes three separators and nothing else, and must not come back as '---'.
	it('reads an empty talent string back as empty', () => {
		const parsed = parseWowheadGearLink(link({ level: 70, talents: '', items: [] }));
		expect(parsed.talentString).toBe('');
	});

	it('round-trips an item with an enchant, a random suffix and gems', () => {
		const parsed = parseWowheadGearLink(
			link({
				level: 70,
				talents: '05002001',
				items: [{ slotId: 1, itemId: 29011, enchantId: 28909, randomEnchantId: -5, gemItemIds: { 0: 24027, 1: 24061 } }],
			}),
		);
		expect(parsed.items).toEqual([{ slotId: 1, itemId: 29011, enchantId: 28909, randomEnchantId: -5, gemItemIds: [24027, 24061] }]);
	});

	it('round-trips a bare item, leaving the optional fields off', () => {
		const parsed = parseWowheadGearLink(link({ level: 70, talents: '05002001', items: [{ slotId: 16, itemId: 28773, gemItemIds: {} }] }));
		expect(parsed.items).toEqual([{ slotId: 16, itemId: 28773, enchantId: undefined, randomEnchantId: undefined, gemItemIds: [] }]);
	});

	// TBC has a ranged slot, which is slot id 18 and the last one the picker offers.
	it('round-trips a full seventeen-slot set, ranged included', () => {
		const items = Array.from({ length: 17 }, (_, index) => ({ slotId: index + 1, itemId: 28000 + index * 37, gemItemIds: {} }));
		const parsed = parseWowheadGearLink(link({ level: 70, talents: '05002001', items }));
		expect(parsed.items.map(item => [item.slotId, item.itemId])).toEqual(items.map(item => [item.slotId, item.itemId]));
	});

	it('rejects a link that is not a gear planner link', () => {
		expect(() => parseWowheadGearLink('https://www.wowhead.com/item=29011')).toThrow(/Invalid Wowhead Gear Planner URL/);
	});

	it('returns the class and race alone for a link with no hash', () => {
		const parsed = parseWowheadGearLink(`https://www.wowhead.com/${WOWHEAD_DOMAIN}/gear-planner/warrior/human`);
		expect(parsed.classId).toBe('warrior');
		expect(parsed.items).toEqual([]);
	});
});

describe('WOWHEAD_GEAR_PLANNER_IMPORTER', () => {
	it('keeps an item whose enchant the sim does not know, without the enchant', async () => {
		const host = fakeHost({
			sim: { db: { getItemById: () => ({}), enchantSpellIdToEnchant: (id: number) => (id === 28909 ? { effectId: 2982 } : undefined) } },
		});
		const items: WowheadGearPlannerData['items'] = [
			{ slotId: 1, itemId: 29011, enchantId: 9999, gemItemIds: { 0: 24027 } },
			{ slotId: 3, itemId: 29012, enchantId: 28909, gemItemIds: {} },
		];

		await WOWHEAD_GEAR_PLANNER_IMPORTER.onImport(host, link({ level: 70, talents: '', items }));

		const imported = vi.mocked(finishIndividualImport).mock.lastCall![1];
		expect(imported.equipmentSpec!.items).toMatchObject([
			{ id: 29011, enchant: 0, gems: [24027] },
			{ id: 29012, enchant: 2982 },
		]);
		expect(imported.missingEnchants).toEqual([9999]);
	});
});
