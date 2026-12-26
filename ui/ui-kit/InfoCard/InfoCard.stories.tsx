import type { Meta, StoryObj } from '@storybook/react-vite';
import { Pill } from '@ui-kit/Pill';
import { Table, TableCell, TableRow } from '@ui-kit/Table';

import { InfoCard } from './InfoCard';

const ROWS = [
	['Thunderfury', '2.8'],
	['Bonereaver', '3.4'],
];

const meta = {
	title: 'Kit/InfoCard',
	component: InfoCard,
	tags: ['autodocs'],
	argTypes: { children: { control: false } },
	// A tooltip that shows the card draws its frame.
	decorators: [
		Story => (
			<div className="inline-block border border-surface-border bg-overlay">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof InfoCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A header with a badge, a padded section, a dense section around a table and a row of pills. */
export const Default: Story = {
	args: {
		children: [
			<InfoCard.Header
				key="header"
				title="Weapon speeds"
				badge={
					<Pill size="xs" rounded="xs">
						Saved
					</Pill>
				}
			/>,
			<InfoCard.Section key="summary">
				<p className="text-xs text-muted">Two weapons, 3.1 s on average.</p>
			</InfoCard.Section>,
			<InfoCard.Section key="table" dense>
				<Table size="xs" variant="muted" dense className="tabular-nums">
					<tbody>
						{ROWS.map(([name, speed]) => (
							<TableRow key={name} className="first:border-t-0">
								<TableCell>{name}</TableCell>
								<TableCell className="text-right">{speed}</TableCell>
							</TableRow>
						))}
					</tbody>
				</Table>
			</InfoCard.Section>,
			<InfoCard.Section key="pills" className="flex flex-wrap gap-2">
				<Pill size="xs" rounded="xs">
					Main hand
				</Pill>
				<Pill size="xs" rounded="xs">
					Two-hand
				</Pill>
			</InfoCard.Section>,
		],
	},
};

/** A section with its rule off reads as part of the header, and the next section's rule splits the two blocks. */
export const SectionWithoutRule: Story = {
	args: {
		children: [
			<InfoCard.Header key="header" title="Weapon speeds" />,
			<InfoCard.Section key="summary" rule={false}>
				<p className="text-xs text-muted">Two weapons, 3.1 s on average.</p>
			</InfoCard.Section>,
			<InfoCard.Section key="body">
				<p className="text-xs">Thunderfury 2.8 s, Bonereaver 3.4 s.</p>
			</InfoCard.Section>,
		],
	},
};

export const TitleOnly: Story = {
	args: {
		children: [
			<InfoCard.Header key="header" title="Notes" />,
			<InfoCard.Section key="body">
				<p className="text-xs">One section of plain text under the title.</p>
			</InfoCard.Section>,
		],
	},
};
