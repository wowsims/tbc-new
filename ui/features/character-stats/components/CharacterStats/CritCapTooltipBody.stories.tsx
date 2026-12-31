import type { Meta, StoryObj } from '@storybook/react-vite';
import { withTooltipSurface } from '@testing/storybook/decorators';
import { CRIT_CAP_INFO } from '@testing/storybook/fixtures/character-stats';

import { CritCapTooltipBody } from './CritCapTooltipBody';

const meta = {
	title: 'Features/CharacterStats/Components/CritCapTooltipBody',
	component: CritCapTooltipBody,
	tags: ['autodocs'],
	args: { info: CRIT_CAP_INFO, hand: 'main hand' },
	argTypes: { info: { control: false } },
	decorators: [
		Story => (
			<div className="w-56">
				<Story />
			</div>
		),
		withTooltipSurface,
	],
} satisfies Meta<typeof CritCapTooltipBody>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
