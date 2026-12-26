import type { Meta, StoryObj } from '@storybook/react-vite';

import { MissingPageFile } from './MissingPageFile';

const meta = { title: 'App/MissingPageFile', component: MissingPageFile, tags: ['autodocs'] } satisfies Meta<typeof MissingPageFile>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
