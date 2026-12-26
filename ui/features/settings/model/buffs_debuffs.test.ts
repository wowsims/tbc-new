import type { IconEnumPickerConfig, IconPickerConfig } from '@features/inputs/configs';
import { iconEnumValues } from '@features/inputs/icon_input_values';
import { Debuffs, IndividualBuffs, PartyBuffs, RaidBuffs } from '@generated/proto/common';
import type { Player } from '@sim/player/player';
import { makeIndividualSim } from '@testing/sim/individual_sim';
import { loadRealDatabase } from '@testing/sim/real_database';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import * as BuffDebuffInputs from './buffs_debuffs';
import { isMultiIconOption, type PickerStatOptions, relevantStatOptions } from './stat_options';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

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

// Each group's buffs or debuffs bid in one exclusive category in sim/core/buffs.go or debuffs.go. Ones that stack must not share a group.
it('groups only what the sim lets one of apply', () => {
	const { BUFFS_CONFIG, PARTY_BUFFS_CONFIG, DEBUFFS_CONFIG } = BuffDebuffInputs;
	const groups = [...BUFFS_CONFIG, ...PARTY_BUFFS_CONFIG, ...DEBUFFS_CONFIG].filter(isMultiIconOption);
	expect(groups.map(({ config }) => config.inputs.map(input => input.label))).toEqual([
		['Shadow Protection', 'Shadow Resistance Aura'],
		['Fire Resistance Aura', 'Fire Resistance Totem'],
		['Frost Resistance Aura', 'Frost Resistance Totem'],
		['Nature Resistance Totem', 'Aspect of the Wild'],
		['Demoralizing Shout', 'Demoralizing Roar'],
	]);
});

describe('a buff or debuff whose stats the filter hides', () => {
	it('is offered while it is picked, marked as kept, unless the player cannot have it at all', async () => {
		const { player } = await makeIndividualSim();
		player.getRaid()!.setBuffs(RaidBuffs.create());
		player.getRaid()!.setDebuffs(Debuffs.create());
		player.getParty()!.setBuffs(PartyBuffs.create());
		player.setBuffs(IndividualBuffs.create());

		const { BUFFS_CONFIG, PARTY_BUFFS_CONFIG, DEBUFFS_CONFIG } = BuffDebuffInputs;
		const options = ([...BUFFS_CONFIG, ...PARTY_BUFFS_CONFIG, ...DEBUFFS_CONFIG] as Array<PickerStatOptions>).filter(option => option.stats.length);
		for (const option of options) {
			const [{ config }] = relevantStatOptions([option], { includeBuffDebuffInputs: [], excludeBuffDebuffInputs: [] }, new Set());
			const kept = config as IconPickerConfig<Player<any>, any> | IconEnumPickerConfig<Player<any>, any>;
			// A group is offered while any of its buffs is picked.
			for (const own of (isMultiIconOption(option) ? option.config.inputs : [option.config]) as Array<typeof kept>) {
				expect([own.label, kept.showWhen!(player)]).toEqual([own.label, false]);

				own.setValue(player, 'values' in own ? iconEnumValues(own, player).at(-1)!.value : typeof own.getValue(player) === 'boolean' ? true : 1);
				expect([own.label, kept.showWhen!(player), kept.keptBy!(player, isMultiIconOption(option) || own.getValue(player))]).toEqual([
					own.label,
					!own.showWhen || own.showWhen(player),
					true,
				]);
				own.setValue(player, 'values' in own ? own.zeroValue : typeof own.getValue(player) === 'boolean' ? false : 0);
			}
		}
	});
});
