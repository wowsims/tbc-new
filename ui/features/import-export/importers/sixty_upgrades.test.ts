import { Spec } from '@generated/proto/common';
import { PlayerSpecs } from '@sim/player/specs';
import { playerTalentStringToProto } from '@sim/talents/factory';
import { fakeHost } from '@sim/testing';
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

		const talentsStr = vi.mocked(finishIndividualImport).mock.lastCall![1].talentsStr;
		expect(playerTalentStringToProto(PlayerSpecs.fromProto(Spec.SpecFeralCatDruid), talentsStr).primalFury).toBe(rank);
	});
});
