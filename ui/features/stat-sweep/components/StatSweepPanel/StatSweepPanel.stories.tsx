import { PrecisionOptions } from '@features/components/PrecisionOptions';
import i18n from '@i18n/config';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { HIT_RATING, makeHitSweepPoints, SWEEP_HISTORY_BATCHES, sweepSeries } from '@testing/storybook/fixtures/stat-sweep';
import { fn } from 'storybook/test';

import { StatSweepChart } from '../StatSweepChart';
import { StatSweepHistory } from '../StatSweepHistory';
import { StatSweepPanel } from './StatSweepPanel';

const precisionText = (key: string) => i18n.t(`sidebar.buttons.stat_sweep.precision.${key}`, { metric: i18n.t('sidebar.results.metrics.dps.label') });

const meta = {
	title: 'Features/StatSweep/StatSweepPanel',
	component: StatSweepPanel,
	tags: ['autodocs'],
	args: {
		statOptions: [
			{ value: 'stat-hit', label: 'Hit' },
			{ value: 'stat-crit', label: 'Crit' },
			{ value: 'stat-agility', label: 'Agility' },
		],
		stats: ['stat-hit', 'stat-crit'],
		onStatsChange: fn(),
		range: 100,
		onRangeChange: fn(),
		step: 10,
		onStepChange: fn(),
		stepNotes: [],
		precision: (
			<PrecisionOptions
				value={{ precisionMode: 'iterations', iterations: 0, target: 1, maxIterationMultiplier: 0 }}
				onChange={fn()}
				defaultIterations={10000}
				idPrefix="stat-sweep-precision"
				text={precisionText}
				maxDecimalDigits={2}
			/>
		),
		chart: <StatSweepChart series={[]} metric="dps" metrics={['dps', 'tps']} onMetricChange={fn()} showSpread onShowSpreadChange={fn()} />,
		history: <StatSweepHistory batches={SWEEP_HISTORY_BATCHES} onOverlayChange={fn()} onDelete={fn()} />,
		running: false,
	},
	argTypes: { statOptions: { control: false }, precision: { control: false }, chart: { control: false }, history: { control: false } },
} satisfies Meta<typeof StatSweepPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const Running: Story = {
	args: {
		running: true,
		chart: (
			<StatSweepChart
				series={[
					sweepSeries('current', HIT_RATING, 'Hit', 120, makeHitSweepPoints(120).slice(0, 7)),
					sweepSeries('hit-new', HIT_RATING, 'Hit', 90, makeHitSweepPoints(90), 1),
				]}
				metric="dps"
				metrics={['dps', 'tps']}
				onMetricChange={fn()}
				showSpread
				onShowSpreadChange={fn()}
			/>
		),
	},
	parameters: { smoke: false, smokeReason: 'chart.js needs a canvas' },
};

/** Expertise only counts in whole points, so it runs at a larger step than the one entered. */
export const StepNote: Story = {
	args: {
		statOptions: [{ value: 'stat-expertise', label: 'Expertise' }],
		stats: ['stat-expertise'],
		step: 1,
		stepNotes: [i18n.t('sidebar.buttons.stat_sweep.min_step_note', { stat: 'Expertise', step: 4 })],
	},
};
