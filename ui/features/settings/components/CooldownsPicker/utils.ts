import type { IconEnumPickerConfig, NumberListFieldConfig } from '@features/inputs/configs';
import { ActionID as ActionIdProto, Cooldown } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';

export const availableCooldowns = (player: Player<any>): Array<ActionId> =>
	player
		.getMetadata()
		.getSpells()
		.filter(spell => spell.data.isMajorCooldown)
		.map(spell => spell.id)
		.filter(actionId => !player.hiddenMCDs.includes(actionId.spellId !== 0 ? actionId.spellId : actionId.itemId));

/** Puts a cooldown at `index`, without timings, or after the last one where `index` is the number of cooldowns. */
export const setCooldown = (player: Player<any>, index: number, id: ActionIdProto) => {
	const newCooldowns = player.getSimpleCooldowns();
	// A list also reports a pick of the cooldown the row already holds, which keeps its timings.
	if (ActionIdProto.equals(id, newCooldowns.cooldowns[index]?.id)) return;
	newCooldowns.cooldowns[index] = Cooldown.create({ id });
	player.setSimpleCooldowns(newCooldowns);
};

/** One row's cooldown. The list keeps the row's own cooldown when it is not `available`, such as one of a talent no longer taken. */
export const actionPickerConfig = (
	available: ReadonlyArray<ActionId>,
	index: number,
	id: ActionIdProto | undefined,
): IconEnumPickerConfig<Player<any>, ActionIdProto> => {
	const values = available.map(actionId => ({ actionId, value: actionId.toProto() }));
	if (id && !values.some(({ value }) => ActionIdProto.equals(value, id))) values.push({ actionId: ActionId.fromProto(id), value: id });
	return {
		values,
		equals: (a: ActionIdProto, b: ActionIdProto) => ActionIdProto.equals(a, b),
		zeroValue: ActionIdProto.create(),
		storeField: 'rotation',
		getValue: (player: Player<any>) => player.getSimpleCooldowns().cooldowns[index]?.id || ActionIdProto.create(),
		setValue: (player: Player<any>, newValue: ActionIdProto) => setCooldown(player, index, newValue),
	};
};

export const timingsPickerConfig = (index: number): NumberListFieldConfig<Player<any>> => ({
	id: `cooldown-timings-${index}`,
	extraClassNames: ['w-1/3', 'shrink-0'],
	placeholder: i18n.t('rotation_tab.cooldowns.timings_placeholder'),
	storeField: 'rotation' as const,
	getValue: (player: Player<any>) => player.getSimpleCooldowns().cooldowns[index]?.timings || [],
	setValue: (player: Player<any>, newValue: Array<number>) => {
		const newCooldowns = player.getSimpleCooldowns();
		newCooldowns.cooldowns[index].timings = newValue;
		player.setSimpleCooldowns(newCooldowns);
	},
	enableWhen: (player: Player<any>) => {
		const curCooldown = player.getSimpleCooldowns().cooldowns[index];
		return curCooldown && !ActionIdProto.equals(curCooldown.id, ActionIdProto.create());
	},
});

export const deleteCooldown = (player: Player<any>, index: number) => {
	const newCooldowns = player.getSimpleCooldowns();
	newCooldowns.cooldowns.splice(index, 1);
	player.setSimpleCooldowns(newCooldowns);
};
