import { iconEnumValues } from '@features/inputs/icon_input_values';
import { ActionID as ActionIdProto, Cooldown, Cooldowns } from '@generated/proto/common';
import { ActionId } from '@sim/proto/action_id';
import { describe, expect, it, vi } from 'vitest';

import { actionPickerConfig, availableCooldowns, deleteCooldown, setCooldown, timingsPickerConfig } from './utils';

vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions());
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

const spell = (id: ActionId, isMajorCooldown: boolean) => ({ id, data: { isMajorCooldown } });

const playerWith = (spells: Array<ReturnType<typeof spell>>, hiddenMCDs: Array<number> = [], cooldowns = Cooldowns.create()) => {
	let stored = cooldowns;
	return {
		hiddenMCDs,
		getMetadata: () => ({ getSpells: () => spells }),
		getSimpleCooldowns: () => Cooldowns.clone(stored),
		setSimpleCooldowns: (next: Cooldowns) => {
			stored = next;
		},
		read: () => stored,
	} as any;
};

const spellId = 12345;
const itemId = 67890;

describe('availableCooldowns', () => {
	it('keeps only the major cooldowns', () => {
		const player = playerWith([spell(ActionId.fromSpellId(1), true), spell(ActionId.fromSpellId(2), false), spell(ActionId.fromSpellId(3), true)]);
		expect(availableCooldowns(player).map(id => id.spellId)).toEqual([1, 3]);
	});

	it('drops the spec’s hidden MCDs by spell id', () => {
		const player = playerWith([spell(ActionId.fromSpellId(1), true), spell(ActionId.fromSpellId(2), true)], [2]);
		expect(availableCooldowns(player).map(id => id.spellId)).toEqual([1]);
	});

	// A trinket cooldown carries no spellId, so the hidden check has to fall through to the item id.
	it('drops a hidden trinket by item id', () => {
		const player = playerWith([spell(ActionId.fromItemId(itemId), true), spell(ActionId.fromSpellId(1), true)], [itemId]);
		expect(availableCooldowns(player).map(id => id.spellId)).toEqual([1]);
	});
});

describe('actionPickerConfig', () => {
	const available = [ActionId.fromSpellId(spellId)];
	const offered = (id: ActionId) => iconEnumValues(actionPickerConfig(available, 0, id.toProto()), playerWith([])).map(value => value.actionId?.spellId);

	it('offers the available cooldowns, and the one the row holds when it is not among them', () => {
		expect(offered(ActionId.fromSpellId(spellId))).toEqual([spellId]);
		expect(offered(ActionId.fromSpellId(1))).toEqual([spellId, 1]);
	});

	it('reads the cooldown at its own index', () => {
		const cooldowns = Cooldowns.create({
			cooldowns: [Cooldown.create({ id: ActionId.fromSpellId(1).toProto() }), Cooldown.create({ id: ActionId.fromSpellId(2).toProto() })],
		});
		const player = playerWith([], [], cooldowns);
		expect(actionPickerConfig(available, 1, cooldowns.cooldowns[1].id).getValue(player).rawId).toEqual(ActionId.fromSpellId(2).toProto().rawId);
	});
});

describe('setCooldown', () => {
	const stored = () => Cooldowns.create({ cooldowns: [Cooldown.create({ id: ActionId.fromSpellId(1).toProto(), timings: [10, 20] })] });
	const picked = Cooldown.create({ id: ActionId.fromSpellId(spellId).toProto() });

	it('replaces a cooldown and its timings', () => {
		const player = playerWith([], [], stored());
		setCooldown(player, 0, picked.id!);
		expect(player.read().cooldowns).toEqual([picked]);
	});

	it('adds one after the last', () => {
		const player = playerWith([], [], stored());
		setCooldown(player, 1, picked.id!);
		expect(player.read().cooldowns).toEqual([...stored().cooldowns, picked]);
	});
});

describe('deleteCooldown', () => {
	it('removes the row it names, not the last one', () => {
		const cooldowns = Cooldowns.create({ cooldowns: [1, 2, 3].map(id => Cooldown.create({ id: ActionId.fromSpellId(id).toProto() })) });
		const player = playerWith([], [], cooldowns);

		deleteCooldown(player, 0);

		expect(player.read().cooldowns.map((cooldown: Cooldown) => cooldown.id!.rawId)).toEqual([2, 3].map(id => ActionId.fromSpellId(id).toProto().rawId));
	});
});

describe('timingsPickerConfig', () => {
	const withCooldown = (id: ActionIdProto, timings: Array<number> = []) =>
		playerWith([], [], Cooldowns.create({ cooldowns: [Cooldown.create({ id, timings })] }));

	it('writes the timings of its own row', () => {
		const player = withCooldown(ActionId.fromSpellId(spellId).toProto());
		timingsPickerConfig(0).setValue(player, [5, 15]);
		expect(player.read().cooldowns[0].timings).toEqual([5, 15]);
		expect(timingsPickerConfig(0).getValue(player)).toEqual([5, 15]);
	});

	it('reads an empty list for a row that has no cooldown yet', () => {
		expect(timingsPickerConfig(3).getValue(playerWith([]))).toEqual([]);
	});

	it('stays disabled until the row has an action', () => {
		expect(timingsPickerConfig(0).enableWhen!(withCooldown(ActionIdProto.create()))).toBe(false);
		expect(timingsPickerConfig(0).enableWhen!(withCooldown(ActionId.fromSpellId(spellId).toProto()))).toBe(true);
		expect(timingsPickerConfig(0).enableWhen!(playerWith([]))).toBeFalsy();
	});
});
