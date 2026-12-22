import type { Meta, StoryObj } from '@storybook/react-vite';
import { Dialog } from '@ui-kit/Dialog';
import { expect, userEvent, within } from 'storybook/test';

import { type ImportExportDialogProps, ImportExportKind } from '../import_export';
import { ImportExportItem } from './ImportExportItem';
import { ImportExportMenu } from './ImportExportMenu';

const stubDialog = (title: string) => {
	const StubDialog = ({ open, onOpenChange }: ImportExportDialogProps) => (
		<Dialog open={open} onOpenChange={onOpenChange} title={title}>
			<p>{title} dialog body</p>
		</Dialog>
	);
	return StubDialog;
};

const meta = {
	title: 'App/Header/Components/ImportExportMenu',
	component: ImportExportMenu,
	tags: ['autodocs'],
	args: {
		kind: ImportExportKind.Import,
		icon: 'download',
		title: 'Import',
		children: [
			<ImportExportItem key="json" label="JSON" icon={{ name: 'file-code' }} dialog={stubDialog('JSON Import')} />,
			<ImportExportItem
				key="60u"
				label="Sixty Upgrades"
				icon={{ image: '/tbc/assets/img/sixty_upgrades_logo.png' }}
				dialog={stubDialog('Sixty Upgrades Import')}
			/>,
			<ImportExportItem key="addon" label="Addon" icon={{ image: '/tbc/assets/img/WoW-Simulator-Icon.png' }} dialog={stubDialog('Addon Import')} />,
		],
	},
	argTypes: { children: { control: false } },
	decorators: [
		Story => (
			<div className="flex list-none items-end pl-0 font-bold">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ImportExportMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Import: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByTestId('import-link'));
		const items = await within(canvasElement.ownerDocument.body).findAllByTestId('sim-dropdown-item');
		await expect(items.map(item => item.textContent)).toEqual(['JSON', 'Sixty Upgrades', 'Addon']);
	},
};

export const Export: Story = {
	args: {
		kind: ImportExportKind.Export,
		icon: 'right-from-bracket',
		title: 'Export',
		children: [
			<ImportExportItem key="link" label="Link" icon={{ name: 'link' }} dialog={stubDialog('Link Export')} />,
			<ImportExportItem key="json" label="JSON" icon={{ name: 'file-code' }} dialog={stubDialog('JSON Export')} />,
		],
	},
};
