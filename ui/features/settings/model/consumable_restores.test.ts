import i18n from '@i18n/config';
import type { Database } from '@sim/proto/database';
import { consumableRestores, DEMONIC_RUNE, DEMONIC_RUNE_COST } from '@sim/settings/consumable_restores';
import { readRepoFile } from '@testing/repo_file';
import { loadRealDatabase } from '@testing/sim/real_database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../../assets/locales/en/translation.json';
import { restoreText } from './consumable_restores';

let db: Database;
beforeAll(async () => {
	db = await loadRealDatabase();
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

const read = (id: number) => consumableRestores(db.getConsumable(id)!).map(restoreText);

// The amounts are the items' own, as their tooltips state them.
describe('consumableRestores', () => {
	it.each([
		['Super Mana Potion', 22832, ['+1800–3000 Mana']],
		['Super Rejuvenation Potion', 22850, ['+1650–2750 Mana', '+1650–2750 Health']],
		['Master Healthstone', 22105, ['+2496 Health']],
		['Wildvine Potion', 9144, ['+1–1500 Health', '+1–1500 Mana']],
	])('reads what a %s restores', (_, id, texts) => {
		expect(read(id)).toEqual(texts);
	});

	it('reads rage, which the rows hold in tenths', () => {
		expect(read(5631)).toEqual(['+20–40 Rage']);
		expect(read(13442)).toEqual(['+45–75 Rage']);
	});

	it('sums the ticks of what restores over time', () => {
		expect(read(31677)).toEqual(['+3200 Mana over 24 sec']);
	});

	it("gives Thistle Tea the 40 energy it has at level 70, not its row's 100", () => {
		expect(read(7676)).toEqual(['+40 Energy']);
	});

	// The amount is in no database, so the settings repeat it. This fails when the spell store's differs.
	it("reads a rune's health as a cost, the amount its spell deals to its user", () => {
		expect(read(DEMONIC_RUNE)).toEqual(['+900–1500 Mana', '−600–1000 Health']);

		const [, base, sides] = readRepoFile('sim/core/spelldata/spells_auto_gen.go').match(
			/SpellID: 16666, Index: 1, Type: dbcenums.E_SCHOOL_DAMAGE, BasePoints: (\d+), DieSides: (\d+)/,
		)!;
		expect(DEMONIC_RUNE_COST).toEqual({ min: Number(base) + 1, max: Number(base) + Number(sides) });
	});

	it('names nothing for a food that fills no bar the sim keeps', () => {
		expect(read(33874)).toEqual([]);
	});
});
