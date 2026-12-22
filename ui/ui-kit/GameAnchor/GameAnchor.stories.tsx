import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';

import { GameAnchor } from './GameAnchor';

const HREF = 'https://www.wowhead.com/tbc/item=32837';

const meta = {
	title: 'Kit/GameAnchor',
	component: GameAnchor,
	tags: ['autodocs'],
	args: {
		href: HREF,
		children: 'Warglaive of Azzinoth',
		className: 'text-quality-legendary',
		testId: 'story-anchor',
	},
	argTypes: {
		href: { control: 'text' },
		target: { control: 'select', options: [undefined, '_blank'] },
		onActivate: { control: false },
		children: { control: 'text' },
	},
} satisfies Meta<typeof GameAnchor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
	play: async ({ canvasElement, args }) => {
		const anchor = within(canvasElement).getByTestId('story-anchor');
		await expect(anchor.tagName).toBe('A');
		if (args.href) await expect(anchor.getAttribute('rel')).toBe('noopener noreferrer');
	},
};
