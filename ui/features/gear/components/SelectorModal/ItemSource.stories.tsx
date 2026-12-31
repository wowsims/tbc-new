import { Faction, Profession } from '@generated/proto/common';
import { DungeonDifficulty, UIItemSource } from '@generated/proto/ui';
import type { Sim } from '@sim/sim';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { expect, userEvent, within } from 'storybook/test';

import { ItemSource } from './ItemSource';

const BLACK_TEMPLE = { id: 3959, name: 'Black Temple' };
const ILLIDAN = { id: 22917, name: 'Illidan Stormrage' };

const sim = { db: { getZone: () => BLACK_TEMPLE, getNpc: () => ILLIDAN } } as unknown as Sim;

const withSource = (source: UIItemSource['source']) => makeUIItem({ sources: [UIItemSource.create({ source })] });

const meta = {
	title: 'Features/Gear/SelectorModal/Components/ItemSource',
	component: ItemSource,
	tags: ['autodocs'],
	args: {
		item: withSource({
			oneofKind: 'drop',
			drop: { difficulty: DungeonDifficulty.DifficultyRaid25, npcId: ILLIDAN.id, zoneId: BLACK_TEMPLE.id, otherName: '', category: '' },
		}),
		sim,
	},
	argTypes: { item: { control: false }, sim: { control: false } },
} satisfies Meta<typeof ItemSource>;

export default meta;
type Story = StoryObj<typeof meta>;

export const BossDrop: Story = {};

export const OpenWorldDrop: Story = {
	args: {
		item: withSource({
			oneofKind: 'drop',
			drop: { difficulty: DungeonDifficulty.DifficultyUnknown, npcId: ILLIDAN.id, zoneId: BLACK_TEMPLE.id, otherName: '', category: '' },
		}),
	},
};

export const WorldDrop: Story = {
	args: {
		item: withSource({
			oneofKind: 'drop',
			drop: { difficulty: DungeonDifficulty.DifficultyUnknown, npcId: 0, zoneId: 0, otherName: 'World Drop', category: '' },
		}),
	},
};

export const Crafted: Story = { args: { item: withSource({ oneofKind: 'crafted', crafted: { profession: Profession.Blacksmithing, spellId: 34546 } }) } };

export const SoldBy: Story = {
	args: { item: withSource({ oneofKind: 'soldBy', soldBy: { npcId: 18525, npcName: "G'eras", zoneId: 3703, faction: Faction.Unknown } }) },
};

export const Trainers: Story = {
	args: {
		item: {
			id: 0,
			sources: [18753, 18773].map(npcId =>
				UIItemSource.create({
					source: { oneofKind: 'trainer', trainer: { npcId, npcName: 'Enchanting Trainer', zoneId: 3483, faction: Faction.Unknown, spellId: 27899 } },
				}),
			),
		},
	},
};

export const OwnFactionQuest: Story = {
	args: {
		item: makeUIItem({
			sources: [
				UIItemSource.create({
					source: { oneofKind: 'quest', quest: { id: 9004, name: 'Saving the Best for Last', faction: Faction.Alliance, zoneId: 0 } },
				}),
				UIItemSource.create({
					source: { oneofKind: 'quest', quest: { id: 9010, name: 'Saving the Best for Last', faction: Faction.Horde, zoneId: 0 } },
				}),
			],
		}),
		faction: Faction.Horde,
	},
};

export const OtherSources: Story = {
	args: {
		item: makeUIItem({
			sources: [
				UIItemSource.create({
					source: { oneofKind: 'soldBy', soldBy: { npcId: 18525, npcName: "G'eras", zoneId: 3703, faction: Faction.Unknown } },
				}),
				UIItemSource.create({
					source: { oneofKind: 'quest', quest: { id: 10888, name: 'Trial of the Naaru: Magtheridon', faction: Faction.Unknown, zoneId: 0 } },
				}),
				UIItemSource.create({
					source: {
						oneofKind: 'drop',
						drop: { difficulty: DungeonDifficulty.DifficultyRaid25, npcId: ILLIDAN.id, zoneId: BLACK_TEMPLE.id, otherName: '', category: '' },
					},
				}),
			],
		}),
	},
	play: async ({ canvasElement }) => {
		const more = within(canvasElement).getByTestId('item-source-more');
		await expect(more.textContent).toBe('+2');
		await userEvent.hover(more);
		await expect(within(canvasElement.ownerDocument.body).findByRole('dialog')).resolves.toBeTruthy();
	},
};
