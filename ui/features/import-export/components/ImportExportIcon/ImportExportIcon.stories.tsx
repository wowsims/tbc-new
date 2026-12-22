import type { Meta, StoryObj } from '@storybook/react-vite';

import { IMPORT_EXPORT_ICONS } from '../../icons';
import { ImportExportIcon, ImportExportTitle } from './ImportExportIcon';

const meta = {
	title: 'Features/ImportExport/Components/ImportExportIcon',
	component: ImportExportIcon,
	tags: ['autodocs'],
	args: { icon: IMPORT_EXPORT_ICONS.json },
} satisfies Meta<typeof ImportExportIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A kit glyph, in the text colour. */
export const Glyph: Story = {};

/** A site's own logo. */
export const Logo: Story = { args: { icon: IMPORT_EXPORT_ICONS.wowhead } };

/** Every icon at the menu's size, so the labels line up. */
export const All: Story = {
	render: () => (
		<ul className="flex list-none flex-col gap-1 pl-0">
			{Object.entries(IMPORT_EXPORT_ICONS).map(([key, icon]) => (
				<li key={key} className="flex items-center gap-2">
					<ImportExportIcon icon={icon} />
					{key}
				</li>
			))}
		</ul>
	),
};

/** As a dialog title shows it. */
export const Title: Story = { render: () => <ImportExportTitle title="Wowhead Import" icon={IMPORT_EXPORT_ICONS.wowhead} /> };
