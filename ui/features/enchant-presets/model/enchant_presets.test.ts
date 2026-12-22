import { BulkEnchantSlotOptions } from '@generated/proto/api';
import { ItemSlot, Profession } from '@generated/proto/common';
import { BulkEnchantPreset, UIEnchant } from '@generated/proto/ui';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { canEquipEnchant } from '@sim/proto/items';
import { bulkState, loadStoredBulkBuildEnchantPresets, loadStoredEnchantPresets, patchBulkState } from '@sim/settings/bulk_settings';
import { makeBulkPlayer } from '@testing/sim/bulk_player';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
	deleteEnchantPreset,
	enchantPresetPool,
	mergeEnchantPresets,
	saveEnchantPreset,
	setEnchantPresetChecked,
	validateEnchantPresetName,
} from './enchant_presets';

const AGILITY = 10;
const STAMINA = 11;
const STRENGTH = 12;
const CRUSADER = 20;
const SHIELD_SPIKE = 21;

const USABLE = new Map<ItemSlot, number[]>([
	[ItemSlot.ItemSlotBack, [AGILITY, STAMINA, STRENGTH]],
	[ItemSlot.ItemSlotMainHand, [CRUSADER]],
	[ItemSlot.ItemSlotOffHand, [CRUSADER, SHIELD_SPIKE]],
]);

const preset = (name: string, slots: Array<[ItemSlot, number[]]>) => ({
	name,
	slots: slots.map(([slot, effectIds]) => BulkEnchantSlotOptions.create({ slot, effectIds })),
});

let player: Player<any>;

beforeEach(() => {
	player = makeBulkPlayer({ getEnchants: (slot: ItemSlot) => (USABLE.get(slot) ?? []).map(effectId => UIEnchant.create({ effectId })) });
});

const saveChecked = (...presets: Array<ReturnType<typeof preset>>) =>
	presets.forEach(saved => {
		saveEnchantPreset(player, saved);
		setEnchantPresetChecked(player, saved.name, true);
	});

const settingsVersion = () => bulkState(player).v.settings;

describe('enchantPresetPool', () => {
	it('unions the checked presets per slot, each enchant once', () => {
		saveChecked(preset('Undead', [[ItemSlot.ItemSlotBack, [STAMINA, AGILITY]]]), preset('Beasts', [[ItemSlot.ItemSlotBack, [AGILITY, STRENGTH]]]));

		expect(enchantPresetPool(player)).toEqual([BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [AGILITY, STAMINA, STRENGTH] })]);
	});

	it('ignores a preset that is not checked', () => {
		saveChecked(preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]));
		saveEnchantPreset(player, preset('Beasts', [[ItemSlot.ItemSlotMainHand, [CRUSADER]]]));

		expect(enchantPresetPool(player)).toEqual([BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [AGILITY] })]);
	});

	it('sends the weapon enchants for both hands and the off-hand enchants for the off hand only', () => {
		saveChecked(
			preset('Raid', [
				[ItemSlot.ItemSlotMainHand, [CRUSADER]],
				[ItemSlot.ItemSlotOffHand, [SHIELD_SPIKE]],
			]),
		);

		expect(enchantPresetPool(player)).toEqual([
			BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotMainHand, effectIds: [CRUSADER] }),
			BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotOffHand, effectIds: [CRUSADER, SHIELD_SPIKE] }),
		]);
	});

	it('drops an enchant the player cannot use in that slot, and a slot left empty by it', () => {
		saveChecked(
			preset('Outdoor', [
				[ItemSlot.ItemSlotBack, [AGILITY, 99]],
				[ItemSlot.ItemSlotHead, [AGILITY]],
			]),
		);

		expect(enchantPresetPool(player)).toEqual([BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [AGILITY] })]);
	});
});

describe('enchantPresetPool on a ring', () => {
	const RING_STATS = 2931;
	const pool = (enchanter: boolean) => {
		const ringEnchant = UIEnchant.create({ effectId: RING_STATS, requiredProfession: Profession.Enchanting });
		player.getEnchants = () => [ringEnchant].filter(enchant => canEquipEnchant(enchant, PlayerSpecs.DpsWarrior, enchanter));
		return enchantPresetPool(player);
	};

	it('sends the enchant for both rings of an enchanter, and nothing without Enchanting', () => {
		saveChecked(preset('Rings', [[ItemSlot.ItemSlotFinger1, [RING_STATS]]]));

		expect(pool(true)).toEqual([BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotFinger1, effectIds: [RING_STATS] })]);
		expect(pool(false)).toEqual([]);
	});
});

