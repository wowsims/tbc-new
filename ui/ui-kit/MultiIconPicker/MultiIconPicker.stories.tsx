import type { Meta, StoryObj } from '@storybook/react-vite';
import { KEPT_TOOLTIP } from '@testing/storybook/fixtures/kept';
import type { ResolvedIcon } from '@ui-kit/Field/types';
import { IconEnumPickerDirection } from '@ui-kit/IconEnumPicker';
import { IconPicker } from '@ui-kit/IconPicker';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';

import { MultiIconPicker, type MultiIconPickerProps } from './MultiIconPicker';

const ICONS = 'https://wow.zamimg.com/images/wow/icons/large';
const icon = (file: string, name: string, spellId: number): ResolvedIcon => ({
	iconUrl: `${ICONS}/${file}.jpg`,
	name,
	href: `https://www.wowhead.com/tbc/spell=${spellId}`,
});

const BUFFS = [
	icon('spell_holy_fistofjustice', 'Blessing of Might', 27140),
	icon('spell_holy_sealofwisdom', 'Blessing of Wisdom', 27142),
	icon('ability_trueshot', 'Trueshot Aura', 27066),
];

const MultiIconPickerStory = ({
	onClear,
	keptTooltip,
	direction,
	numColumns,
	initial,
}: Pick<MultiIconPickerProps, 'onClear' | 'keptTooltip' | 'direction' | 'numColumns'> & { initial: Array<number> }) => {
	const [values, setValues] = useState(initial);
	const first = values.findIndex(value => value > 0);
	return (
		<MultiIconPicker
			label="Misc"
			icon={first >= 0 ? BUFFS[first] : undefined}
			active={first >= 0}
			keptTooltip={keptTooltip}
			direction={direction}
			numColumns={numColumns}
			onClear={() => {
				setValues(values.map(() => 0));
				onClear();
			}}>
			{BUFFS.map((buff, index) => (
				<IconPicker
					key={buff.name}
					states={2}
					icon={buff}
					value={values[index]}
					onChange={next => setValues(values.map((value, i) => (i === index ? next : value)))}
				/>
			))}
		</MultiIconPicker>
	);
};

const BATTLE_SHOUT = icon('ability_warrior_battleshout', 'Battle Shout', 2048);
const COMMANDING_PRESENCE = icon('spell_nature_focusedmind', 'Commanding Presence', 12861);
const SAPPHIRE: ResolvedIcon = {
	iconUrl: `${ICONS}/inv_misc_gem_sapphire_01.jpg`,
	name: "Solarian's Sapphire",
	href: 'https://www.wowhead.com/tbc/item=30446',
};

const QuadstateStory = ({ onClear, initial }: Pick<MultiIconPickerProps, 'onClear'> & { initial: number }) => {
	const [value, setValue] = useState(initial);
	const state = { states: 4, value, improvedIcon: COMMANDING_PRESENCE, improvedIcon2: SAPPHIRE };
	return (
		<MultiIconPicker
			label="Attack Power"
			icon={BATTLE_SHOUT}
			active={value > 0}
			state={value > 0 ? state : undefined}
			onClear={() => {
				setValue(0);
				onClear();
			}}>
			<IconPicker {...state} icon={BATTLE_SHOUT} onChange={setValue} />
		</MultiIconPicker>
	);
};

const meta = {
	title: 'Kit/MultiIconPicker',
	component: MultiIconPicker,
	tags: ['autodocs'],
	args: {
		label: 'Misc',
		active: false,
		onClear: fn(),
		children: null,
	},
	argTypes: {
		icon: { control: false },
		state: { control: false },
		children: { control: false },
	},
	render: ({ onClear }) => <MultiIconPickerStory onClear={onClear} initial={[0, 0, 0]} />,
} satisfies Meta<typeof MultiIconPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};
export const Open: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const trigger = canvas.getByTestId('multi-icon-picker-root');
		await userEvent.hover(trigger);
		const body = within(canvasElement.ownerDocument.body);
		const options = await body.findAllByTestId('icon-picker-root');
		await expect(options).toHaveLength(BUFFS.length);
		await userEvent.click(options[1]);
		await expect(trigger.style.backgroundImage).toContain('spell_holy_sealofwisdom');
		await userEvent.click(body.getByTestId('icon-picker-clear'));
		await expect(args.onClear).toHaveBeenCalledOnce();
	},
};
export const Active: Story = {
	render: ({ onClear }) => <MultiIconPickerStory onClear={onClear} initial={[0, 1, 1]} />,
};
export const Kept: Story = {
	args: { keptTooltip: KEPT_TOOLTIP },
	render: ({ onClear, keptTooltip }) => <MultiIconPickerStory onClear={onClear} keptTooltip={keptTooltip} initial={[0, 1, 0]} />,
};
export const Vertical: Story = {
	args: { direction: IconEnumPickerDirection.Vertical, numColumns: 2 },
	render: ({ onClear, direction, numColumns }) => (
		<MultiIconPickerStory onClear={onClear} direction={direction} numColumns={numColumns} initial={[1, 0, 0]} />
	),
};
export const Quadstate: Story = {
	render: ({ onClear }) => <QuadstateStory onClear={onClear} initial={2} />,
};
