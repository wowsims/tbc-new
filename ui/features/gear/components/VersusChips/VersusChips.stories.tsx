import { VersusEffect, VersusEffectKind } from '@generated/proto/api';
import { ItemType, MobType, MobTypeStats, ScalingItemProperties, Stat, Target } from '@generated/proto/common';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { fn } from 'storybook/test';

import { VersusChipsView } from './VersusChips';

const attackPower = (mobType: MobType) => MobTypeStats.create({ mobTypes: [mobType], stats: { [Stat.StatAttackPower]: 150 } });

const ITEM = makeUIItem({
	id: 23206,
	name: 'Mark of the Champion',
	type: ItemType.ItemTypeTrinket,
	mobTypes: [MobType.MobTypeDemon, MobType.MobTypeUndead],
	scalingOptions: { 0: ScalingItemProperties.create({ mobTypeStats: [attackPower(MobType.MobTypeDemon), attackPower(MobType.MobTypeUndead)] }) },
});

const meta = {
	title: 'Features/Gear/VersusChips',
	component: VersusChipsView,
	tags: ['autodocs'],
	args: {
		item: ITEM,
		targets: [Target.create({ mobType: MobType.MobTypeUndead }), Target.create({ mobType: MobType.MobTypeHumanoid })],
		versusEffects: [],
		onToggle: fn(),
	},
	argTypes: {
		item: { control: false },
		targets: { control: false },
		versusEffects: { control: false },
	},
} satisfies Meta<typeof VersusChipsView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SomeTargets: Story = {};

export const AllActive: Story = {
	args: {
		item: makeUIItem({ ...ITEM, mobTypes: [MobType.MobTypeUndead] }),
		targets: [Target.create({ mobType: MobType.MobTypeUndead }), Target.create({ mobType: MobType.MobTypeUndead })],
	},
};

export const WornWithFactor: Story = {
	args: {
		targets: [Target.create({ mobType: MobType.MobTypeUndead })],
		versusEffects: [
			VersusEffect.create({
				itemId: ITEM.id,
				itemName: ITEM.name,
				mobTypes: [MobType.MobTypeUndead],
				multiplier: 1.5,
				kind: VersusEffectKind.VersusEffectKindDamage,
			}),
		],
	},
};

export const NoTargets: Story = { args: { targets: [] } };
