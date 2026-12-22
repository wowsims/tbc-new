import { loadRealDatabase } from '@testing/sim/real_database';
import { beforeAll, describe, expect, it } from 'vitest';

import * as BuffDebuffInputs from './buffs_debuffs';

beforeAll(async () => {
	await loadRealDatabase();
});

describe('party buff labels', () => {
	// The two Draenei auras differ in name, so the labels still tell them apart where a narrow column cuts them off.
	it.each([BuffDebuffInputs.DraeneiRacialCaster, BuffDebuffInputs.DraeneiRacialMelee, BuffDebuffInputs.FerociousInspiration, BuffDebuffInputs.BloodPact])(
		'$label starts with the name of its spell',
		async ({ label, actionId }) => {
			const spell = await actionId.fill();
			expect(spell.baseName).not.toBe('');
			expect(label!.startsWith(spell.baseName)).toBe(true);
		},
	);
});
