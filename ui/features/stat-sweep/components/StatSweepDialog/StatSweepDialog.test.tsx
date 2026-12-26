// Driven through the sidebar action as a user does. The sim and the history store are stubbed. The settings, the store
// and the run flags are real.
import { ErrorOutcomeType, PrecisionMetric, StatSweepLane, StatSweepTarget } from '@generated/proto/api';
import { Class, PseudoStat, Spec, Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { StatSweepPoint, StatSweepRecord } from '@sim/cache/stat_sweep_history';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { UnitStat } from '@sim/proto/stats';
import type { StatSweepSettings } from '@sim/settings/stat_sweep_settings';
import type { IndividualSimHost } from '@sim/sim_host';
import { RequestTypes } from '@sim/sim_signal_manager';
import { patchSlice, type SimStore } from '@sim/state/sim_store';
import { formatDurationSeconds } from '@sim/utils/format';
import { fakeCharts } from '@testing/chart-js-mock';
import { makeHitSweepPoints, makeStatSweepHost, makeSweepLane, type SweepLaneRun, sweepStepDps } from '@testing/storybook/fixtures/stat-sweep';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { PortalContainerContext } from '@ui-kit/hooks/usePortalContainer';
import { toastManager } from '@ui-kit/Toast';
import type { ChartOptions, Plugin } from 'chart.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { StatSweepAction } from '../StatSweepAction';

// happy-dom has no IndexedDB.
const history = vi.hoisted(() => ({
	listRuns: vi.fn(async (_specId: number) => [] as StatSweepRecord[]),
	saveRun: vi.fn(async (_run: StatSweepRecord) => {}),
	deleteRuns: vi.fn(async (_ids: readonly string[]) => {}),
}));
vi.mock('@sim/cache/stat_sweep_history', () => history);
vi.mock('chart.js', async () => (await import('@testing/chart-js-mock')).chartJsMock);
// The chart draws on first render, without waiting on the lazy load the page does.
vi.mock('../../../../shared/lazy_charts', () => import('react-chartjs-2'));
const download = vi.hoisted(() => vi.fn());
vi.mock('@ui-kit/utils/dom', async importOriginal => ({ ...(await importOriginal<typeof import('@ui-kit/utils/dom')>()), downloadString: download }));
vi.mock('../../../../tracking/utils', () => ({ trackPageView: vi.fn(), trackEvent: vi.fn(), trackSimOutcome: vi.fn() }));

const STRENGTH = UnitStat.fromStat(Stat.StatStrength);
const AGILITY = UnitStat.fromStat(Stat.StatAgility);
const CRIT_RATING = UnitStat.fromStat(Stat.StatMeleeCritRating);

type Datum = { x: number; y: number; point: StatSweepPoint };
type Dataset = { label: string; data: Datum[] } & Record<string, unknown>;
type FakeChart = { config: { data: { datasets: Dataset[] }; options: ChartOptions<'line'>; plugins: Array<Plugin<'line'>> } };
const charts = fakeCharts as FakeChart[];
const lastChart = () => charts[charts.length - 1].config;

const rootElem = document.createElement('div');
let store: SimStore;
let settings: StatSweepSettings;
let host: IndividualSimHost<any>;
let simulateLane: Mock<(options: SweepLaneRun) => Promise<object>>;
let abortType: Mock<(typeMask: number) => Promise<void>>;

// The sweep is a power tool, so most cases turn them on.
const setup = (simDisabled = false, showPowerTools = true) => {
	abortType = vi.fn(async () => {});
	simulateLane = vi.fn(async (options: SweepLaneRun) => makeSweepLane(options.iterations, sweepStepDps(options)));
	({ host, store, settings } = makeStatSweepHost({ simulateLane: simulateLane as never, abortType, simDisabled, showPowerTools }));
	// Most cases run a fixed count. The Target ± cases pick their mode themselves.
	settings.set({ precisionMode: 'iterations' });
};

// Settles the sim's init, which enables the action.
const renderAction = async () => {
	document.body.appendChild(rootElem);
	render(
		<PortalContainerContext value={rootElem}>
			<SimHostProvider host={host}>
				<StatSweepAction settings={settings} />
			</SimHostProvider>
		</PortalContainerContext>,
	);
	await act(async () => {});
};

const action = () => screen.queryByRole<HTMLButtonElement>('button', { name: i18n.t('sidebar.buttons.stat_sweep.title') });
const openDialog = async () => {
	await renderAction();
	await act(async () => {
		fireEvent.click(action()!);
	});
};

const dialog = () => rootElem.querySelector('[data-testid="stat-sweep-dialog"]');
const runButton = () => screen.getByRole<HTMLButtonElement>('button', { name: i18n.t('sidebar.buttons.stat_sweep.run') });
const run = async () => {
	await act(async () => {
		fireEvent.click(runButton());
	});
};
const tracker = () => rootElem.querySelector('[data-testid="stat-sweep-progress-dialog"]');
const bonusOf = (call: [SweepLaneRun], stat: Stat) => call[0].bonusStats.getStat(stat);
const strengthSteps = () => simulateLane.mock.calls.map(call => bonusOf(call, Stat.StatStrength));
const saved = (index = 0) => history.saveRun.mock.calls[index][0];
const metricLabel = (metric: string) => i18n.t(`sidebar.results.metrics.${metric}.label`);
const metricToggle = () => within(rootElem.querySelector<HTMLElement>('[data-testid="stat-sweep-metric"]')!);
const pressedMetric = () =>
	metricToggle()
		.getAllByRole('button')
		.find(button => button.getAttribute('aria-pressed') === 'true')?.textContent;
const precisionMode = (mode: 'iterations' | 'target') =>
	// Also behind the modal progress dialog.
	screen.getByRole<HTMLButtonElement>('button', { name: `common.precision.mode_${mode}`, hidden: true });
const HISTORY_EYE = /^sidebar\.buttons\.stat_sweep\.history\.(show|hide|show_hidden)$/;
// The eyes also include the runs inside a closed batch. A batch's own eye is the one whose nearest row is the batch's.
const eyes = (inBatch: boolean) =>
	screen
		.getAllByRole<HTMLButtonElement>('button', { name: HISTORY_EYE, hidden: true })
		.filter(eye => eye.closest('li')!.matches('[data-testid="stat-sweep-history-batch"]') === inBatch);
const drawnState = (eye: HTMLElement) => eye.getAttribute('aria-pressed');
// Each run's eye, in list order.
const overlayTicks = () => eyes(false).map(drawnState);
const batchTicks = () => eyes(true).map(drawnState);
const batchEye = (index = 0) => eyes(true)[index];
const runEye = (index: number) => eyes(false)[index];
// The title is the first text of the header button, which also holds the chevron and the date.
const batchLabels = () =>
	[...rootElem.querySelectorAll('[data-testid="stat-sweep-history-batch"] > button[aria-expanded] > span:first-of-type')].map(title => title.textContent);
const deleteButtons = (key: 'delete' | 'delete_batch') => screen.getAllByRole('button', { name: `sidebar.buttons.stat_sweep.history.${key}`, hidden: true });
const STRENGTH_NAME = STRENGTH.getFullName(Class.ClassWarrior);
const AGILITY_NAME = AGILITY.getFullName(Class.ClassWarrior);
const expanders = () => screen.getAllByRole('button').filter(button => button.matches('[data-testid="stat-sweep-history-batch"] > button'));
// Every metric stops at 1010 DPS, which Strength reaches at +10: Go names +10 the capped step and drops the steps above
// +30, the second repeat.
const cappedAtTen = () =>
	simulateLane.mockImplementation(async options => {
		const strength = options.bonusStats.getStat(Stat.StatStrength);
		if (strength > 30) return StatSweepLane.create({ dropped: true });
		return StatSweepLane.create({ ...makeSweepLane(options.iterations, Math.min(sweepStepDps(options), 1010)), capped: strength === 10 });
	});
const storedRun = (id: string, createdAt: number, colorSlot: number, batchId?: string, unitStat = STRENGTH): StatSweepRecord => ({
	id,
	createdAt,
	specId: Spec.SpecUnknown,
	label: id,
	colorSlot,
	unitStat: unitStat.toJson(),
	metric: 'dps',
	baseStatValue: 120,
	points: makeHitSweepPoints(120),
	...(batchId && { batchId, batchLabel: `${batchId} label` }),
});

beforeEach(() => {
	setup();
	charts.length = 0;
	history.listRuns.mockClear();
	history.saveRun.mockClear();
	history.deleteRuns.mockClear();
	download.mockClear();
});

describe('StatSweepDialog', () => {
	describe('the sidebar action', () => {
		it('shows as an icon button named for the tool, and opens the dialog', async () => {
			await renderAction();

			expect(action()!.getAttribute('aria-label')).toBe('sidebar.buttons.stat_sweep.title');
			expect(dialog()).toBeNull();
			expect(history.listRuns).not.toHaveBeenCalled();
			await act(async () => {
				fireEvent.click(action()!);
			});
			expect(dialog()).not.toBeNull();
			expect(history.listRuns).toHaveBeenCalledTimes(1);
		});

		it('stays hidden in a gear planner, which runs no sims', async () => {
			setup(true);
			await renderAction();

			expect(action()).toBeNull();
		});

		it('stays hidden without power tools, and shows once they are turned on', async () => {
			setup(false, false);
			await renderAction();
			expect(action()).toBeNull();

			await act(async () => patchSlice(store, 'ui', { showPowerTools: true }));
			expect(action()).not.toBeNull();
		});
	});

	it('runs each stat as one run with a lane per step in walk order at one seed, the step in its bonus stats, and saves every metric of each step', async () => {
		settings.set({ range: 20, step: 10 });
		settings.set({ iterations: 3000 });
		await openDialog();

		await run();

		expect(strengthSteps()).toEqual([0, 10, 20]);
		expect(simulateLane.mock.calls.map(call => [call[0].iterations, call[0].seed])).toEqual([
			[3000, 7],
			[3000, 7],
			[3000, 7],
		]);
		const { request } = simulateLane.mock.calls[0][0];
		expect([request.upwardLanes, request.metric, request.target, request.baseRequest!.simOptions!.iterations]).toEqual([
			3,
			PrecisionMetric.PrecisionMetricDps,
			undefined,
			3000,
		]);
		expect(new Set(simulateLane.mock.calls.map(call => call[0].request)).size).toBe(1);
		expect(history.saveRun).toHaveBeenCalledTimes(1);
		expect(saved().metric).toBe('dps');
		expect(saved().points.map(point => [point.statValue, point.metrics.dps.avg, point.metrics.dps.n])).toEqual([
			[0, 1000, 3000],
			[10, 1010, 3000],
			[20, 1020, 3000],
		]);
		expect(saved().points[1].metrics).toEqual({
			dps: { avg: 1010, stdev: 100, n: 3000 },
			hps: { avg: 10, stdev: 5, n: 3000 },
			tps: { avg: 2020, stdev: 400, n: 3000 },
			dtps: { avg: 1990, stdev: 300, n: 3000 },
			tmi: { avg: 10.1, stdev: 2, n: 3000 },
		});
		expect(saved().capped).toBeUndefined();
	});

	it("steps a percent stat by the percent its points of rating give at TBC's rates, plotting the step as the points", async () => {
		const shadowHit = UnitStat.fromPseudoStat(PseudoStat.PseudoStatSchoolHitPercentShadow);
		host.individualConfig.epPseudoStats = [shadowHit.getPseudoStat()];
		// 12.615385 spell hit rating is 1% spell hit.
		settings.set({ stats: [shadowHit], range: 25.23077, step: 12.615385 });
		await openDialog();

		await run();

		const rounded = (value: number) => Math.round(value * 1e6) / 1e6;
		expect(simulateLane.mock.calls.map(call => rounded(call[0].bonusStats.getUnitStat(shadowHit)))).toEqual([0, 1, 2]);
		expect(saved().points.map(point => [point.offset, rounded(point.bonus), rounded(point.statValue)])).toEqual([
			[0, 0, 0],
			[12.615385, 1, 1],
			[25.23077, 2, 2],
		]);
		expect(lastChart().data.datasets[2].data.map(datum => datum.x)).toEqual([0, 12.615385, 25.23077]);
	});

	it('steps a gear stat and a stat with no percent by the points entered, both plotted at the points', async () => {
		host.individualConfig.epStats = [Stat.StatStrength, Stat.StatMeleeCritRating];
		settings.set({ stats: [CRIT_RATING, STRENGTH], range: 20, step: 10 });
		await openDialog();

		await run();

		expect(simulateLane.mock.calls.map(call => [bonusOf(call, Stat.StatStrength), bonusOf(call, Stat.StatMeleeCritRating)])).toEqual([
			[0, 0],
			[10, 0],
			[20, 0],
			[0, 0],
			[0, 10],
			[0, 20],
		]);
		const runs = history.saveRun.mock.calls.map(call => call[0]);
		expect(runs.map(record => record.points.map(point => [point.offset, point.bonus]))).toEqual([
			[
				[0, 0],
				[10, 10],
				[20, 20],
			],
			[
				[0, 0],
				[10, 10],
				[20, 20],
			],
		]);
		expect(
			lastChart()
				.data.datasets.filter(dataset => dataset.role === 'line')
				.map(dataset => dataset.data.map(datum => datum.x)),
		).toEqual([
			[0, 10, 20],
			[0, 10, 20],
		]);
	});

	it('runs expertise rating at a whole expertise point when the step is smaller, and says so under the step', async () => {
		const expertise = UnitStat.fromStat(Stat.StatExpertiseRating);
		host.individualConfig.epStats = [Stat.StatStrength, Stat.StatExpertiseRating];
		settings.set({ stats: [expertise, STRENGTH], range: 8, step: 1 });
		await openDialog();

		expect(screen.getAllByTestId('stat-sweep-step-note').map(note => note.textContent)).toEqual(['sidebar.buttons.stat_sweep.min_step_note']);
		await run();

		// The fixture's totals are the bonus alone, so no step below 0 runs.
		const steps = (stat: Stat) => simulateLane.mock.calls.map(call => bonusOf(call, stat));
		expect(steps(Stat.StatStrength).slice(0, 9)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
		expect(steps(Stat.StatExpertiseRating).slice(9)).toEqual([0, 4, 8]);
	});

	it('takes a range and a step below a whole point', async () => {
		host.individualConfig.epStats = [Stat.StatMeleeCritRating];
		settings.set({ stats: [CRIT_RATING] });
		await openDialog();
		const enter = (field: 'range' | 'step', value: string) => {
			const input = screen.getByRole('textbox', { name: `sidebar.buttons.stat_sweep.${field}` });
			fireEvent.change(input, { target: { value } });
			fireEvent.blur(input);
		};
		enter('range', '1.5');
		enter('step', '0.5');

		expect(settings.values).toMatchObject({ range: 1.5, step: 0.5 });
		await run();
		expect(simulateLane.mock.calls.map(call => bonusOf(call, Stat.StatMeleeCritRating))).toEqual(expect.arrayContaining([0.5, 1.5]));
	});

	it('does not run a range smaller than a picked stat’s step, which would sim the current value only', async () => {
		const expertise = UnitStat.fromStat(Stat.StatExpertiseRating);
		host.individualConfig.epStats = [Stat.StatStrength, Stat.StatExpertiseRating];
		settings.set({ stats: [expertise], range: 3, step: 2 });
		await openDialog();

		expect(runButton().disabled).toBe(true);
	});

	describe('in the English text', () => {
		beforeAll(() => {
			i18n.addResourceBundle('en', 'translation', english, true, true);
		});
		afterAll(() => {
			i18n.removeResourceBundle('en', 'translation');
		});

		const tooltipTitleAt = (dataset: Dataset, added: number) => {
			const title = lastChart().options.plugins!.tooltip!.callbacks!.title! as unknown as (items: object[]) => string[];
			return title([{ raw: dataset.data.find(datum => datum.x === added)! }]);
		};
		const runDataset = (label: string) => lastChart().data.datasets.find(dataset => dataset.role === 'line' && dataset.label === label)!;
		const historyRows = () => [...rootElem.querySelectorAll('[data-testid="stat-sweep-history-batch"] ul li > span[title]')].map(row => row.textContent);
		const sweepCritAndStrength = async () => {
			host.individualConfig.epStats = [Stat.StatStrength, Stat.StatMeleeCritRating];
			settings.set({ stats: [CRIT_RATING, STRENGTH], range: 20, step: 10 });
			await openDialog();
			await run();
		};

		it('labels each run and the batch with the range in points', async () => {
			await sweepCritAndStrength();

			const runs = history.saveRun.mock.calls.map(call => call[0]);
			expect(runs.map(record => record.label)).toEqual(['Strength ±20', 'Melee Crit Rating ±20']);
			expect(runs.map(record => record.batchLabel)).toEqual(['Strength, Melee Crit Rating ±20', 'Strength, Melee Crit Rating ±20']);
		});

		it('reads a rating in the tooltip as the points added with no total, either side of the current value', async () => {
			history.listRuns.mockResolvedValueOnce([{ ...storedRun('crit', 1, 0, undefined, CRIT_RATING), label: 'Crit ±100' }]);
			await openDialog();

			expect(tooltipTitleAt(runDataset('Crit ±100'), 20)).toEqual(['Melee Crit Rating +20']);
			expect(tooltipTitleAt(runDataset('Crit ±100'), -20)).toEqual(['Melee Crit Rating -20']);
			expect(tooltipTitleAt(runDataset('Crit ±100'), 0)).toEqual(['Melee Crit Rating +0']);
		});

		it('keeps the total in the tooltip for a stat that has one, with the points added and the total in percent for a percent stat', async () => {
			const meleeHit = UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeHitPercent);
			host.individualConfig.epPseudoStats = [meleeHit.getPseudoStat()];
			// 15.769233 melee hit rating is 1% melee hit.
			settings.set({ stats: [STRENGTH, meleeHit], range: 15.769233, step: 15.769233 });
			await openDialog();
			await run();

			expect(tooltipTitleAt(runDataset('Strength ±15.769233'), 15.769233)).toEqual(['Strength 15.77 (+15.77)']);
			expect(tooltipTitleAt(runDataset('Melee Hit ±15.769233'), 15.769233)).toEqual(['Melee Hit 1% (+15.77)']);
		});

		it('lists where a stat capped in points', async () => {
			history.listRuns.mockResolvedValueOnce([
				{ ...storedRun('crit', 2, 1, 'sweep', CRIT_RATING), label: 'Crit ±100', capped: { offset: 30, bonus: 30 } },
				{ ...storedRun('strength', 1, 0, 'sweep'), label: 'Strength ±100', capped: { offset: 20, bonus: 20 } },
			]);
			await openDialog();

			expect(historyRows()).toEqual(['Strength ±100 (capped at +20)', 'Crit ±100 (capped at +30)']);
		});
	});

	it('stores an entered range and step, and the stats picked and removed by key', async () => {
		await openDialog();

		fireEvent.change(screen.getByLabelText('sidebar.buttons.stat_sweep.range'), { target: { value: '50' } });
		fireEvent.change(screen.getByLabelText('sidebar.buttons.stat_sweep.step'), { target: { value: '5' } });
		expect(settings.values).toMatchObject({ range: 50, step: 5 });

		expect(screen.getAllByTestId('multi-combo-box-chip').map(chip => chip.textContent)).toEqual([STRENGTH_NAME]);
		fireEvent.click(screen.getByRole('button', { name: 'sidebar.buttons.stat_sweep.stats.remove' }));
		expect(settings.values.stats).toEqual([]);
		expect(runButton().disabled).toBe(true);

		fireEvent.click(screen.getByTestId('multi-combo-box-trigger'));
		const agility = within(screen.getByTestId('multi-combo-box-list'))
			.getAllByRole('option')
			.find(option => option.textContent?.includes(AGILITY_NAME))!;
		fireEvent.click(agility);
		expect(settings.values.stats!.map(stat => stat.getKey())).toEqual([AGILITY.getKey()]);
	});

	it.each([
		['step', 'sidebar.buttons.stat_sweep.step'],
		['range', 'sidebar.buttons.stat_sweep.range'],
	])('disables Run while the %s is empty or 0, which would run only the current value', async (_field, label) => {
		await openDialog();
		expect(runButton().disabled).toBe(false);

		fireEvent.change(screen.getByLabelText(label), { target: { value: '' } });
		expect(runButton().disabled).toBe(true);

		fireEvent.change(screen.getByLabelText(label), { target: { value: '10' } });
		expect(runButton().disabled).toBe(false);

		fireEvent.change(screen.getByLabelText(label), { target: { value: '0' } });
		expect(runButton().disabled).toBe(true);
	});

	it('shows the band key while the spread is on, and hides it with the spread checkbox, which stores the pick', async () => {
		await openDialog();
		const bandKey = () => screen.queryByText(i18n.t('sidebar.buttons.stat_sweep.band_key', { metric: metricLabel('dps') }));
		expect(bandKey()).toBeTruthy();

		fireEvent.click(within(screen.getByTestId('stat-sweep-show-spread')).getByRole('checkbox'));
		expect(settings.values.showSpread).toBe(false);
		expect(bandKey()).toBeNull();

		fireEvent.click(within(screen.getByTestId('stat-sweep-show-spread')).getByRole('checkbox'));
		expect(settings.values.showSpread).toBe(true);
		expect(bandKey()).toBeTruthy();
	});

	it('stores the picked metric, and shows DPS while the stored one is not offered', async () => {
		act(() => patchSlice(store, 'ui', { showThreatMetrics: true }));
		await openDialog();

		fireEvent.click(metricToggle().getByRole('button', { name: metricLabel('tmi') }));
		expect(settings.values.metric).toBe('tmi');
		expect(pressedMetric()).toBe(metricLabel('tmi'));

		act(() => patchSlice(store, 'ui', { showThreatMetrics: false }));
		expect(pressedMetric()).toBe(metricLabel('dps'));
		expect(settings.values.metric).toBe('tmi');
	});

	describe('the chart', () => {
		it('plots each run over the stat added as a line in a band of ± one standard deviation, and the line alone with the spread off', async () => {
			settings.set({ range: 10, step: 10 });
			await openDialog();
			await run();

			const atTen = (datasets: Dataset[]) => datasets.map(dataset => dataset.data.find(datum => datum.x === 10)!.y);
			expect(lastChart().data.datasets[2].data.map(datum => datum.x)).toEqual([0, 10]);
			expect(atTen(lastChart().data.datasets)).toEqual([1110, 910, 1010]);
			expect(lastChart().options.plugins!.legend!.display).toBe(false);

			fireEvent.click(within(screen.getByTestId('stat-sweep-show-spread')).getByRole('checkbox'));
			expect(atTen(lastChart().data.datasets)).toEqual([1010]);
		});

		it('lists each run once in the legend from two runs on, and titles the tooltip with each stat total and the stat added', async () => {
			settings.set({ stats: [STRENGTH, AGILITY], range: 10, step: 10 });
			await openDialog();
			await run();

			const { data, options } = lastChart();
			expect(options.plugins!.legend!.display).toBe(true);
			const items = options.plugins!.legend!.labels!.generateLabels!({ data, isDatasetVisible: () => true } as never);
			expect(items.map(item => item.datasetIndex)).toEqual([2, 5]);
			const tooltipFilter = options.plugins!.tooltip!.filter!;
			const lines = data.datasets
				.map((_, datasetIndex) => datasetIndex)
				.filter(datasetIndex => tooltipFilter({ datasetIndex, dataset: data.datasets[datasetIndex] } as never, 0, [], {} as never));
			expect(lines).toEqual([2, 5]);

			// The newest run is drawn first.
			const expected = [AGILITY, STRENGTH].map(stat => `${stat.getFullName(Class.ClassWarrior)} 10 (+10)`);
			const title = options.plugins!.tooltip!.callbacks!.title! as unknown as (items: object[]) => string[];
			const at = (datasetIndex: number, added: number) => ({ raw: data.datasets[datasetIndex].data.find(datum => datum.x === added)! });
			const t = vi
				.spyOn(i18n, 't')
				.mockImplementation(
					((_key: string, values: { stat: string; total: number; added: string }) => `${values.stat} ${values.total} (${values.added})`) as never,
				);
			expect(title([at(2, 10), at(5, 10)])).toEqual(expected);
			t.mockRestore();
		});

		it('reads the hovered value and its ± as the sim card does, and marks each point from the cap on as capped', async () => {
			cappedAtTen();
			settings.set({ range: 40, step: 10 });
			await openDialog();
			await run();

			const { data, options } = lastChart();
			const label = options.plugins!.tooltip!.callbacks!.label! as unknown as (item: object) => string;
			const t = vi.spyOn(i18n, 't');
			const valueAt = (added: number) => {
				t.mockClear();
				label({ dataset: data.datasets[2], raw: data.datasets[2].data.find(datum => datum.x === added) });
				return t.mock.calls.find(([key]) => String(key).startsWith('sidebar.buttons.stat_sweep.tooltip_value'));
			};
			expect(valueAt(0)).toEqual(['sidebar.buttons.stat_sweep.tooltip_value', { value: (1000).toFixed(2), stdev: (100).toFixed(0) }]);
			expect([10, 20, 30].map(added => valueAt(added)![0])).toEqual([
				'sidebar.buttons.stat_sweep.tooltip_value_capped',
				'sidebar.buttons.stat_sweep.tooltip_value_capped',
				'sidebar.buttons.stat_sweep.tooltip_value_capped',
			]);
			t.mockRestore();
		});
	});

	it('saves the step the run names capped, with no point for a step dropped above it', async () => {
		cappedAtTen();
		settings.set({ range: 50, step: 10 });
		await openDialog();

		await run();

		expect(strengthSteps()).toEqual([0, 10, 20, 30, 40, 50]);
		expect(saved().points.map(point => point.statValue)).toEqual([0, 10, 20, 30]);
		expect(saved().capped).toEqual({ offset: 10, bonus: 10 });
		expect(screen.getByText('sidebar.buttons.stat_sweep.capped_label')).toBeTruthy();
	});

	it('runs by the picked metric and records it on the run', async () => {
		settings.set({ range: 10, step: 10 });
		settings.set({ metric: 'tps' });
		await openDialog();

		await run();

		expect(simulateLane.mock.calls[0][0].request.metric).toBe(PrecisionMetric.PrecisionMetricTps);
		expect(saved().metric).toBe('tps');
		expect(screen.getByTestId('stat-sweep-history-metric').textContent).toBe(metricLabel('tps'));
	});

	describe('the history', () => {
		it('unticks the earlier runs when a run starts, keeping every run of the new batch ticked', async () => {
			settings.set({ stats: [STRENGTH], range: 10, step: 10 });
			await openDialog();

			await run();
			expect(overlayTicks()).toEqual(['true']);

			act(() => settings.set({ stats: [AGILITY, STRENGTH] }));
			await run();
			expect(overlayTicks()).toEqual(['true', 'true', 'false']);
		});

		it('saves the runs of one sweep as one batch, listed under one header naming its stats in run order, each on a line of its tooltip', async () => {
			settings.set({ stats: [AGILITY, STRENGTH], range: 10, step: 10 });
			await openDialog();

			await run();

			const [first, second] = history.saveRun.mock.calls.map(call => call[0]);
			expect(first.batchId).toBeTruthy();
			expect(second.batchId).toBe(first.batchId);
			expect(second.batchLabel).toBe(first.batchLabel);
			expect(batchLabels()).toEqual([`${STRENGTH_NAME}, ${AGILITY_NAME}`]);
			expect(batchTicks()).toEqual(['true']);
			// The tooltip ignores a hover in the 50 ms after focus moves, as it does when the progress dialog closes.
			const tooltip = await vi.waitFor(() => {
				fireEvent.mouseEnter(expanders()[0]);
				return screen.getByRole('tooltip');
			});
			const statList = within(tooltip).getAllByRole('listitem');
			expect(statList.map(stat => stat.textContent)).toEqual([STRENGTH_NAME, AGILITY_NAME]);

			act(() => settings.set({ stats: [STRENGTH] }));
			await run();
			expect(saved(2).batchId).not.toBe(first.batchId);
			// The one-stat sweep gets a header of its own, open above the earlier sweep's closed one.
			expect(batchLabels()).toEqual([STRENGTH_NAME, `${STRENGTH_NAME}, ${AGILITY_NAME}`]);
			expect(expanders().map(button => button.getAttribute('aria-expanded'))).toEqual(['true', 'false']);
			expect(overlayTicks()).toEqual(['true', 'false', 'false']);
			expect(batchTicks()).toEqual(['true', 'false']);
		});

		it("draws and hides every run of a batch with the batch's eye, which reads mixed while only some are drawn", async () => {
			settings.set({ stats: [AGILITY, STRENGTH], range: 10, step: 10 });
			await openDialog();
			await run();

			fireEvent.click(runEye(1));
			expect(overlayTicks()).toEqual(['true', 'false']);
			expect(batchTicks()).toEqual(['mixed']);

			fireEvent.click(batchEye());
			expect(overlayTicks()).toEqual(['true', 'true']);
			expect(batchTicks()).toEqual(['true']);
			expect(lastChart().data.datasets).toHaveLength(6);

			fireEvent.click(batchEye());
			expect(overlayTicks()).toEqual(['false', 'false']);
			expect(batchTicks()).toEqual(['false']);
			expect(screen.getByRole<HTMLButtonElement>('button', { name: 'sidebar.buttons.stat_sweep.export_csv' }).disabled).toBe(true);
		});

		it('deletes one run inside a batch, and every run of a batch with its delete', async () => {
			history.listRuns.mockResolvedValueOnce([
				storedRun('third', 3, 2, 'sweep', AGILITY),
				storedRun('second', 2, 1, 'sweep'),
				storedRun('first', 1, 0, 'sweep', AGILITY),
				storedRun('older', 0, 3),
			]);
			await openDialog();
			expect(overlayTicks()).toEqual(['true', 'true', 'true', 'false']);

			fireEvent.click(deleteButtons('delete')[1]);
			expect(history.deleteRuns).toHaveBeenCalledExactlyOnceWith(['second']);
			expect(overlayTicks()).toEqual(['true', 'true', 'false']);
			expect(batchLabels()).toEqual([`${AGILITY_NAME}, ${AGILITY_NAME}`, STRENGTH_NAME]);

			history.deleteRuns.mockClear();
			fireEvent.click(deleteButtons('delete_batch')[0]);
			expect(history.deleteRuns).toHaveBeenCalledExactlyOnceWith(['first', 'third']);
			expect(overlayTicks()).toEqual(['false']);
			expect(batchLabels()).toEqual([STRENGTH_NAME]);
		});

		it('lists a run saved with no batch as a batch of its own, and opens only the newest batch', async () => {
			history.listRuns.mockResolvedValueOnce([
				storedRun('new-b', 5, 1, 'new', AGILITY),
				storedRun('new-a', 4, 0, 'new'),
				storedRun('unbatched', 3, 2),
				storedRun('old-b', 2, 4, 'old', AGILITY),
				storedRun('old-a', 1, 3, 'old'),
			]);
			await openDialog();

			expect(overlayTicks()).toEqual(['true', 'true', 'false', 'false', 'false']);
			expect(batchLabels()).toEqual([`${STRENGTH_NAME}, ${AGILITY_NAME}`, STRENGTH_NAME, `${STRENGTH_NAME}, ${AGILITY_NAME}`]);
			expect(expanders().map(button => button.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false']);
			// The closed batches' runs are not reachable.
			expect(screen.getAllByRole('button', { name: HISTORY_EYE })).toHaveLength(5);

			fireEvent.click(expanders()[1]);
			expect(expanders()[1].getAttribute('aria-expanded')).toBe('true');
			expect(screen.getAllByRole('button', { name: HISTORY_EYE })).toHaveLength(6);
			fireEvent.click(expanders()[2]);
			expect(screen.getAllByRole('button', { name: HISTORY_EYE })).toHaveLength(8);
			fireEvent.click(runEye(4));
			expect(batchTicks()).toEqual(['true', 'false', 'mixed']);
		});

		it('leaves the batches open or closed as they are when the newest is deleted, and opens only the newest when a newer sweep arrives', async () => {
			history.listRuns.mockResolvedValueOnce([
				storedRun('new-b', 6, 1, 'new', AGILITY),
				storedRun('new-a', 5, 0, 'new'),
				storedRun('mid-b', 4, 3, 'mid', AGILITY),
				storedRun('mid-a', 3, 2, 'mid'),
				storedRun('old-b', 2, 5, 'old', AGILITY),
				storedRun('old-a', 1, 4, 'old'),
			]);
			settings.set({ stats: [AGILITY, STRENGTH], range: 10, step: 10 });
			await openDialog();
			const opened = () => expanders().map(button => button.getAttribute('aria-expanded'));
			fireEvent.click(expanders()[2]);
			expect(opened()).toEqual(['true', 'false', 'true']);

			fireEvent.click(deleteButtons('delete_batch')[0]);
			expect(opened()).toEqual(['false', 'true']);

			await run();
			expect(opened()).toEqual(['true', 'false', 'false']);
		});

		it('keeps the history behind the progress dialog while a sweep runs, so no run can be deleted until it ends', async () => {
			history.listRuns.mockResolvedValueOnce([storedRun('older', 1, 0)]);
			let settleThird!: (result: object) => void;
			simulateLane
				.mockResolvedValueOnce(makeSweepLane(1000))
				.mockResolvedValueOnce(makeSweepLane(1000))
				.mockImplementationOnce(() => new Promise(resolve => (settleThird = resolve)));
			settings.set({ stats: [AGILITY, STRENGTH], range: 10, step: 10 });
			await openDialog();
			const deletes = (hidden: boolean) => screen.queryAllByRole('button', { name: 'sidebar.buttons.stat_sweep.history.delete_batch', hidden });

			await run();
			// The sweep's batch is listed with its finished Strength run, but only behind the modal progress dialog.
			expect(deletes(true)).toHaveLength(2);
			expect(deletes(false)).toHaveLength(0);

			await act(async () => {
				fireEvent.click(tracker()!.querySelector('[data-testid="progress-tracker-modal-cancel-btn"]')!);
			});
			await act(async () => {
				settleThird({ type: ErrorOutcomeType.ErrorOutcomeAborted, message: '' });
			});
			expect(tracker()).toBeNull();
			expect(deletes(false)).toHaveLength(2);
		});

		it('draws the newest saved run, overlays another when it is ticked, and deletes a run', async () => {
			history.listRuns.mockResolvedValueOnce([storedRun('new', 2, 0), storedRun('old', 1, 1)]);
			await openDialog();
			expect(overlayTicks()).toEqual(['true', 'false']);
			// A saved run's points sit at the stat added, not at its total, which starts at 120 here.
			const stored = makeHitSweepPoints(120);
			expect(stored[0].statValue).not.toBe(stored[0].offset);
			expect(lastChart().data.datasets[2].data.map(datum => datum.x)).toEqual(stored.map(point => point.offset));

			fireEvent.click(expanders()[1]);
			fireEvent.click(runEye(1));
			expect(overlayTicks()).toEqual(['true', 'true']);
			expect(lastChart().data.datasets.map(dataset => dataset.label)).toEqual(['new', 'new', 'new', 'old', 'old', 'old']);

			fireEvent.click(screen.getAllByRole('button', { name: 'sidebar.buttons.stat_sweep.history.delete' })[1]);
			expect(history.deleteRuns).toHaveBeenCalledExactlyOnceWith(['old']);
			expect(overlayTicks()).toEqual(['true']);
		});

		it('exports the drawn runs as CSV with every metric, and offers no export with nothing drawn', async () => {
			settings.set({ range: 10, step: 10 });
			await openDialog();
			const exportButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'sidebar.buttons.stat_sweep.export_csv' });
			expect(exportButton().disabled).toBe(true);

			await run();
			fireEvent.click(exportButton());

			expect(download).toHaveBeenCalledTimes(1);
			const [csv, fileName, mimeType] = download.mock.calls[0];
			const lines = csv.trim().split('\n');
			expect(lines).toHaveLength(3);
			expect(lines[0]).toBe('run,batch,stat,base_total,added,total,dps,dps_stdev,hps,hps_stdev,tps,tps_stdev,dtps,dtps_stdev,tmi,tmi_stdev,samples');
			expect(lines.slice(1).map((line: string) => line.split(',')[1])).toEqual([saved().batchLabel, saved().batchLabel]);
			expect([fileName, mimeType]).toEqual(['wowsims-stat-sweep.csv', 'text/csv']);
		});
	});

	describe('Target ±', () => {
		it("sends the target in the picked metric's units and Max to the run, which sizes each step", async () => {
			settings.set({ range: 10, step: 10 });
			settings.set({ metric: 'tps' });
			settings.set({ precisionMode: 'target', target: 20, maxIterationMultiplier: 4 });
			await openDialog();
			expect(rootElem.querySelector('label[for="stat-sweep-precision-target"]')!.textContent).toContain('sidebar.buttons.stat_sweep.precision.target');

			await run();

			const { request } = simulateLane.mock.calls[0][0];
			expect([request.metric, request.target]).toEqual([
				PrecisionMetric.PrecisionMetricTps,
				StatSweepTarget.create({ ci: 20, maxIterationMultiplier: 4 }),
			]);
			expect(saved().points[0].metrics.tps.n).toBe(1000);
		});

		it('disables Run while the target is empty, and enables it in iterations mode', async () => {
			settings.set({ precisionMode: 'target', target: 2 });
			await openDialog();
			expect(runButton().disabled).toBe(false);

			fireEvent.change(rootElem.querySelector('#stat-sweep-precision-target')!, { target: { value: '' } });
			expect(settings.values.target).toBe(0);
			expect(runButton().disabled).toBe(true);

			fireEvent.click(precisionMode('iterations'));
			expect(runButton().disabled).toBe(false);
		});
	});

	describe('the progress dialog', () => {
		it('shows the run across every step, and cancels it there, keeping the finished steps', async () => {
			const toast = vi.spyOn(toastManager, 'add');
			let settleSecond!: (result: object) => void;
			simulateLane.mockResolvedValueOnce(makeSweepLane(1000)).mockImplementationOnce(options => {
				options.onProgress({ completedIterations: 250, totalIterations: 1000 } as never);
				return new Promise(resolve => (settleSecond = resolve));
			});
			settings.set({ range: 20, step: 10 });
			await openDialog();
			// The progress dialog is modal, so the button is found before it opens.
			const runAgain = runButton();

			await run();
			// The second of three steps, a quarter done: the bar reads across the whole run.
			expect(tracker()!.querySelector('[data-testid="progress-tracker-modal-progress-title"]')!.textContent).toBe('sidebar.buttons.stat_sweep.progress');
			expect(tracker()!.querySelector('[data-testid="progress-tracker-modal-progress-text"]')!.textContent).toBe('1250/3000');
			expect(runAgain.disabled).toBe(true);

			abortType.mockClear();
			await act(async () => {
				fireEvent.click(tracker()!.querySelector('[data-testid="progress-tracker-modal-cancel-btn"]')!);
			});
			expect(abortType).toHaveBeenCalledExactlyOnceWith(RequestTypes.StatSweep);
			await act(async () => {
				settleSecond({ type: ErrorOutcomeType.ErrorOutcomeAborted, message: '' });
			});

			expect(tracker()).toBeNull();
			expect(simulateLane).toHaveBeenCalledTimes(2);
			expect(saved().points).toHaveLength(1);
			expect(toast).not.toHaveBeenCalled();
			toast.mockRestore();
		});

		it('titles a run with its stat and reads out a Target ± run’s widest ± against the target in the metric’s unit, the target alone before a ±, with the bar on the iterations', async () => {
			let report!: (progress: { completedIterations: number; precisionError?: number }) => void;
			let settleFirst!: (result: object) => void;
			simulateLane.mockImplementationOnce(options => {
				report = options.onProgress;
				return new Promise(resolve => (settleFirst = resolve));
			});
			settings.set({ range: 10, step: 10, precisionMode: 'target', target: 2 });
			i18n.addResourceBundle('en', 'translation', english, true, true);
			try {
				await openDialog();
				await run();
				const text = (part: 'title' | 'text') => tracker()!.querySelector(`[data-testid="progress-tracker-modal-progress-${part}"]`)!.textContent;
				const shown = () => [text('title'), text('text')];

				act(() => report({ completedIterations: 0 }));
				expect(shown()).toEqual(['Strength (1 / 1)', '→ 2.00 DPS']);
				act(() => report({ completedIterations: 300, precisionError: 3.456 }));
				expect(shown()).toEqual(['Strength (1 / 1)', '±3.456 → 2.00 DPS']);
				// The first of two steps, 300 of its 1,000 iterations done: 0.15 of the stat's 2,000.
				expect(tracker()!.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('0.15');

				await act(async () => {
					fireEvent.click(tracker()!.querySelector('[data-testid="progress-tracker-modal-cancel-btn"]')!);
				});
				await act(async () => {
					settleFirst({ type: ErrorOutcomeType.ErrorOutcomeAborted, message: '' });
				});
			} finally {
				i18n.removeResourceBundle('en', 'translation');
			}
		});

		it('reads out the target from the first frame of a Target ± sweep, and names the next stat with no ± as it starts', async () => {
			let reportFirst!: (progress: { completedIterations: number; precisionError?: number }) => void;
			let settleFirst!: (result: object) => void;
			let settleThird!: (result: object) => void;
			simulateLane
				.mockImplementationOnce(options => {
					reportFirst = options.onProgress;
					return new Promise(resolve => (settleFirst = resolve));
				})
				.mockResolvedValueOnce(makeSweepLane(1000))
				.mockImplementationOnce(() => new Promise(resolve => (settleThird = resolve)));
			settings.set({ stats: [AGILITY, STRENGTH], range: 10, step: 10, precisionMode: 'target', target: 2 });
			i18n.addResourceBundle('en', 'translation', english, true, true);
			try {
				await openDialog();
				await run();
				const text = (part: 'title' | 'text') => tracker()!.querySelector(`[data-testid="progress-tracker-modal-progress-${part}"]`)!.textContent;
				const shown = () => [text('title'), text('text')];
				expect(shown()).toEqual(['Strength (1 / 2)', '→ 2.00 DPS']);

				act(() => reportFirst({ completedIterations: 300, precisionError: 3.456 }));
				expect(shown()).toEqual(['Strength (1 / 2)', '±3.456 → 2.00 DPS']);
				await act(async () => settleFirst(makeSweepLane(1000)));
				// The second stat's first lane runs and has reported nothing.
				expect(simulateLane).toHaveBeenCalledTimes(3);
				expect(shown()).toEqual(['Agility (2 / 2)', '→ 2.00 DPS']);

				await act(async () => {
					fireEvent.click(tracker()!.querySelector('[data-testid="progress-tracker-modal-cancel-btn"]')!);
				});
				await act(async () => settleThird({ type: ErrorOutcomeType.ErrorOutcomeAborted, message: '' }));
			} finally {
				i18n.removeResourceBundle('en', 'translation');
			}
		});

		it('lists the stats under the bar, the done ones ticked and the running one spinning', async () => {
			let settleFirst!: (result: object) => void;
			let settleSecond!: (result: object) => void;
			// Each stat runs two steps.
			simulateLane
				.mockImplementationOnce(() => new Promise(resolve => (settleFirst = resolve)))
				.mockResolvedValueOnce(makeSweepLane(1000))
				.mockImplementationOnce(() => new Promise(resolve => (settleSecond = resolve)));
			settings.set({ stats: [AGILITY, STRENGTH], range: 10, step: 10 });
			await openDialog();
			await run();
			const steps = () =>
				[...tracker()!.querySelectorAll('[data-testid="progress-step"]')].map(step => [
					step.textContent,
					step.getAttribute('data-state'),
					!!step.querySelector('[data-testid="progress-step-spinner"]'),
				]);

			expect(steps()).toEqual([
				[STRENGTH_NAME, 'running', true],
				[AGILITY_NAME, 'pending', false],
			]);
			await act(async () => settleFirst(makeSweepLane(1000)));
			expect(steps()).toEqual([
				[STRENGTH_NAME, 'done', false],
				[AGILITY_NAME, 'running', true],
			]);

			await act(async () => {
				fireEvent.click(tracker()!.querySelector('[data-testid="progress-tracker-modal-cancel-btn"]')!);
			});
			await act(async () => settleSecond({ type: ErrorOutcomeType.ErrorOutcomeAborted, message: '' }));
		});

		it('shows the time left beside the elapsed time once an iteration is done, and counts it down each second', async () => {
			let report!: (progress: { completedIterations: number }) => void;
			let settleFirst!: (result: object) => void;
			simulateLane.mockImplementationOnce(options => {
				report = options.onProgress;
				return new Promise(resolve => (settleFirst = resolve));
			});
			settings.set({ range: 10, step: 10 });
			i18n.addResourceBundle('en', 'translation', english, true, true);
			try {
				await openDialog();
				vi.useFakeTimers();
				await run();
				const elapsedLine = () => tracker()!.querySelector('[data-testid="time-elapsed"]')!.parentElement!.textContent;
				const shown = (elapsed: number, left?: number) =>
					`${i18n.t('common.elapsed_time')}: ${formatDurationSeconds(elapsed)}${left === undefined ? '' : ` · ${i18n.t('common.time_left', { time: formatDurationSeconds(left) })}`}`;

				act(() => vi.advanceTimersByTime(1000));
				expect(elapsedLine()).toBe(shown(1));
				act(() => report({ completedIterations: 0 }));
				act(() => vi.advanceTimersByTime(1000));
				expect(elapsedLine()).toBe(shown(2));

				// 2 s for 250 of the stat's 2,000 iterations: 14 s for the other 1,750.
				act(() => report({ completedIterations: 250 }));
				act(() => vi.advanceTimersByTime(1000));
				expect(elapsedLine()).toBe(shown(3, 14));
				act(() => vi.advanceTimersByTime(2000));
				expect(elapsedLine()).toBe(shown(5, 12));

				await act(async () => {
					fireEvent.click(tracker()!.querySelector('[data-testid="progress-tracker-modal-cancel-btn"]')!);
				});
				await act(async () => {
					settleFirst({ type: ErrorOutcomeType.ErrorOutcomeAborted, message: '' });
				});
				expect(tracker()).toBeNull();
			} finally {
				vi.useRealTimers();
				i18n.removeResourceBundle('en', 'translation');
			}
		});
	});

	it('tells the user when another run stops the sweep, keeping the finished steps', async () => {
		const toast = vi.spyOn(toastManager, 'add');
		simulateLane.mockResolvedValueOnce(makeSweepLane(1000)).mockResolvedValueOnce({ type: ErrorOutcomeType.ErrorOutcomeAborted, message: '' });
		settings.set({ range: 20, step: 10 });
		await openDialog();

		await run();

		expect(toast).toHaveBeenCalledExactlyOnceWith({ variant: 'info', body: 'sidebar.buttons.stat_sweep.stopped' });
		expect(simulateLane).toHaveBeenCalledTimes(2);
		expect(saved().points).toHaveLength(1);
		toast.mockRestore();
	});

	it('cancels a run when the dialog closes', async () => {
		simulateLane.mockImplementation(() => new Promise(() => {}));
		await openDialog();
		await run();
		abortType.mockClear();

		await act(async () => {
			fireEvent.click(rootElem.querySelector('[data-testid="stat-sweep-dialog"] [data-testid="sim-dialog-close"]')!);
		});

		expect(abortType).toHaveBeenCalledWith(RequestTypes.StatSweep);
	});

	it('cancels a run when Show power tools is turned off, which takes the dialog away', async () => {
		simulateLane.mockImplementation(() => new Promise(() => {}));
		await openDialog();
		await run();
		abortType.mockClear();

		await act(async () => patchSlice(store, 'ui', { showPowerTools: false }));

		expect(action()).toBeNull();
		expect(dialog()).toBeNull();
		expect(abortType).toHaveBeenCalledWith(RequestTypes.StatSweep);
	});

	it('does not reopen the dialog when power tools are turned back on', async () => {
		await openDialog();
		expect(dialog()).not.toBeNull();

		await act(async () => patchSlice(store, 'ui', { showPowerTools: false }));
		expect(dialog()).toBeNull();
		await act(async () => patchSlice(store, 'ui', { showPowerTools: true }));

		expect(action()).not.toBeNull();
		expect(dialog()).toBeNull();
	});
});
