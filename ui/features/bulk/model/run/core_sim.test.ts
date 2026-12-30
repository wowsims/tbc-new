import { BulkMetricResult, BulkRankingStep, BulkSettings, PrecisionMetric, ProgressMetrics } from '@generated/proto/api';
import { Encounter, ItemSpec } from '@generated/proto/common';
import i18n from '@i18n/config';
import { describe, expect, it, vi } from 'vitest';

import { type CoreBulkSimContext, runCoreBulkSim } from './core_sim';

const RESULT = { baseline: { dpsMetrics: { avg: 1000, stdev: 1 } }, topResults: [], stepMetrics: [] };

const context = (runBulkSim: ReturnType<typeof vi.fn>, setSimProgress = vi.fn()) =>
	({
		simUI: { sim: { runBulkSim, db: { lookupEquipmentSpec: vi.fn() } } },
		throwIfBulkAborted: () => {},
		runWithBulkAbort: <T>(promise: Promise<T>) => promise,
		setSimProgress,
		debugOptimisationRound: () => {},
	}) as unknown as CoreBulkSimContext;

describe('runCoreBulkSim', () => {
	it('passes the encounter to the sim as its override', async () => {
		const runBulkSim = vi.fn(async (..._args: unknown[]) => RESULT);
		const signal = new AbortController().signal;
		const encounter = Encounter.create({ duration: 90, durationVariation: 10 });

		await runCoreBulkSim(context(runBulkSim), [], signal, undefined, undefined, { encounter });

		expect(runBulkSim.mock.calls[0].slice(5)).toEqual([signal, { encounter }]);
	});

	it("keeps each top result's paired error and difference to the baseline, its tie group and its other metrics, and the baseline's", async () => {
		const gear = {};
		const tps = (avg: number) => [BulkMetricResult.create({ metric: PrecisionMetric.PrecisionMetricTps, distribution: { avg } })];
		const runBulkSim = vi.fn(async (..._args: unknown[]) => ({
			...RESULT,
			baseline: { ...RESULT.baseline, otherMetrics: tps(2000) },
			topResults: [
				{ gear, dpsMetrics: { avg: 1010, stdev: 1 }, pairedErrorToBaseline: 2, pairedDiffToBaseline: 10, tieGroup: 1, otherMetrics: tps(2010) },
				{ gear, dpsMetrics: { avg: 1005, stdev: 1 }, pairedErrorToBaseline: 2, pairedDiffToBaseline: 5, tieGroup: 1 },
				{ gear, dpsMetrics: { avg: 1000, stdev: 1 }, pairedErrorToBaseline: 3, pairedDiffToBaseline: 0.5, tieGroup: 2 },
			],
		}));

		const { topGearResults, referenceOtherMetrics } = await runCoreBulkSim(context(runBulkSim), [], new AbortController().signal);

		expect(topGearResults.map(row => [row.pairedErrorToBaseline, row.pairedDiffToBaseline, row.tieGroup])).toEqual([
			[2, 10, 1],
			[2, 5, 1],
			[3, 0.5, 2],
		]);
		expect([topGearResults[0].otherMetrics, referenceOtherMetrics]).toEqual([tps(2010), tps(2000)]);
	});
});

describe('the progress title', () => {
	// i18n is not mocked: the test loader has no resources, so the spy reads which title each report takes.
	it('names the narrow step while candidates outside the shown rows run, and sorting from the first order counts and in the sort step', async () => {
		const t = vi.spyOn(i18n, 't');
		const titles: unknown[][] = [];
		const setSimProgress = vi.fn(() => titles.push(t.mock.lastCall!));
		const runBulkSim = vi.fn(async (_: unknown, onProgress: (progress: ProgressMetrics) => void) => {
			onProgress(ProgressMetrics.create({ rankingStep: BulkRankingStep.BulkRankingStepNarrow, totalSims: 101, completedSims: 61, totalIterations: 1 }));
			// The rows meet the target and one candidate outside them still runs: the order counts are in, so it reads sorting.
			onProgress(
				ProgressMetrics.create({
					rankingStep: BulkRankingStep.BulkRankingStepNarrow,
					totalSims: 101,
					completedSims: 94,
					totalIterations: 1,
					totalPairs: 5,
				}),
			);
			// A row is above the target again, so Go sends no counts: the title stays on sorting.
			onProgress(ProgressMetrics.create({ rankingStep: BulkRankingStep.BulkRankingStepNarrow, totalSims: 101, completedSims: 94, totalIterations: 1 }));
			onProgress(ProgressMetrics.create({ rankingStep: BulkRankingStep.BulkRankingStepSort, totalSims: 101, completedSims: 95, totalIterations: 1 }));
			// The rows have left at the run's end.
			onProgress(ProgressMetrics.create({ rankingStep: BulkRankingStep.BulkRankingStepSort, totalSims: 101, completedSims: 100, totalIterations: 1 }));
			// A request with no candidate runs its baseline alone.
			onProgress(ProgressMetrics.create({ rankingStep: BulkRankingStep.BulkRankingStepSort, totalSims: 1, totalIterations: 1 }));
			return RESULT;
		});

		await runCoreBulkSim(context(runBulkSim, setSimProgress), [], new AbortController().signal, undefined, undefined, { topResults: 5 });

		expect(titles).toEqual([
			['bulk_tab.progress.narrow_step', { left: 39, goal: 5 }],
			['bulk_tab.progress.sort_step', { count: 5 }],
			['bulk_tab.progress.sort_step', { count: 5 }],
			['bulk_tab.progress.sort_step', { count: 5 }],
			['bulk_tab.progress.sort_step', { count: 5 }],
			['bulk_tab.progress.baseline_round'],
		]);
		t.mockRestore();
	});

	it('names the selected items compared with the current gear on a rank to the baseline, and the candidates with none', async () => {
		const t = vi.spyOn(i18n, 't');
		const titles: unknown[][] = [];
		const setSimProgress = vi.fn(() => titles.push(t.mock.lastCall!));
		const runBulkSim = vi.fn(async (_: unknown, onProgress: (progress: ProgressMetrics) => void) => {
			// Two rings and a one-hander: each fits two slots, so three items make six candidates.
			onProgress(ProgressMetrics.create({ rankingStep: BulkRankingStep.BulkRankingStepSort, totalSims: 7, completedSims: 2, totalIterations: 1 }));
			return RESULT;
		});
		const selected = BulkSettings.create({
			singleChange: true,
			items: [ItemSpec.create({ id: 1 }), ItemSpec.create({ id: 2 }), ItemSpec.create({ id: 3 })],
		});

		for (const settings of [selected, BulkSettings.create()]) {
			await runCoreBulkSim(context(runBulkSim, setSimProgress), [], new AbortController().signal, undefined, settings, { rankToBaseline: true });
		}

		expect(titles).toEqual([
			['bulk_tab.progress.drops_step', { count: 3 }],
			['bulk_tab.progress.drops_step', { count: 6 }],
		]);
		t.mockRestore();
	});
});
