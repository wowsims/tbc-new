import { AplItemActions, AplList } from '@features/apl/components/AplList';
import { APLListItem, APLRotation } from '@generated/proto/apl';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { after, waitFor } from '@testing/apl/builders';
import { makeAplStoryPlayer, withAplHost } from '@testing/storybook/fixtures/apl';

import { AplActionRow } from './AplActionRow';

/** Once the fight is 10 seconds in, wait 1.5 seconds. Nothing in it names a spell, so it renders without the database. */
const rowOf = (hide: boolean) => {
	const player = makeAplStoryPlayer(APLRotation.create());
	let item = APLListItem.create({ hide, action: waitFor('1.5s', after('10s')) });
	const config = {
		getValue: () => item,
		setValue: (_subject: unknown, next: APLListItem) => {
			item = next;
			player.touchRotation();
		},
	};
	return { player: player as never, config: config as never, muted: hide };
};

const meta = {
	title: 'Features/Apl/AplActionRow',
	component: AplActionRow,
	tags: ['autodocs'],
	args: {
		...rowOf(false),
		id: 'row',
		label: 'Action',
		getValidations: () => [],
		actions: <AplItemActions label="Action" onCopy={() => {}} onDelete={() => {}} />,
	},
	argTypes: { player: { control: false }, config: { control: false }, actions: { control: false } },
	decorators: [
		Story => (
			<AplList.Root group="story" layout="inline" density="default">
				<Story />
			</AplList.Root>
		),
		withAplHost(() => APLRotation.create()),
	],
} satisfies Meta<typeof AplActionRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A row the eye has switched off: its handle and its action fade. */
export const Muted: Story = { args: rowOf(true) };
