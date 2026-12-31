import type { Meta, StoryObj } from '@storybook/react-vite';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { FieldGrid } from '@ui-kit/FieldGrid';
import { NumberField } from '@ui-kit/TextField';

import { FieldSection } from './FieldSection';

const FIELDS = [
	{ id: 'field-section-story-health', label: 'Health', value: 100_000 },
	{ id: 'field-section-story-armor', label: 'Armor', value: 7685 },
	{ id: 'field-section-story-level', label: 'Level', value: 73 },
];

const meta = {
	title: 'Kit/FieldSection',
	component: FieldSection,
	tags: ['autodocs'],
	args: {
		title: 'Defenses',
		children: (
			<FieldGrid>
				{FIELDS.map(({ id, label, value }) => (
					<NumberField key={id} id={id} label={label} value={value} onChange={() => {}} />
				))}
			</FieldGrid>
		),
	},
	argTypes: { children: { control: false }, flags: { control: false } },
	render: args => (
		<div className="max-w-120">
			<FieldSection {...args} />
		</div>
	),
} satisfies Meta<typeof FieldSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The on/off settings sit below the fields, two to a row. */
export const WithFlags: Story = {
	args: {
		flags: [
			['parry-haste', 'Parry haste'],
			['can-crush', 'Can crush'],
			['bleed-immune', 'Bleed immune'],
		].map(([slug, label]) => <BooleanPicker key={slug} id={`field-section-story-${slug}`} label={label} value={false} onChange={() => {}} />),
	},
};
