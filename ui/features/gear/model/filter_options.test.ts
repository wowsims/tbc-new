import { ItemRandomSuffix, MobType, Stat } from '@generated/proto/common';
import { UIItem } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { filterOptionsOf } from './filter_options';

const SUFFIX = ItemRandomSuffix.create({
	id: 100,
	stats: Object.assign(new Array<number>(Stat.StatAgility + 1).fill(0), { [Stat.StatAgility]: 10 }),
});

describe('filterOptionsOf', () => {
	it('offers each stat an item, one of its effects or a suffix it can roll carries, once and sorted', () => {
		const items = [
			UIItem.create({ id: 1, scalingOptions: { 0: { stats: { [Stat.StatStamina]: 8, [Stat.StatStrength]: 0 } } }, effectStats: [Stat.StatSpellDamage] }),
			UIItem.create({ id: 2, effectStats: [Stat.StatStamina], randomSuffixOptions: [100] }),
		];
		expect(filterOptionsOf(items, id => (id === 100 ? SUFFIX : undefined)).itemStats).toEqual([Stat.StatAgility, Stat.StatStamina, Stat.StatSpellDamage]);
	});

	it('offers each mob type an item has a bonus against, once and sorted', () => {
		const items = [
			UIItem.create({ id: 1, mobTypes: [MobType.MobTypeUndead, MobType.MobTypeDemon] }),
			UIItem.create({ id: 2, mobTypes: [MobType.MobTypeDemon] }),
		];
		expect(filterOptionsOf(items, () => undefined).mobTypes).toEqual([MobType.MobTypeDemon, MobType.MobTypeUndead]);
	});
});
