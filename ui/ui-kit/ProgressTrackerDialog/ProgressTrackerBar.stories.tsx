import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';

import { ProgressTrackerBar, type ProgressTrackerBarProps } from './ProgressTrackerBar';

// Steps of uneven size every 100 ms, as a run's reports come, starting over once full.
const MovingBar = (props: ProgressTrackerBarProps) => {
	const [progress, setProgress] = useState(0);
	useEffect(() => {
		const timer = setInterval(() => setProgress(p => (p >= 1 ? 0 : Math.min(1, p + 0.005 + Math.random() * 0.02))), 100);
		return () => clearInterval(timer);
	}, []);
	return <ProgressTrackerBar {...props} progress={progress} readout={`${Math.round(progress * 3700)} / 3700`} />;
};

const meta = {
	title: 'Kit/ProgressTrackerBar',
	component: ProgressTrackerBar,
	tags: ['autodocs'],
	args: { running: true, progress: 0.4, title: 'Running high iteration rounds', readout: '10/26' },
	argTypes: {
		variant: { control: 'inline-radio', options: ['bar', 'line'] },
		progress: { control: { type: 'range', min: 0, max: 1, step: 0.05 } },
	},
} satisfies Meta<typeof ProgressTrackerBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Bar: Story = {};

/** A Target ± run: the readout is the ± reached against the target, while the fill follows the iterations. */
export const TargetPrecision: Story = {
	args: { title: undefined, progress: 0.67, readout: '±0.313% → 0.20%' },
};

/** A Target ± run before its first step, which has no ± and no fraction yet: a pulsing track. */
export const TargetPrecisionStarting: Story = {
	args: { title: undefined, progress: undefined, pulse: true, readout: 'calculating' },
};

/** The fill glides from one report to the next. With reduced motion it steps. */
export const Moving: Story = {
	args: { title: 'Running' },
	render: args => <MovingBar {...args} />,
};

/** Done, at 40% and not started, as the lines along the bottom of three table rows. */
export const Line: Story = {
	args: { variant: 'line', title: undefined, readout: undefined, label: 'Run progress' },
	render: args => (
		<div className="flex w-80 flex-col gap-4 bg-surface p-4">
			{[1, args.progress, 0].map((progress, index) => (
				<div key={index} className="relative h-8 border-b border-b-white/20">
					<ProgressTrackerBar {...args} progress={progress} className="absolute inset-x-0 -bottom-px" />
				</div>
			))}
		</div>
	),
};
