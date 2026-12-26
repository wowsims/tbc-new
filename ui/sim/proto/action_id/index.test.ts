import { OtherAction } from '@generated/proto/common';
import { loadRealDatabase } from '@testing/sim/real_database';
import { beforeAll, describe, expect, it } from 'vitest';

import { ActionId, petNameToSummonSpell } from './index';

beforeAll(() => loadRealDatabase());

describe('withoutRank', () => {
	it('drops the rank from the id and its name, and keeps the tag', async () => {
		const ranked = await ActionId.fromSpellId(27070, 0, 1).fill();
		expect(ranked.hasRank).toBe(true);

		const unranked = ranked.withoutRank();
		expect(unranked.hasRank).toBe(false);
		expect(unranked.name).toBe(ranked.nameWithoutRank);
		expect(unranked.name).not.toContain('Rank');
		expect(unranked.baseName).toBe('Fireball');
		expect(unranked.equals(ranked)).toBe(true);
	});
});

describe('the tag of a consumable', () => {
	it.each([
		['Adamantite Weightstone (Main Hand)', 28421, 1],
		['Adamantite Weightstone (Off Hand)', 28421, 2],
		['Demonic Rune (Self)', 12662, 1],
		['Demonic Rune', 12662, 0],
	])('reads %s', async (name, itemId, tag) => {
		expect((await ActionId.fromItemId(itemId, tag).fill()).name).toBe(name);
	});
});

describe('isAddAttack', () => {
	it('is the melee attack of a spawned add only', () => {
		expect(ActionId.fromOtherId(OtherAction.OtherActionAttack, 99998).isAddAttack).toBe(true);
		expect(ActionId.fromOtherId(OtherAction.OtherActionAttack, 99999).isAddAttack).toBe(false);
		expect(ActionId.fromSpellId(1, 0, 99998).isAddAttack).toBe(false);
	});
});

describe('petNameToSummonSpell', () => {
	it.each([
		[2062, 'Greater Earth Elemental'],
		[2894, 'Greater Fire Elemental'],
		[34433, 'Shadowfiend'],
		[33831, 'Treant'],
		[31687, 'Water Elemental'],
	])('holds the name spell %i fills in, for the %s it summons', async (spellId, pet) => {
		expect((await ActionId.fromSpellId(spellId).fill()).baseName).toBe(petNameToSummonSpell[pet]);
	});
});
