import { InputType, Target as TargetProto, TargetInput } from '@generated/proto/common';
import type { Encounter } from '@sim/raid/encounter';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeDynamicBossTarget, makeStoryEncounter } from '@testing/storybook/fixtures/encounter';
import { expect, within } from 'storybook/test';

import { useShownTargetInputs } from '../../hooks/useShownTargetInputs';
import { TargetInputsPicker } from './TargetInputsPicker';

const target = TargetProto.create({
	targetInputs: [
		TargetInput.create({ label: 'Stacks', tooltip: 'Stacks at pull', inputType: InputType.Number, numberValue: 3 }),
		TargetInput.create({ label: 'Enraged', tooltip: 'Starts enraged', inputType: InputType.Bool, boolValue: true }),
		TargetInput.create({ label: 'Phase', tooltip: 'Starting phase', inputType: InputType.Enum, enumValue: 1, enumOptions: ['One', 'Two'] }),
	],
});

const Picker = ({ encounter }: { encounter: Encounter }) => {
	const { fields, flags } = useShownTargetInputs(encounter, 0);
	return (
		<div className="flex max-w-90 flex-col gap-2">
			<TargetInputsPicker encounter={encounter} targetIndex={0} inputs={[...fields, ...flags]} />
		</div>
	);
};

const meta = {
	title: 'Features/Encounter/TargetsPicker/Components/TargetInputsPicker',
	component: Picker,
	tags: ['autodocs'],
	args: { encounter: makeStoryEncounter([target]) },
	argTypes: { encounter: { control: false } },
} satisfies Meta<typeof Picker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One picker per declared input, dispatched on its type. The Bool input's checkbox comes at the xs size its config sets. */
export const Default: Story = {};

/** The Dynamic Boss preset's inputs. */
export const DynamicAdds: Story = {
	args: { encounter: makeStoryEncounter([makeDynamicBossTarget()]) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getAllByTestId('target-input-picker-root')).toHaveLength(6);
		await expect(canvas.getByText('Apply debuffs to adds')).toBeInTheDocument();
	},
};