describe('enchant preset writers', () => {
	it('keeps a renamed preset checked, under its new name', () => {
		saveChecked(preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]));

		saveEnchantPreset(player, preset('Scourge', [[ItemSlot.ItemSlotBack, [STAMINA]]]), 'Undead');

		expect(bulkState(player).enchantPresets.map(saved => [saved.name, saved.checked])).toEqual([['Scourge', true]]);
		expect(enchantPresetPool(player)).toEqual([BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [STAMINA] })]);
	});

	it('keeps the Builds pick of a renamed preset under its new name, and drops a deleted one’s for good', () => {
		saveEnchantPreset(player, preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]));
		saveEnchantPreset(player, preset('Beasts', [[ItemSlot.ItemSlotBack, [STAMINA]]]));
		patchBulkState(player, { buildEnchantPresets: ['Undead', 'Beasts'] });
		const buildPicks = () => [bulkState(player).buildEnchantPresets, loadStoredBulkBuildEnchantPresets(player)?.names];

		saveEnchantPreset(player, preset('Scourge', [[ItemSlot.ItemSlotBack, [AGILITY]]]), 'Undead');
		expect(buildPicks()).toEqual([
			['Scourge', 'Beasts'],
			['Scourge', 'Beasts'],
		]);

		deleteEnchantPreset(player, 'Beasts');
		saveEnchantPreset(player, preset('Beasts', [[ItemSlot.ItemSlotBack, [STAMINA]]]));
		expect(buildPicks()).toEqual([['Scourge'], ['Scourge']]);
	});

	it('drops a deleted preset from the pool', () => {
		saveChecked(preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]));

		deleteEnchantPreset(player, 'Undead');

		expect(bulkState(player).enchantPresets).toEqual([]);
		expect(enchantPresetPool(player)).toEqual([]);
	});

	it('trims the name and drops the slots with no enchant', () => {
		saveEnchantPreset(player, {
			name: ' Undead ',
			slots: [
				BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotHead }),
				BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [AGILITY] }),
			],
		});

		expect(bulkState(player).enchantPresets).toEqual([
			BulkEnchantPreset.create({ name: 'Undead', slots: [BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [AGILITY] })] }),
		]);
	});

	it('stores an unchecked preset without recounting the combinations', () => {
		const before = settingsVersion();

		saveEnchantPreset(player, preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]));
		saveEnchantPreset(player, preset('Scourge', [[ItemSlot.ItemSlotBack, [STAMINA]]]), 'Undead');
		deleteEnchantPreset(player, 'Scourge');
		saveEnchantPreset(player, preset('Beasts', [[ItemSlot.ItemSlotBack, [AGILITY]]]));

		expect(settingsVersion()).toBe(before);
		expect(loadStoredEnchantPresets(player)?.presets.map(saved => saved.name)).toEqual(['Beasts']);
	});

	it('recounts the combinations when the pool can change: a tick, or saving or deleting a checked preset', () => {
		saveEnchantPreset(player, preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]));

		const steps = [
			() => setEnchantPresetChecked(player, 'Undead', true),
			() => saveEnchantPreset(player, preset('Undead', [[ItemSlot.ItemSlotBack, [STAMINA]]]), 'Undead'),
			() => deleteEnchantPreset(player, 'Undead'),
		];
		for (const step of steps) {
			const before = settingsVersion();
			step();
			expect(settingsVersion()).toBe(before + 1);
		}
		expect(loadStoredEnchantPresets(player)?.presets).toEqual([]);
	});

	it('keeps the edit when the storage refuses to write', () => {
		player.sim.env.storage.setItem = () => {
			throw new Error('storage unavailable');
		};

		saveEnchantPreset(player, preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]));

		expect(bulkState(player).enchantPresets.map(saved => saved.name)).toEqual(['Undead']);
	});
});

