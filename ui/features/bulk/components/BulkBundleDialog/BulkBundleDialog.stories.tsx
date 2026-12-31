import i18n from '@i18n/config';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { bundleDialogProps } from '@testing/storybook/fixtures/bulk-builds';

import { refName } from '../../model/builds/saved_refs';
import { BulkBundleDialogView } from './BulkBundleDialog';

const meta = {
	title: 'Features/Bulk/BulkBundleDialog',
	component: BulkBundleDialogView,
	tags: ['autodocs'],
	args: bundleDialogProps(),
	argTypes: { pickers: { control: false } },
} satisfies Meta<typeof BulkBundleDialogView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every picker on Current keeps Save off. The empty name shows the label the picks give the bundle. */
export const NewBundle: Story = {};

export const EditBundle: Story = {
	args: bundleDialogProps({
		title: i18n.t('bulk_tab.builds.bundles.dialog_edit'),
		picks: { gearSet: 1, talents: 1, rotation: 1, character: 1, consumables: 1, buffs: 1 },
		name: 'Fury raid',
	}),
};

/** Another bundle's label as the name keeps Save off and says so under the field. */
export const NameTaken: Story = {
	args: bundleDialogProps({ picks: { gearSet: 2, talents: 2, rotation: 2, character: 2, consumables: 3, buffs: 2 }, name: 'Current bundle', taken: true }),
};

/** A part no option holds keeps its name, marked missing, and keeps Save off until a replacement is picked. */
export const MissingPart: Story = {
	args: bundleDialogProps({
		title: i18n.t('bulk_tab.builds.bundles.dialog_edit'),
		picks: { gearSet: 1, rotation: 1, character: 1 },
		name: 'Orc Arms',
		missing: true,
	}),
};

/** The replacement offers the same repair to the other bundles missing the part. */
export const MissingPartReplaced: Story = {
	args: bundleDialogProps({
		title: i18n.t('bulk_tab.builds.bundles.dialog_edit'),
		picks: { gearSet: 1, rotation: 1, character: 1 },
		name: 'Orc Arms',
		missing: true,
		replacedFor: 2,
	}),
};

const phased = [1, 2].map(phase => {
	const value = { name: 'BIS', preset: true, group: 'Fury', phase };
	return { value, label: refName(value) };
});

/** A gear preset's name repeats across phases, so its pick names the phase. */
export const PhasedGearSet: Story = {
	args: {
		pickers: bundleDialogProps().pickers.map(picker => (picker.id === 'gearSet' ? { ...picker, options: phased, value: phased[1].value } : picker)),
	},
};
