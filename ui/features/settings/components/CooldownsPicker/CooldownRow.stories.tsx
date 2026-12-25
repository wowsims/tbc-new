import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyIcon } from '@testing/storybook/fixtures/settings_reforge_bulk';
import { ChoiceField } from '@ui-kit/ChoiceField';
import { NumberListField } from '@ui-kit/TextField';
import { Tooltip } from '@ui-kit/Tooltip';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';

import { OptionSlot } from '../OptionRows/OptionRow';
import { CooldownRowView } from './CooldownRow';

const COOLDOWNS = [storyIcon('ability_criticalstrike', 'Recklessness', 'spell', 1719), storyIcon('spell_nature_bloodlust', 'Bloodlust', 'spell', 2825)];

const Cooldown = () => {
	const [value, setValue] = useState(0);
	return (
		<OptionSlot icon={COOLDOWNS[value]} active>
			<ChoiceField<number>
				className="w-full"
				ariaLabel="Cooldowns"
				value={value}
				onChange={setValue}
				options={COOLDOWNS.map((icon, index) => ({ value: index, label: icon.name, icon }))}
			/>
		</OptionSlot>
	);
};

const Timings = ({ initial }: { initial: Array<number> }) => {
	const [value, setValue] = useState(initial);
	return <NumberListField id="story-cooldown-timings" className="w-1/3 shrink-0" placeholder="20, 40, ..." value={value} onChange={setValue} />;
};

const meta = {
	title: 'Features/Settings/CooldownRow',
	component: CooldownRowView,
	tags: ['autodocs'],
	args: {
		deleteTooltipId: 'story-delete-cooldown',
		onDelete: fn(),
		actionPicker: <Cooldown />,
		timingsPicker: <Timings initial={[20, 200]} />,
	},
	argTypes: { actionPicker: { control: false }, timingsPicker: { control: false } },
	decorators: [
		Story => (
			<>
				<Story />
				<Tooltip id="story-delete-cooldown" content="Delete Cooldown" />
			</>
		),
	],
} satisfies Meta<typeof CooldownRowView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByTestId('delete-cooldown'));
		await expect(args.onDelete).toHaveBeenCalledOnce();
	},
};
