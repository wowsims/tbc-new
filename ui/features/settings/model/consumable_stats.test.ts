import { MobType } from '@generated/proto/common';
import i18n from '@i18n/config';
import { loadRealDatabase } from '@testing/sim/real_database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../../assets/locales/en/translation.json';
import { consumableStats } from './consumable_stats';

beforeAll(async () => {
	await loadRealDatabase();
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

// The stats as one line, each inactive one in brackets.
const text = (value: unknown, mobType?: MobType) =>
	consumableStats(value, { mobType })
		?.map(part => (part.active ? part.text : `[${part.text}]`))
		.join(', ');

describe('consumableStats', () => {
	it.each([
		['its stats and ratings', 22831, '+35 Agility, +20 Melee Crit'],
		['what it takes away', 31679, '-10 Stamina, +90 Attack Power'],
		['a percent the database holds as a rating', 22839, '+120 Spell Damage, +2% Spell Crit'],
		['a resistance by its short name', 9088, '+10 Shadow Res'],
		['equal spell damage and healing as one', 28103, '+24 Damage & Healing, +24 Spell Crit'],
		['five equal attributes and resistances as one each', 33208, '+18 All Stats, +35 All Res'],
		['its stats before what it restores', 13442, '+60 Strength, +45–75 Rage'],
		['what it takes while it lasts, after what it restores', 31677, '+3200 Mana over 24 sec, -50 Healing Power, -25 Spell Damage'],
		['equal attributes it takes as one', 31676, '+3200 Health over 24 sec, -15 All Stats'],
	])('names %s', (_, id, expected) => {
		expect(text(id)).toBe(expected);
	});

	it('names what a stone or an oil gives through the enchant it puts on the weapon', () => {
		expect(text(23529)).toBe('+14 Melee Crit, +12 Weapon Damage');
		expect(text(20748)).toBe('+25 Healing Power, +12 MP5');
	});

	it('fades what it gives only against some mob types while the target is of another', () => {
		const ELIXIR_OF_DEMONSLAYING = 9224;
		expect(text(ELIXIR_OF_DEMONSLAYING, MobType.MobTypeUndead)).toBe('[+265 Attack Power]');
		expect(text(ELIXIR_OF_DEMONSLAYING, MobType.MobTypeDemon)).toBe('+265 Attack Power');
	});

	it("gives Consecrated Sharpening Stone the sim's 100 attack power", () => {
		expect(text(23122, MobType.MobTypeUndead)).toBe('+100 Attack Power');
	});

	it('names nothing for an id that is no consumable or one whose effect the database does not state', () => {
		const INSTANT_POISON = 21927;
		expect(text(0)).toBeUndefined();
		expect(text(INSTANT_POISON)).toBeUndefined();
	});
});
