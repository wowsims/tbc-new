import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { DropsTargetFieldView } from './DropsTargetField';

const meta = {
	title: 'Features/Bulk/BulkSettings/DropsTargetField',
	component: DropsTargetFieldView,
	tags: ['autodocs'],
	args: { value: 0.1, onChange: fn() },
} satisfies Meta<typeof DropsTargetFieldView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
