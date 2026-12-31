import { APLListItem, APLRotation } from '@generated/proto/apl';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { after, sequence, waitFor } from '@testing/apl/builders';
import type { AplTestPlayer } from '@testing/apl/player';
import { makeAplStoryPlayer, withAplScope } from '@testing/storybook/fixtures/apl';
import { makeAplRotation } from '@testing/storybook/fixtures/protos';

import { AplListItem } from './AplListItem';

/** Once the fight is 10 seconds in, wait 1.5 seconds. Nothing in it names a spell, so it renders without the database. */
const waitAfterTen = (hide = false) => APLListItem.create({ hide, action: waitFor('1.5s', after('10s')) });

const firstRow = (player: AplTestPlayer) => ({
	getValue: () => player.aplRotation.priorityList[0],
	setValue: (_subject: unknown, next: APLListItem) => {
		player.aplRotation.priorityList[0] = next;
		player.touchRotation();
	},
});

const rowOf = (rotation: APLRotation) => {
	const player = makeAplStoryPlayer(rotation);
	return { player: player as never, config: firstRow(player) as never };
};

const meta = {
	title: 'Features/Apl/AplListItem',
	component: AplListItem,
	tags: ['autodocs'],
	args: rowOf(APLRotation.create({ priorityList: [waitAfterTen()] })),
} satisfies Meta<typeof AplListItem>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A row the eye has disabled stays on screen, greyed out. */
export const Hidden: Story = { args: rowOf(APLRotation.create({ priorityList: [waitAfterTen(true)] })) };

/** A pre-pull row, which offers the pre-pull set of kinds. */
export const PrePull: Story = {
	args: rowOf(APLRotation.create({ priorityList: [waitAfterTen()] })),
	decorators: [withAplScope({ isPrepull: true })],
};

/** A sequence keeps its own condition, and the actions it runs have none. */
export const Sequence: Story = {
	args: rowOf(APLRotation.create({ priorityList: [APLListItem.create({ action: sequence([waitFor('1s'), waitFor('2s')]) })] })),
};

/** Casting Bloodthirst: the spell picker names and paints the spell. */
export const CastSpell: Story = {
	args: rowOf(makeAplRotation()),
};
