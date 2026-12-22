// What the host's `fromProto` hands the settings loader: a gear planner never loads the encounter, and an import
// that held nothing else loads nothing, where the empty list it would leave reads as every category.
import { ResultsPanelStage, ResultsPanelStore } from '@features/results/components/SimResultsPanel/results_panel_store';
import { ErrorOutcome, ErrorOutcomeType } from '@generated/proto/api';
import { IndividualSimSettings } from '@generated/proto/ui';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { getEnumValues } from '@sim/utils/collections';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The addon importer asks GitHub for its version as the module loads; this test reaches it through the host's imports.
vi.hoisted(() => {
	(globalThis as unknown as { fetch: unknown }).fetch = () => Promise.reject(new Error('offline'));
});

import { SimHostObject } from './individual_sim_ui';

const apply = vi.hoisted(() => vi.fn());
vi.mock('@sim/state/serialization', async importOriginal => ({
	...(await importOriginal<typeof import('@sim/state/serialization')>()),
	applyIndividualSimSettings: apply,
}));
const context = { player: {}, sim: {} };
// The host as its constructor leaves it, for the fields `fromProto` reads.
const hostFor = (simDisabled: boolean) =>
	Object.assign(Object.create(SimHostObject.prototype), {
		simDisabled,
		serializationContext: () => context,
	}) as SimHostObject<any>;
const settings = IndividualSimSettings.create();
const ALL_BUT_ENCOUNTER = getEnumValues<SimSettingCategories>(SimSettingCategories).filter(category => category !== SimSettingCategories.Encounter);

beforeEach(() => {
	apply.mockClear();
});

describe('a gear planner', () => {
	const planner = hostFor(true);

	it('loads nothing from an import of the encounter alone', () => {
		planner.fromProto(settings, [SimSettingCategories.Encounter]);
		expect(apply).not.toHaveBeenCalled();
	});

	it('loads the rest of an import that also holds the encounter', () => {
		planner.fromProto(settings, [SimSettingCategories.Encounter, SimSettingCategories.Gear]);
		expect(apply).toHaveBeenCalledWith(context, settings, [SimSettingCategories.Gear]);
	});

	it.each([undefined, []])('loads every category but the encounter when given %j', categories => {
		planner.fromProto(settings, categories);
		expect(apply).toHaveBeenCalledWith(context, settings, ALL_BUT_ENCOUNTER);
	});
});

describe('a page that sims', () => {
	const page = hostFor(false);

	it.each([[undefined], [[]], [[SimSettingCategories.Encounter]]])('hands the categories %j on as they are', categories => {
		page.fromProto(settings, categories);
		expect(apply).toHaveBeenCalledWith(context, settings, categories);
	});
});

describe('the runs', () => {
	it('runs the individual sim at the precision setting, and a single iteration and a gear run at a fixed count', async () => {
		const runSim = vi.fn((_options: object) => Promise.resolve(ErrorOutcome.create({ type: ErrorOutcomeType.ErrorOutcomeError })));
		const host = Object.assign(Object.create(SimHostObject.prototype), {
			sim: { runs: { start: (_kind: unknown, run: () => unknown) => run() }, runSim, signalManager: { abortType: () => Promise.resolve() } },
			resultsPanel: { setPending: () => {}, hideAll: () => {} },
		}) as SimHostObject<any>;

		await host.runIndividualSim(() => {});
		await host.runSingleIteration();
		await host.runGearSim({} as never, () => {});

		expect(runSim.mock.calls.map(([options]) => (options as { precision?: boolean }).precision)).toEqual([true, undefined, undefined]);
	});

	it.each([
		['shows the last result again', {}, ResultsPanelStage.Result],
		['hides the panel with no result before it', null, ResultsPanelStage.Idle],
	])('on a stopped run %s', async (_name, current, stage) => {
		const panel = new ResultsPanelStore();
		const host = Object.assign(Object.create(SimHostObject.prototype), {
			sim: { runs: { start: () => Promise.resolve(ErrorOutcome.create({ type: ErrorOutcomeType.ErrorOutcomeAborted })) } },
			resultsPanel: panel,
			raidSimResultsManager: { getData: () => ({ current }) },
		}) as SimHostObject<any>;

		await host.runIndividualSim(() => {});

		expect(panel.getStage()).toBe(stage);
	});
});
