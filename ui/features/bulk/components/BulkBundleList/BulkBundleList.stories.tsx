import { moveItem } from '@features/inputs/list_ids';
import i18n from '@i18n/config';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
	BROKEN_BUNDLE,
	brokenBundleRows,
	bundleListProps,
	DUPLICATE_BUNDLE,
	NAMED_BUNDLE,
	NAMED_DUPLICATE_BUNDLE,
	UNAVAILABLE_BUNDLE,
} from '@testing/storybook/fixtures/bulk-builds';
import { useState } from 'react';
import { expect, within } from 'storybook/test';

import { BulkBundleList, type BulkBundleListProps } from './BulkBundleList';

const meta = {
	title: 'Features/Bulk/BulkBundleList',
	component: BulkBundleList,
	tags: ['autodocs'],
	args: bundleListProps(),
	argTypes: {
		current: { control: false },
		rows: { control: false },
		testIds: { control: false },
	},
	decorators: [
		Story => (
			<div className="w-96">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof BulkBundleList>;

export default meta;
type Story = StoryObj<typeof meta>;

// The third and last bundles sim what the first one does, so they show unticked and cannot be ticked, and keep their
// handle, pencil and ×. The second and last are named: their label's tooltip lists their parts, after the last one's
// reason.
export const Default: Story = {
	play: async ({ canvasElement }) => {
		const box = within(canvasElement).getByRole('checkbox', { name: DUPLICATE_BUNDLE });
		await expect(box.getAttribute('aria-checked')).toBe('false');
		await expect(box.getAttribute('aria-disabled')).toBe('true');
		const row = box.closest<HTMLElement>('[data-testid="bulk-bundle"]')!;
		await expect(
			within(row)
				.getAllByRole('button')
				.map(button => (button as HTMLButtonElement).disabled),
		).toEqual([false, false, false]);
		const description = (name: string) => {
			const id = within(canvasElement).getByRole('checkbox', { name }).getAttribute('aria-describedby');
			return id ? canvasElement.ownerDocument.getElementById(id)!.textContent : null;
		};
		await expect(description(meta.args.rows[0].label)).toBeNull();
		const named = description(NAMED_BUNDLE)!;
		for (const part of ['Pre-BiS (Arms)', 'Arms', 'Arms APL', 'Pre-BiS - Arms']) await expect(named).toContain(part);
		const namedBox = within(canvasElement).getByRole('checkbox', { name: NAMED_BUNDLE });
		const edit = within(namedBox.closest<HTMLElement>('[data-testid="bulk-bundle"]')!).getByRole('button', {
			name: i18n.t('bulk_tab.builds.bundles.edit', { bundle: NAMED_BUNDLE }),
		});
		await expect(edit.getAttribute('aria-describedby')).toBe(namedBox.getAttribute('aria-describedby'));
		const namedDuplicate = description(NAMED_DUPLICATE_BUNDLE)!;
		await expect(namedDuplicate.startsWith(`${description(DUPLICATE_BUNDLE)}. `)).toBe(true);
		await expect(namedDuplicate).toContain('Fury APL');
	},
};

export const CurrentOnly: Story = { args: { rows: [] } };

// A bundle with a missing part shows unticked and cannot be ticked. Its problem shows under the label, with a Fix button
// when the problem can be fixed. A bundle whose part is only not available right now has the line and no button.
export const Broken: Story = {
	args: { rows: brokenBundleRows },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const box = canvas.getByRole('checkbox', { name: BROKEN_BUNDLE });
		await expect(box.getAttribute('aria-disabled')).toBe('true');
		await expect(box.getAttribute('aria-checked')).toBe('false');
		const fix = (bundle: string) => i18n.t('bulk_tab.builds.bundles.fix_label', { bundle });
		const row = (name: string) => within(canvas.getByRole('checkbox', { name }).closest<HTMLElement>('[data-testid="bulk-bundle"]')!);
		await expect(row(BROKEN_BUNDLE).getByRole('button', { name: fix(BROKEN_BUNDLE) })).toBeTruthy();
		await expect(row(UNAVAILABLE_BUNDLE).queryByRole('button', { name: fix(UNAVAILABLE_BUNDLE) })).toBeNull();
	},
};

const ReorderableList = (args: BulkBundleListProps) => {
	const [rows, setRows] = useState(args.rows);
	return (
		<BulkBundleList
			{...args}
			rows={rows}
			onMove={(key, to) =>
				setRows(
					moveItem(
						rows,
						rows.findIndex(row => row.key === key),
						to,
					),
				)
			}
		/>
	);
};

// Current bundle stays on top.
export const Reorder: Story = { render: args => <ReorderableList {...args} /> };
