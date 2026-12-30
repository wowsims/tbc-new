import { describe, expect, it, vi } from 'vitest';

import {
	MALORNE,
	NORDRASSIL,
	runScenario,
	type Scenario,
	type ScenarioRun,
	SCREEN_RUN_SCENARIO,
	STOP_SCENARIOS,
	TH_POOL,
	THUNDERHEART,
	wornGear,
} from '../testing/set_bonus_scenario';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

describe("Sims at the runner's concurrency", () => {
	const inFlightWhenSentFrom = (run: ScenarioRun, sender: RegExp) =>
		run.stackAtStart.flatMap((stack, i) => (sender.test(stack) ? [run.inFlightAtStart[i]!] : []));
	const piecesOf = (set: Record<string, number>, ids: readonly number[]) => ids.filter(id => Object.values(set).includes(id)).length;
	const REPLICATION_SCENARIO: Scenario = {
		...SCREEN_RUN_SCENARIO,
		setScreenMode: 'on',
		seeds: 'engine-default',
		iterations: 3000,
	};
	const THREE_SETS_SCENARIO: Scenario = {
		worn: wornGear({}),
		pool: [
			...TH_POOL,
			...(['head', 'shoulder', 'hands', 'legs', 'chest'] as const).flatMap(slot => [
				{ itemId: MALORNE[slot], slot },
				{ itemId: NORDRASSIL[slot], slot },
			]),
		],
		reportsSetBonuses: true,
		setScreenMode: 'on',
	};
	const SCENARIOS: ReadonlyArray<readonly [string, Scenario]> = [
		...STOP_SCENARIOS,
		['the screen-run gear, five seeds', REPLICATION_SCENARIO],
		['three sets, screen on', THREE_SETS_SCENARIO],
		[
			"three sets, two sets' sims failing",
			{
				...THREE_SETS_SCENARIO,
				failWhen: ids => [THUNDERHEART, MALORNE].some(set => piecesOf(set, ids) >= 2),
				extraDelayMs: ids => (piecesOf(THUNDERHEART, ids) >= 2 ? 30 : 0),
			},
		],
	];

	it("runs the replication sims up to the runner's concurrency at once", async () => {
		const run = await runScenario({ ...REPLICATION_SCENARIO, concurrency: 4 });
		const replication = run.callOpts.flatMap((o, i) => (o.seed === 11 ? [] : [run.inFlightAtStart[i]!]));
		expect(replication.length).toBeGreaterThan(4);
		expect(Math.max(...replication)).toBe(4);
	});

	it("runs the set screen's sims for different sets at once", async () => {
		const run = await runScenario({ ...THREE_SETS_SCENARIO, concurrency: 4 });
		const screen = run.callOpts.flatMap((o, i) => (o.saveAllValues === true ? [run.inFlightAtStart[i]!] : []));
		expect(screen.length).toBeGreaterThan(2);
		expect(Math.max(...screen)).toBeGreaterThan(1);
	});

	it('runs the set-bonus value sims for different sets at once', async () => {
		const run = await runScenario({ ...THREE_SETS_SCENARIO, concurrency: 4 });
		const setPhase = inFlightWhenSentFrom(run, /\bmeasureBonusAtCount\b/);
		expect(setPhase.length).toBeGreaterThan(2);
		expect(Math.max(...setPhase)).toBeGreaterThan(1);
	});

	it("runs the partner choice's sims for different rows at once", async () => {
		const run = await runScenario({ ...THREE_SETS_SCENARIO, concurrency: 4 });
		const partnerChoice = inFlightWhenSentFrom(run, /\b(choosePartnerGears|simCloseCall)\b/);
		expect(partnerChoice.length).toBeGreaterThan(2);
		expect(Math.max(...partnerChoice)).toBeGreaterThan(1);
	});

	it("runs the candidate sims up to the runner's concurrency at once", async () => {
		const run = await runScenario({ ...THREE_SETS_SCENARIO, concurrency: 4 });
		const candidates = inFlightWhenSentFrom(run, /\bbestSwapFor\b/);
		expect(candidates.length).toBeGreaterThan(4);
		expect(Math.max(...candidates)).toBe(4);
	});

	it("runs simEachOnce's sims at once", async () => {
		const run = await runScenario({ ...THREE_SETS_SCENARIO, concurrency: 4 });
		const eachOnce = inFlightWhenSentFrom(run, /\bsimEachOnce\b/);
		expect(eachOnce.length).toBeGreaterThan(1);
		expect(Math.max(...eachOnce)).toBeGreaterThan(1);
	});

	it.each(SCENARIOS)('%s: gives the same ranking at concurrency 4 as one sim at a time', async (_name, scenario) => {
		const serial = await runScenario(scenario);
		const parallel = await runScenario({ ...scenario, concurrency: 4 });
		expect(parallel.ranking).toEqual(serial.ranking);
	});
});
