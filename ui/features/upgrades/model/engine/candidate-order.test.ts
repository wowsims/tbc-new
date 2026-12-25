import { describe, expect, it, vi } from 'vitest';

import { testItem } from '../../testing/db_pool';
import { orderCandidatesByEp } from './candidate-order';
import type { PoolEntry, SimSlotName } from './pool';
import { SIM_ORDER, type SimItemSpec } from './slots';

vi.mock('@sim/proto/database', () => ({
	Database: { getSync: () => ({ getItemById: testItem }) },
}));

const SYPHON_OF_THE_NATHREZIM_ONE_HANDER = 32262;
const EMERALD_RIPPER_ONE_HANDER = 28524;
const TALON_OF_AZSHARA_ONE_HANDER = 30082;
const CATACLYSMS_EDGE_TWO_HANDER = 30902;
const NEXUS_KEY_TWO_HANDER = 29988;

const weapon = (itemId: number): PoolEntry => ({
	itemId,
	name: `item ${itemId}`,
	slot: 'weapon',
	phase: 3,
	source: { kind: 'raid', zone: 'Black Temple' },
});

function wearing(worn: Partial<Record<SimSlotName, number>>): SimItemSpec[] {
	return SIM_ORDER.map(slot => {
		const id = worn[slot as SimSlotName];
		return id === undefined ? { gems: [] } : { id, gems: [] };
	});
}

function scores(table: Record<number, Partial<Record<SimSlotName, number>>>) {
	return (itemId: number, slot: SimSlotName) => table[itemId]?.[slot] ?? 0;
}

const order = (entries: PoolEntry[]) => entries.map(e => e.itemId);

describe('orderCandidatesByEp', () => {
	it('scores a candidate in the slot it would take, so off-hand weapon damage is priced at the off-hand value', () => {
		const itemEp = scores({
			[SYPHON_OF_THE_NATHREZIM_ONE_HANDER]: { mainhand: 100, offhand: 40 },
			[EMERALD_RIPPER_ONE_HANDER]: { mainhand: 50, offhand: 70 },
			[TALON_OF_AZSHARA_ONE_HANDER]: { mainhand: 110, offhand: 20 },
		});
		const equipment = wearing({ mainhand: SYPHON_OF_THE_NATHREZIM_ONE_HANDER, offhand: SYPHON_OF_THE_NATHREZIM_ONE_HANDER });
		const ordered = orderCandidatesByEp([weapon(TALON_OF_AZSHARA_ONE_HANDER), weapon(EMERALD_RIPPER_ONE_HANDER)], equipment, itemEp, 'enh');
		expect(order(ordered)).toEqual([EMERALD_RIPPER_ONE_HANDER, TALON_OF_AZSHARA_ONE_HANDER]);
	});

	it('prices a two-hander against the worn main hand and the worn off hand it would remove', () => {
		const itemEp = scores({
			[SYPHON_OF_THE_NATHREZIM_ONE_HANDER]: { mainhand: 100, offhand: 40 },
			[CATACLYSMS_EDGE_TWO_HANDER]: { mainhand: 130 },
			[EMERALD_RIPPER_ONE_HANDER]: { mainhand: 95, offhand: 35 },
		});
		const equipment = wearing({ mainhand: SYPHON_OF_THE_NATHREZIM_ONE_HANDER, offhand: SYPHON_OF_THE_NATHREZIM_ONE_HANDER });
		const ordered = orderCandidatesByEp([weapon(CATACLYSMS_EDGE_TWO_HANDER), weapon(EMERALD_RIPPER_ONE_HANDER)], equipment, itemEp, 'enh');
		expect(order(ordered)).toEqual([EMERALD_RIPPER_ONE_HANDER, CATACLYSMS_EDGE_TWO_HANDER]);
	});

	it('compares a two-hander with the main hand alone when the off hand is empty', () => {
		const itemEp = scores({
			[NEXUS_KEY_TWO_HANDER]: { mainhand: 100 },
			[CATACLYSMS_EDGE_TWO_HANDER]: { mainhand: 130 },
			[EMERALD_RIPPER_ONE_HANDER]: { mainhand: 125 },
		});
		const equipment = wearing({ mainhand: NEXUS_KEY_TWO_HANDER });
		const ordered = orderCandidatesByEp([weapon(EMERALD_RIPPER_ONE_HANDER), weapon(CATACLYSMS_EDGE_TWO_HANDER)], equipment, itemEp, 'ret');
		expect(order(ordered)).toEqual([CATACLYSMS_EDGE_TWO_HANDER, EMERALD_RIPPER_ONE_HANDER]);
	});

	it("scores the worn item with its random suffix, so a suffix's stats count against a candidate", () => {
		const RAVAGERS_BRACERS = 30687;
		const BLADESPIRE_WARBANDS = 28795;
		const CRYSTALFORGE_HELM = 30131;
		const OF_THE_BEAST = -41;
		const others = scores({ [BLADESPIRE_WARBANDS]: { wrist: 50 }, [CRYSTALFORGE_HELM]: { head: 20 } });
		const itemEp = (itemId: number, slot: SimSlotName, randomSuffix?: number) =>
			itemId !== RAVAGERS_BRACERS ? others(itemId, slot) : randomSuffix === OF_THE_BEAST ? 60 : 10;
		const equipment = wearing({});
		equipment[SIM_ORDER.indexOf('wrist')] = { id: RAVAGERS_BRACERS, randomSuffix: OF_THE_BEAST, gems: [] };
		const entry = (itemId: number, slot: PoolEntry['slot']): PoolEntry => ({ ...weapon(itemId), slot });
		const ordered = orderCandidatesByEp([entry(BLADESPIRE_WARBANDS, 'wrist'), entry(CRYSTALFORGE_HELM, 'head')], equipment, itemEp, 'ret');
		expect(order(ordered)).toEqual([CRYSTALFORGE_HELM, BLADESPIRE_WARBANDS]);
	});

	it('scores a random-suffix candidate with the suffix it carries, as the gear picker scores it with its best one', () => {
		const RAVAGERS_BRACERS = 30687;
		const CRYSTALFORGE_HELM = 30131;
		const OF_THE_TIGER = -14;
		const others = scores({ [CRYSTALFORGE_HELM]: { head: 20 } });
		const itemEp = (itemId: number, slot: SimSlotName, randomSuffix?: number) =>
			itemId !== RAVAGERS_BRACERS ? others(itemId, slot) : randomSuffix === OF_THE_TIGER ? 30 : 5;
		const entry = (itemId: number, slot: PoolEntry['slot'], randomSuffix?: number): PoolEntry => ({
			...weapon(itemId),
			slot,
			...(randomSuffix !== undefined ? { randomSuffix } : {}),
		});
		const ordered = orderCandidatesByEp([entry(CRYSTALFORGE_HELM, 'head'), entry(RAVAGERS_BRACERS, 'wrist', OF_THE_TIGER)], wearing({}), itemEp, 'ret');
		expect(order(ordered)).toEqual([RAVAGERS_BRACERS, CRYSTALFORGE_HELM]);
	});
});
