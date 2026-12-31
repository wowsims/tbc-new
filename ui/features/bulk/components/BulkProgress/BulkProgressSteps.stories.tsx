import i18n from '@i18n/config';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ProgressTrackerDialog, type ProgressTrackerHandle } from '@ui-kit/ProgressTrackerDialog';

import { BulkIterationsView } from './BulkIterations';
import { BulkProgressSteps } from './BulkProgressSteps';

const CURRENT_ENCOUNTER = { encounter: i18n.t('bulk_tab.settings.encounters.current'), encounterSummary: '3:00 ±5s · 1 target' };
const DEFAULT_60 = { encounter: 'Default - 60', encounterSummary: '5:00 ±30s · 3 targets' };
const CURRENT_GROUP = {
	settings: i18n.t('bulk_tab.results.current_settings'),
	talents: i18n.t('bulk_tab.results.current_talents'),
	rotation: i18n.t('bulk_tab.results.current_rotation'),
};
const FURY_GROUP = { settings: 'Pre-BiS - Fury', talents: 'Fury', rotation: 'Fury' };
const ARMS_GROUP = { settings: 'Pre-BiS - Arms', talents: 'Arms', rotation: 'Arms - Autocast on use' };
const ROWS = [CURRENT_ENCOUNTER, DEFAULT_60].flatMap(encounter => [CURRENT_GROUP, FURY_GROUP, ARMS_GROUP].map(group => ({ ...encounter, ...group })));

const pushProgress = (handle: ProgressTrackerHandle | null) =>
	handle?.setProgress({ title: i18n.t('bulk_tab.progress.narrow_step', { left: 26, goal: 5 }), current: 233, total: 1000, readout: '23%' });

const meta = {
	title: 'Features/Bulk/BulkProgressSteps',
	component: BulkProgressSteps,
	tags: ['autodocs'],
	args: { rows: ROWS, running: 1, progress: 0.4 },
} satisfies Meta<typeof BulkProgressSteps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MidRun: Story = {};

/** A Gear batch with a Target ± sorting its shown rows: the widest ± among them and the baseline in place of the iterations. */
export const SortingWithTargetDialog: Story = {
	render: () => (
		<ProgressTrackerDialog
			open
			title={i18n.t('bulk_tab.progress.titles.builds')}
			state={{
				stage: 'sim',
				message: (
					<BulkIterationsView
						iterations={{ completed: 64_900, total: 116_900 }}
						precision={i18n.t('sidebar.precision.running', { error: '0.31', target: '0.20' })}
					/>
				),
			}}
			hasProgressBar
			onCancel={() => {}}
			ref={handle =>
				handle?.setProgress({
					title: i18n.t('bulk_tab.progress.sort_step', { count: 5 }),
					current: 600,
					total: 1000,
					readout: '60%',
					secondsRemaining: 42,
				})
			}
		/>
	),
};

/** A Builds batch in the progress dialog, a row per encounter and bundle group: one done, one 40% through, the rest pending. */
export const BuildsDialog: Story = {
	render: args => (
		<ProgressTrackerDialog
			open
			title={i18n.t('bulk_tab.progress.titles.builds')}
			state={{ stage: 'running' }}
			hasProgressBar
			belowBar={<BulkProgressSteps {...args} />}
			onCancel={() => {}}
			ref={pushProgress}
		/>
	),
};