describe('mergeEnchantPresets', () => {
	const filePreset = (name: string, checked: boolean, slots: Array<[ItemSlot, number[]]>) => BulkEnchantPreset.create({ ...preset(name, slots), checked });
	const ticks = () => bulkState(player).enchantPresets.map(saved => [saved.name, saved.checked]);
	const presetWrites = () => {
		const setItem = vi.spyOn(player.sim.env.storage, 'setItem').mockClear();
		return () => setItem.mock.calls.filter(([key]) => key.includes('bulk-enchant-presets')).length;
	};

	it('takes the tick of a preset whose name and content match, whatever the slot order, id order, repeats and empty slots', () => {
		saveEnchantPreset(
			player,
			preset('Undead', [
				[ItemSlot.ItemSlotBack, [AGILITY, STAMINA]],
				[ItemSlot.ItemSlotMainHand, [CRUSADER]],
			]),
		);
		const local = bulkState(player).enchantPresets[0];

		mergeEnchantPresets(player, [
			filePreset('Undead', true, [
				[ItemSlot.ItemSlotHead, []],
				[ItemSlot.ItemSlotMainHand, [CRUSADER]],
				[ItemSlot.ItemSlotBack, [STAMINA, AGILITY, STAMINA]],
			]),
		]);

		expect(ticks()).toEqual([['Undead', true]]);
		expect(bulkState(player).enchantPresets[0].slots).toBe(local.slots);
	});

	it('saves a preset whose name holds other content under the next free numbered name, and keeps the local one', () => {
		saveChecked(preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]));

		mergeEnchantPresets(player, [filePreset('Undead', true, [[ItemSlot.ItemSlotBack, [STAMINA]]])]);
		mergeEnchantPresets(player, [filePreset('Undead', true, [[ItemSlot.ItemSlotBack, [STRENGTH]]])]);

		expect(ticks()).toEqual([
			['Undead', false],
			['Undead (2)', false],
			['Undead (3)', true],
		]);
		expect(bulkState(player).enchantPresets.map(saved => saved.slots[0].effectIds)).toEqual([[AGILITY], [STAMINA], [STRENGTH]]);
	});

	it('reuses a numbered preset that holds the same content, even past a free number', () => {
		saveEnchantPreset(player, preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]));
		saveEnchantPreset(player, preset('Undead (3)', [[ItemSlot.ItemSlotBack, [STAMINA]]]));

		mergeEnchantPresets(player, [filePreset('Undead', true, [[ItemSlot.ItemSlotBack, [STAMINA]]])]);

		expect(ticks()).toEqual([
			['Undead', false],
			['Undead (3)', true],
		]);
	});

	it('takes the preset under the plain name over a numbered one with the same content', () => {
		saveEnchantPreset(player, preset('Undead (2)', [[ItemSlot.ItemSlotBack, [AGILITY]]]));
		saveEnchantPreset(player, preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]));

		mergeEnchantPresets(player, [filePreset('Undead', true, [[ItemSlot.ItemSlotBack, [AGILITY]]])]);

		expect(ticks()).toEqual([
			['Undead (2)', false],
			['Undead', true],
		]);
	});

	it('changes and writes nothing when the same file loads a second time', () => {
		saveChecked(preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]), preset('Beasts', [[ItemSlot.ItemSlotBack, [STAMINA]]]));
		const file = [
			filePreset('Undead', true, [[ItemSlot.ItemSlotBack, [STRENGTH]]]),
			filePreset('Beasts', false, [[ItemSlot.ItemSlotBack, [STAMINA]]]),
			filePreset('Outdoor', true, [[ItemSlot.ItemSlotMainHand, [CRUSADER]]]),
		];
		mergeEnchantPresets(player, file);
		const after = ticks();
		const before = settingsVersion();
		const writes = presetWrites();

		mergeEnchantPresets(player, file);

		expect(ticks()).toEqual(after);
		expect(after).toEqual([
			['Undead', false],
			['Beasts', false],
			['Undead (2)', true],
			['Outdoor', true],
		]);
		expect(writes()).toBe(0);
		expect(settingsVersion()).toBe(before);
	});

	it('unchecks every local preset the file does not hold', () => {
		saveChecked(preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]), preset('Beasts', [[ItemSlot.ItemSlotBack, [STAMINA]]]));

		mergeEnchantPresets(player, [filePreset('Outdoor', false, [[ItemSlot.ItemSlotBack, [STRENGTH]]])]);

		expect(ticks()).toEqual([
			['Undead', false],
			['Beasts', false],
			['Outdoor', false],
		]);
		expect(enchantPresetPool(player)).toEqual([]);
	});

	it('adds a new preset under its trimmed name without its empty slots, and skips one with a blank name', () => {
		mergeEnchantPresets(player, [
			filePreset(' Outdoor ', true, [
				[ItemSlot.ItemSlotHead, []],
				[ItemSlot.ItemSlotBack, [AGILITY]],
			]),
			filePreset('  ', true, [[ItemSlot.ItemSlotBack, [STAMINA]]]),
		]);

		const added = BulkEnchantPreset.create({
			name: 'Outdoor',
			slots: [BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [AGILITY] })],
			checked: true,
		});
		expect(bulkState(player).enchantPresets).toEqual([added]);
		expect(loadStoredEnchantPresets(player)?.presets).toEqual([added]);
	});

	it('takes a name the file holds twice by the same rules', () => {
		mergeEnchantPresets(player, [
			filePreset('Undead', true, [[ItemSlot.ItemSlotBack, [AGILITY]]]),
			filePreset('Undead', false, [[ItemSlot.ItemSlotBack, [STAMINA]]]),
			filePreset('Undead', true, [[ItemSlot.ItemSlotBack, [STAMINA]]]),
		]);

		expect(ticks()).toEqual([
			['Undead', true],
			['Undead (2)', true],
		]);
	});

	it('leaves the Builds picks as they are', () => {
		saveEnchantPreset(player, preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]));
		patchBulkState(player, { buildEnchantPresets: ['Undead', 'Beasts'] });

		mergeEnchantPresets(player, [
			filePreset('Undead', true, [[ItemSlot.ItemSlotBack, [STAMINA]]]),
			filePreset('Beasts', true, [[ItemSlot.ItemSlotBack, [STAMINA]]]),
		]);

		expect(bulkState(player).buildEnchantPresets).toEqual(['Undead', 'Beasts']);
		expect(loadStoredBulkBuildEnchantPresets(player)).toBeNull();
	});

	it('writes the store once, and recounts the combinations only when the checked presets change', () => {
		saveEnchantPreset(player, preset('Undead', [[ItemSlot.ItemSlotBack, [AGILITY]]]));

		let before = settingsVersion();
		let writes = presetWrites();
		mergeEnchantPresets(player, [
			filePreset('Beasts', false, [[ItemSlot.ItemSlotBack, [STAMINA]]]),
			filePreset('Outdoor', false, [[ItemSlot.ItemSlotBack, [STRENGTH]]]),
		]);
		expect([writes(), settingsVersion() - before]).toEqual([1, 0]);

		before = settingsVersion();
		writes = presetWrites();
		mergeEnchantPresets(player, [
			filePreset('Undead', true, [[ItemSlot.ItemSlotBack, [AGILITY]]]),
			filePreset('Beasts', true, [[ItemSlot.ItemSlotBack, [STAMINA]]]),
		]);
		expect([writes(), settingsVersion() - before]).toEqual([1, 1]);
		expect(enchantPresetPool(player)).toEqual([BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [AGILITY, STAMINA] })]);
	});
});

describe('validateEnchantPresetName', () => {
	const presets = [BulkEnchantPreset.create({ name: 'Undead' }), BulkEnchantPreset.create({ name: 'Beasts' })];

	it.each([
		['an empty name', '', undefined, 'empty'],
		['a blank name', '   ', undefined, 'empty'],
		['a taken name', ' Beasts ', undefined, 'duplicate'],
		['another preset name while editing', 'Beasts', 'Undead', 'duplicate'],
		['the edited preset its own name', 'Undead', 'Undead', null],
		['a new name', 'Outdoor', undefined, null],
	])('answers %s', (_, name, previousName, expected) => {
		expect(validateEnchantPresetName(presets, name, previousName)).toBe(expected);
	});
});
