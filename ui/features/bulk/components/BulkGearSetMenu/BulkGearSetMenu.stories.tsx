import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { refName } from '../../model/builds/saved_refs';
import { BulkGearSetMenuView } from './BulkGearSetMenu';

const options = (labels: readonly string[], worn: string | null) => labels.map(label => ({ key: label, label, active: label === worn, onSelect: fn() }));
const PRESETS = ['Pre-BiS (Fury)', 'Pre-BiS (Fury 2H)', 'Pre-BiS (Arms)'];
const SAVED = ['Karazhan farm', 'Fire resistance'];

const meta = {
	title: 'Features/Bulk/BulkGearSetMenu',
	component: BulkGearSetMenuView,
	tags: ['autodocs'],
	args: { presets: options(PRESETS, 'Pre-BiS (Fury)'), saved: options(SAVED, null) },
} satisfies Meta<typeof BulkGearSetMenuView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The worn gear is a preset: the button names it, and the menu marks it. */
export const PresetWorn: Story = {};

/** The worn gear matches no set, so the button reads "Custom". */
export const NoSetWorn: Story = { args: { presets: options(PRESETS, null) } };

/** A spec with no gear presets lists the saved sets alone. */
export const SavedSetsOnly: Story = { args: { presets: [], saved: options(SAVED, 'Fire resistance') } };

const PHASED = [1, 2].map(phase => refName({ name: 'BIS', preset: true, group: 'Fury', phase }));

/** TBC presets repeat a name across phases, so each row names its phase. */
export const PhasedPresets: Story = { args: { presets: options(PHASED, PHASED[1]) } };

/** The sim is not ready: the button does not open. */
export const Disabled: Story = { args: { disabled: true } };
