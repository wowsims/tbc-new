import { VersusEffect, VersusEffectKind } from '@generated/proto/api';
import { MobType, Stat, Target } from '@generated/proto/common';
import { UIItem } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../../assets/locales/en/translation.json';
import { itemVersusChips, mobTypeState, namesVersus, versusEffectFactor } from './versus_state';

const target = (mobType: MobType) => Target.create({ mobType });

describe('mobTypeState', () => {
	it('is on, partial or off by how many targets are of the mob type', () => {
		const targets = [target(MobType.MobTypeUndead), target(MobType.MobTypeDemon)];

		expect(mobTypeState(MobType.MobTypeUndead, [target(MobType.MobTypeUndead)])).toEqual({ state: 'on', matched: 1, total: 1 });
		expect(mobTypeState(MobType.MobTypeUndead, targets)).toEqual({ state: 'partial', matched: 1, total: 2 });
		expect(mobTypeState(MobType.MobTypeBeast, targets)).toEqual({ state: 'off', matched: 0, total: 2 });
	});

	it('never matches a target of unknown mob type, and reads an encounter with no targets as off', () => {
		expect(mobTypeState(MobType.MobTypeUnknown, [target(MobType.MobTypeUnknown)])).toEqual({ state: 'off', matched: 0, total: 1 });
		expect(mobTypeState(MobType.MobTypeUndead, [])).toEqual({ state: 'off', matched: 0, total: 0 });
	});
});

describe('itemVersusChips', () => {
	it('gives one chip per mob type the item names, and none for an item that names none', () => {
		const item = UIItem.create({ mobTypes: [MobType.MobTypeDemon, MobType.MobTypeUndead] });

		expect(namesVersus(item)).toBe(true);
		expect(itemVersusChips(item, [target(MobType.MobTypeUndead)])).toEqual([
			{ kind: 'mobType', value: MobType.MobTypeDemon, state: 'off', matched: 0, total: 1 },
			{ kind: 'mobType', value: MobType.MobTypeUndead, state: 'on', matched: 1, total: 1 },
		]);
		expect(namesVersus(UIItem.create({}))).toBe(false);
	});
});

describe('versusEffectFactor', () => {
	beforeAll(() => i18n.addResourceBundle('en', 'translation', english, true, true));
	afterAll(() => i18n.removeResourceBundle('en', 'translation'));

	it('words every kind of effect the sim reports with a key of its own', () => {
		const texts = Object.values(VersusEffectKind)
			.filter((kind): kind is VersusEffectKind => typeof kind === 'number')
			.map(kind => versusEffectFactor(VersusEffect.create({ kind, multiplier: 2, amount: 5 })));

		expect(new Set(texts).size).toBe(texts.length);
		for (const text of texts) expect(text).not.toMatch(/sidebar\./);
	});

	it('lists the stats of a proc buff and the factor of a multiplier', () => {
		expect(versusEffectFactor(VersusEffect.create({ kind: VersusEffectKind.VersusEffectKindStats, stats: { [Stat.StatAttackPower]: 200 } }))).toBe(
			'+200 Attack Power while active',
		);
		expect(versusEffectFactor(VersusEffect.create({ kind: VersusEffectKind.VersusEffectKindDamage, multiplier: 1.054 }))).toBe('×1.05 damage');
		expect(versusEffectFactor(VersusEffect.create({ kind: VersusEffectKind.VersusEffectKindProcOnly }))).toBe('Procs only against these');
	});
});
