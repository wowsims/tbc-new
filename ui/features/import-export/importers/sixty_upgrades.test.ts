import { ItemType, Spec } from '@generated/proto/common';
import { PlayerSpecs } from '@sim/player/specs';
import { playerTalentStringToProto } from '@sim/talents/factory';
import { fakeHost } from '@testing/sim/fake_host';
import { describe, expect, it, vi } from 'vitest';

import { finishIndividualImport } from './finish_individual_import';
import { SIXTY_UPGRADES_IMPORTER } from './sixty_upgrades';

vi.mock('./finish_individual_import', () => ({ finishIndividualImport: vi.fn() }));

// The talent spell IDs of the export in issue #427.
const SPELL_IDS = [
	16689, 16931, 16938, 16941, 16944, 16949, 16961, 16968, 16975, 16979, 24866, 24894, 17007, 17061, 17073, 16835, 16864, 17107, 16857, 33856, 33869, 33917,
	34300,
];

describe('SIXTY_UPGRADES_IMPORTER talents', () => {
	it.each([
		[16961, 2],
		[16958, 1],
	])('reads Primal Fury spell %i as rank %i', async (primalFurySpellId, rank) => {
		const talents = SPELL_IDS.map(spellId => ({ spellId: spellId == 16961 ? primalFurySpellId : spellId }));
		const data = JSON.stringify({ character: { gameClass: 'DRUID', race: 'NIGHTELF' }, talents, items: [] });

		await SIXTY_UPGRADES_IMPORTER.onImport(fakeHost({}), data);

		const talentsStr = vi.mocked(finishIndividualImport).mock.lastCall![1].talentsStr!;
		expect(playerTalentStringToProto(PlayerSpecs.fromProto(Spec.SpecFeralCatDruid), talentsStr).primalFury).toBe(rank);
	});
});

describe('SIXTY_UPGRADES_IMPORTER enchants', () => {
	it('keeps an item whose enchant the sim does not know, without the enchant', async () => {
		const host = fakeHost({ sim: { db: { getItemById: () => ({ type: ItemType.ItemTypeHead }), getEnchants: () => [{ effectId: 3002 }] } } });
		const items = [
			{ id: 29011, enchant: { id: 9999 }, gems: [{ id: 24027 }] },
			{ id: 29012, enchant: { id: 3002 } },
		];

		await SIXTY_UPGRADES_IMPORTER.onImport(host, JSON.stringify({ character: { gameClass: 'WARRIOR', race: 'HUMAN' }, items }));

		const imported = vi.mocked(finishIndividualImport).mock.lastCall![1];
		expect(imported.equipmentSpec!.items).toMatchObject([
			{ id: 29011, enchant: 0, gems: [24027] },
			{ id: 29012, enchant: 3002 },
		]);
		expect(imported.missingEnchants).toEqual([9999]);
	});
});
