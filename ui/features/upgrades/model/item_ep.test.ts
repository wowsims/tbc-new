import { ItemSlot, PseudoStat, Stat } from '@generated/proto/common';
import { Stats } from '@sim/proto/stats';
import { describe, expect, it, vi } from 'vitest';

import { testItem } from '../testing/db_pool';
import { SIM_ORDER } from './engine/slots';
import { itemEpFor } from './item_ep';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const SYPHON_OF_THE_NATHREZIM = 32262;
const SYPHON_ATTACK_POWER = 50;
const SYPHON_DPS = (196 + 365) / 2 / 2.8;
const DRAGONSPINE_TROPHY = 28830;
const DRAGONSPINE_ATTACK_POWER = 40;
const RAVAGERS_BRACERS = 30687;
const OF_THE_BEAST = -41;

const pageItem = (id: number) => {
	const item = testItem(id);
	return item && { ...item, stats: Stats.fromMap(item.scalingOptions[0].stats).asProtoArray() };
};

describe('itemEpFor', () => {
	const itemEp = itemEpFor(
		Stats.fromMap(
			{ [Stat.StatAttackPower]: 1 },
			{ [PseudoStat.PseudoStatMainHandDps]: 8, [PseudoStat.PseudoStatOffHandDps]: 3, [PseudoStat.PseudoStatRangedDps]: 2 },
		),
		pageItem,
	);

	it("adds a weapon's damage per second at the weight of the slot it goes in", () => {
		expect(itemEp(SYPHON_OF_THE_NATHREZIM, 'mainhand')).toBeCloseTo(SYPHON_ATTACK_POWER + SYPHON_DPS * 8, 6);
		expect(itemEp(SYPHON_OF_THE_NATHREZIM, 'offhand')).toBeCloseTo(SYPHON_ATTACK_POWER + SYPHON_DPS * 3, 6);
	});

	it('gives an item with no weapon damage only its stats', () => {
		expect(itemEp(DRAGONSPINE_TROPHY, 'trinket1')).toBe(DRAGONSPINE_ATTACK_POWER);
	});

	it('scores an unknown item as 0', () => {
		expect(itemEp(999_999_999, 'mainhand')).toBe(0);
	});

	it('names the same slots as wowsims', () => {
		expect(SIM_ORDER.indexOf('mainhand')).toBe(ItemSlot.ItemSlotMainHand);
		expect(SIM_ORDER.indexOf('offhand')).toBe(ItemSlot.ItemSlotOffHand);
		expect(SIM_ORDER.indexOf('ranged')).toBe(ItemSlot.ItemSlotRanged);
	});

	it("scores a suffixed item with its suffix's stats", () => {
		const strengthEp = itemEpFor(Stats.fromMap({ [Stat.StatStrength]: 1 }));
		expect(strengthEp(RAVAGERS_BRACERS, 'wrist')).toBe(0);
		expect(strengthEp(RAVAGERS_BRACERS, 'wrist', OF_THE_BEAST)).toBe(Math.floor((5259 * 41) / 10000));
	});
});
