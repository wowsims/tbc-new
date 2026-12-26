import { SimSettingCategories } from '@sim/constants/sim_settings';
import { LinkImportPrompt } from '@sim/state/link_import_prompt';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { withSimHost } from '@testing/storybook/fixtures/models';
import { useState } from 'react';
import { fn } from 'storybook/test';

import { LinkImportDialog } from './LinkImportDialog';

const { Gear, Talents, Rotation, UISettings } = SimSettingCategories;

// Import and Cancel clear the prompt, as the real `resolve` does, so the dialog closes.
const Offer = ({ categories }: { categories: SimSettingCategories[] }) => {
	const [prompt] = useState(() => {
		const created = new LinkImportPrompt();
		const resolve = fn();
		created.offer({
			categories,
			resolve: selected => {
				resolve(selected);
				created.clear();
			},
		});
		return created;
	});
	return <LinkImportDialog prompt={prompt} />;
};

const meta = {
	title: 'Features/ImportExport/Components/LinkImportDialog',
	component: LinkImportDialog,
	tags: ['autodocs'],
	decorators: [withSimHost()],
	args: { prompt: new LinkImportPrompt() },
	argTypes: { prompt: { control: false } },
} satisfies Meta<typeof LinkImportDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

/** A sim link that changes gear, talents and rotation. */
export const ThreeCategories: Story = { render: () => <Offer categories={[Gear, Talents, Rotation]} /> };

/** A hand-written link can carry the UI settings category, which the exporter has no entry for. */
export const WithUiSettings: Story = { render: () => <Offer categories={[Gear, UISettings]} /> };
