import {
	ActionMetrics as ActionMetricsProto,
	DistributionMetrics,
	EncounterMetrics,
	HitKind,
	Party,
	PartyMetrics,
	Player as PlayerProto,
	Raid,
	RaidMetrics,
	RaidSimRequest,
	RaidSimResult,
	SimPrecision,
	SimType,
	TargetedActionMetrics as TargetedActionMetricsProto,
	UnitMetrics as UnitMetricsProto,
} from '@generated/proto/api';
import { ActionID, Class, Encounter, ItemSlot, OtherAction, Race, Target } from '@generated/proto/common';
import { DpsWarrior } from '@generated/proto/warrior';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@i18n/localization', () => ({
	translateStat: (stat: unknown) => String(stat),
	translatePseudoStat: (pseudoStat: unknown) => String(pseudoStat),
}));

import { ActionMetrics, SimResult, TargetedActionMetrics } from './sim_result';

// One warrior against one target, whose only action is the main-hand auto attack: an `OtherAction` id,
// which needs no item database to name.
const PLAYER = 0;
const TARGET = 1;
const DURATION = 180;

// Results are cached by request id, so every run gets its own.
let runs = 0;

const makeSimRun = () => {
	const unit = (name: string, unitIndex: number, actions: Array<ActionMetricsProto> = []) =>
		UnitMetricsProto.create({
			name,
			unitIndex,
			dps: DistributionMetrics.create(),
			threat: DistributionMetrics.create(),
			dtps: DistributionMetrics.create(),
			tmi: DistributionMetrics.create(),
			hps: DistributionMetrics.create(),
			tto: DistributionMetrics.create(),
			actions,
		});
	const mainHand = ActionMetricsProto.create({
		id: ActionID.create({ rawId: { oneofKind: 'otherId', otherId: OtherAction.OtherActionAttack }, tag: ItemSlot.ItemSlotMainHand }),
		isMelee: true,
		targets: [TargetedActionMetricsProto.create({ unitIndex: TARGET, hits: 1, damage: 1000, threat: 800 })],
	});
	const player = unit('Player', PLAYER, [mainHand]);
	const request = RaidSimRequest.create({
		requestId: `own-side-damage-${++runs}`,
		type: SimType.SimTypeIndividual,
		raid: Raid.create({
			parties: [
				Party.create({
					players: [
						PlayerProto.create({
							name: 'Player',
							race: Race.RaceHuman,
							class: Class.ClassWarrior,
							spec: { oneofKind: 'dpsWarrior', dpsWarrior: DpsWarrior.create() },
						}),
					],
				}),
			],
		}),
		encounter: Encounter.create({ duration: DURATION, targets: [Target.create({ name: 'Target' })] }),
		simOptions: { iterations: 1 },
	});
	const result = RaidSimResult.create({
		raidMetrics: RaidMetrics.create({ parties: [PartyMetrics.create({ players: [player] })] }),
		encounterMetrics: EncounterMetrics.create({ targets: [unit('Target', TARGET)] }),
		firstIterationDuration: DURATION,
		avgIterationDuration: DURATION,
		iterationsDone: 1,
	});
	return { request, result };
};

type Entry = Partial<TargetedActionMetricsProto>;

// The warrior's main-hand action with these entries on the target and on the warrior. The sim lists
// every unit on every action, the action's own unit included.
const playerAction = async (onTarget: Entry, onPlayer: Entry) => {
	const { request, result } = makeSimRun();
	result.raidMetrics!.parties[0].players[0].actions[0].targets = [
		TargetedActionMetricsProto.create({ unitIndex: TARGET, hits: 1, ...onTarget }),
		TargetedActionMetricsProto.create({ unitIndex: PLAYER, hits: 1, ...onPlayer }),
	];
	return (await SimResult.makeNew(request, result)).getFirstPlayer()!;
};

// A Goblin Sapper Charge hits its thrower too. That hit is damage taken, not damage done or threat.
describe('damage done and damage taken from self-inflicted damage', () => {
	it('counts only the damage on the other side as damage done', async () => {
		const [sapper] = (await playerAction({ damage: 1000 }, { damage: 500 })).getDamageActions();

		expect(sapper.damage).toBe(1000);
		expect(sapper.forTarget({ target: TARGET }).damage).toBe(1000);
	});

	it('leaves an action that puts nothing on its own side as it is', async () => {
		const player = await playerAction({ damage: 1000 }, { casts: 3 });

		expect(player.getDamageActions()).toEqual(player.actions);
	});

	it('drops an action that only damages its own side from damage done and threat', async () => {
		const player = await playerAction({}, { damage: 500, threat: 500 });

		expect(player.getDamageActions()).toEqual([]);
		expect(player.getThreatActions()).toEqual([]);
	});

	it('keeps an action that damages the other side and heals its own out of damage done', async () => {
		const player = await playerAction({ damage: 1000 }, { healing: 300 });

		expect(player.getDamageActions()).toEqual([]);
	});

	it("reports the damage its own side deals a unit, its own hits and its pet's, as that unit's damage taken", async () => {
		const { request, result } = makeSimRun();
		const warrior = result.raidMetrics!.parties[0].players[0];
		warrior.actions[0].targets = [
			TargetedActionMetricsProto.create({ unitIndex: TARGET, hits: 1, damage: 1000 }),
			TargetedActionMetricsProto.create({ unitIndex: PLAYER, hits: 1, damage: 500 }),
		];
		warrior.pets = [
			UnitMetricsProto.create({
				name: 'Pet',
				unitIndex: 2,
				actions: [
					ActionMetricsProto.create({
						id: warrior.actions[0].id,
						targets: [
							TargetedActionMetricsProto.create({ unitIndex: TARGET }),
							TargetedActionMetricsProto.create({ unitIndex: PLAYER, hits: 1, damage: 300 }),
						],
					}),
				],
			}),
		];
		const simResult = await SimResult.makeNew(request, result);

		expect(simResult.getOwnSideDamageOn(simResult.getFirstPlayer()!).map(hit => hit.damage)).toEqual([500, 300]);
	});

	it('leaves a hit on its own side out of the DPS and threat timelines', async () => {
		const { request, result } = makeSimRun();
		result.logs = [
			'[1.00] [Player (#1)] [Target 1] {OtherID: 1} Hit for 1000.000 damage (SpellSchool: 1). (Threat: 800.000)',
			'[2.00] [Player (#1)] [Player (#1)] {OtherID: 1} Hit for 500.000 damage (SpellSchool: 1). (Threat: 500.000)',
		].join('\n');
		const player = (await SimResult.makeNew(request, result)).getFirstPlayer()!;

		expect(player.damageDealtLogs.map(log => log.amount)).toEqual([1000]);
		expect(player.maxThreat).toBe(800);
	});

	it("keeps an enemy's damage on the player as damage done", async () => {
		const { request, result } = makeSimRun();
		result.encounterMetrics!.targets[0].actions = [
			ActionMetricsProto.create({
				id: result.raidMetrics!.parties[0].players[0].actions[0].id,
				targets: [
					TargetedActionMetricsProto.create({ unitIndex: PLAYER, hits: 1, damage: 800 }),
					TargetedActionMetricsProto.create({ unitIndex: TARGET }),
				],
			}),
		];
		const [target] = (await SimResult.makeNew(request, result)).getTargets();

		expect(target.getDamageActions().map(melee => melee.damage)).toEqual([800]);
	});
});

// TBC calls a blocked critical hit `blockedCrit*` where MoP renamed the same three fields to
// `critBlock*`. Both names exist in the two codebases and neither is a type error against the
// other's proto, so pin TBC's.
describe('TargetedActionMetrics blocked-crit and crush getters', () => {
	const metrics = (over: Partial<TargetedActionMetricsProto>) =>
		new TargetedActionMetrics(TargetedActionMetricsProto.create(over), { iterations: 2, duration: 100 });

	it('averages blockedCrits and blockedCritDamage over the iterations', () => {
		const m = metrics({ blockedCrits: 10, blockedCritDamage: 5000 });
		expect(m.blockedCrits).toBe(5);
		expect(m.blockedCritDamage).toBe(5000);
		expect(m.avgBlockedCritDamage).toBe(2500);
	});

	it('takes blockedCritPercent against every hit attempt', () => {
		// 10 blocked crits out of 40 attempts (10 hits + 10 crits + 10 misses + 10 blocked crits).
		const m = metrics({ hits: 10, crits: 10, misses: 10, blockedCrits: 10 });
		expect(m.hitAttempts).toBe(40);
		expect(m.blockedCritPercent).toBe(25);
	});

	it('counts blocked crits and crushes as landed hits', () => {
		const m = metrics({ hits: 2, blockedCrits: 4, crushes: 6 });
		expect(m.landedHitsRaw).toBe(12);
	});

	it('exposes the TBC-only crush family', () => {
		const m = metrics({ hits: 10, crushes: 10, crushDamage: 4000 });
		expect(m.crushes).toBe(5);
		expect(m.crushDamage).toBe(4000);
		expect(m.avgCrushDamage).toBe(2000);
		expect(m.crushPercent).toBe(50);
	});
});

describe('miss percent of ticks that roll their own hit', () => {
	const metrics = (over: Partial<TargetedActionMetricsProto>) =>
		new TargetedActionMetrics(TargetedActionMetricsProto.create(over), { iterations: 2, duration: 100 });

	it('takes the tick rolls of a spell that lands only ticks as its miss attempts, not its casts', () => {
		const m = metrics({ casts: 10, ticks: 80, critTicks: 10, tickMisses: 10 });
		expect(m.missPercent).toBe(10);
		expect(m.totalMissesPercent).toBe(10);
		expect(m.misses).toBe(5);
		expect(m.landedRolls).toBe(45);
	});

	it('joins direct and tick rolls in the miss percent and keeps the crit percent over the direct rolls', () => {
		const blast = metrics({ casts: 10, hits: 7, crits: 2, misses: 1 });
		const ticks = metrics({ ticks: 27, critTicks: 3, tickMisses: 10 });
		const merged = TargetedActionMetrics.merge([blast, ticks]);
		expect(ticks.missPercent).toBe(25);
		expect(merged.missPercent).toBeCloseTo(22);
		expect(merged.misses).toBe(5.5);
		expect(merged.landedRolls).toBe(19.5);
		expect(merged.critPercent).toBe(20);
	});

	it('keeps the hit attempts of a DoT whose ticks roll no hit', () => {
		// TBC's hit attempts of a DoT are its casts and its misses.
		const m = metrics({ casts: 10, misses: 1, ticks: 50, critTicks: 5 });
		expect(m.missPercent).toBeCloseTo(100 / 11);
		expect(m.landedRolls).toBe(0);
	});
});

describe('SimResult.iterations', () => {
	const iterationsOf = async (requestId: string, requested: number, done: number) => {
		const request = RaidSimRequest.create({ requestId, raid: Raid.create(), encounter: Encounter.create(), simOptions: { iterations: requested } });
		request.simOptions!.precision = SimPrecision.create({ targetErrorPct: 0.2 });
		const result = RaidSimResult.create({ iterationsDone: done, raidMetrics: RaidMetrics.create(), encounterMetrics: EncounterMetrics.create() });
		return (await SimResult.makeNew(request, result)).iterations;
	};

	it('averages a Target ± run over the iterations it ran, not the cap its request carries', async () => {
		expect(await iterationsOf('target-run', 2147483647, 50)).toBe(50);
	});

	it("reads the request's count for a result saved without one", async () => {
		expect(await iterationsOf('saved-run', 3000, 0)).toBe(3000);
	});
});

const range = (n: number, avg: number, stdev: number, min: number, max: number) =>
	DistributionMetrics.create({ avg, stdev, min, max, aggregatorData: { n, sumSq: 0 } });

// One main-hand action per entry list, each listing its entries as targets, over two iterations.
const rangedActions = async (...perAction: Array<Array<Entry>>) => {
	const { request, result } = makeSimRun();
	result.iterationsDone = 2;
	const player = result.raidMetrics!.parties[0].players[0];
	const template = player.actions[0];
	player.actions = perAction.map(entries =>
		ActionMetricsProto.create({
			...template,
			targets: entries.map(entry => TargetedActionMetricsProto.create({ unitIndex: TARGET, ...entry })),
		}),
	);
	return (await SimResult.makeNew(request, result)).getFirstPlayer()!.actions;
};

describe('per-value ranges', () => {
	it('merges the targets of an action by count, weighted mean and the widest bounds', async () => {
		const [action] = await rangedActions([
			{ ranges: { [HitKind.HitKindHit]: range(2, 10, 2, 8, 12) } },
			{ ranges: { [HitKind.HitKindHit]: range(6, 20, 0, 15, 30) } },
		]);

		const hit = action.range(HitKind.HitKindHit)!;
		expect(hit.aggregatorData!.n).toBe(8);
		expect(hit.avg).toBeCloseTo(17.5);
		expect(hit.min).toBe(8);
		expect(hit.max).toBe(30);
		expect(hit.stdev).toBeCloseTo(Math.sqrt(19.75));
		expect(hit.aggregatorData!.sumSq).toBe(0);
	});

	it('ignores a side that landed nothing when taking the bounds', async () => {
		const [action] = await rangedActions([
			{ ranges: { [HitKind.HitKindCrit]: range(0, 0, 0, 0, 0) } },
			{ ranges: { [HitKind.HitKindCrit]: range(3, 50, 0, 40, 60) } },
		]);

		const crit = action.range(HitKind.HitKindCrit)!;
		expect(crit.min).toBe(40);
		expect(crit.max).toBe(60);
		expect(action.range(HitKind.HitKindTick)).toBeUndefined();
	});

	it('merges the same kind across actions and keeps the kinds one side lacks', async () => {
		const actions = await rangedActions(
			[{ ranges: { [HitKind.HitKindHit]: range(2, 10, 0, 9, 11), [HitKind.HitKindTick]: range(4, 5, 0, 4, 6) } }],
			[{ ranges: { [HitKind.HitKindHit]: range(2, 30, 0, 25, 35) } }],
		);

		const merged = ActionMetrics.merge(actions);
		const hit = merged.range(HitKind.HitKindHit)!;
		expect(hit.aggregatorData!.n).toBe(4);
		expect(hit.avg).toBeCloseTo(20);
		expect(hit.min).toBe(9);
		expect(hit.max).toBe(35);
		expect(merged.range(HitKind.HitKindTick)!.aggregatorData!.n).toBe(4);
	});

	it('merges custom metrics by key and reports their amount per iteration', async () => {
		const actions = await rangedActions(
			[{ customMetrics: [{ key: 'spec_metric', range: range(4, 100, 0, 80, 120) }] }],
			[
				{
					customMetrics: [
						{ key: 'spec_metric', range: range(4, 200, 0, 150, 260) },
						{ key: 'other_metric', range: range(2, 50, 0, 50, 50) },
					],
				},
			],
		);

		const byKey = Object.fromEntries(ActionMetrics.merge(actions).customMetrics.map(metric => [metric.key, metric]));
		expect(byKey.spec_metric).toMatchObject({ value: 600, average: 150, min: 80, max: 260 });
		expect(byKey.other_metric).toMatchObject({ value: 50, average: 50 });
	});

	it('gives a custom metric its share of the damage of the action, or of its healing when it deals none', async () => {
		const [damaging, healing] = await rangedActions(
			[{ damage: 1000, customMetrics: [{ key: 'spec_metric', range: range(4, 100, 0, 80, 120) }] }],
			[{ healing: 1000, customMetrics: [{ key: 'other_metric', range: range(2, 50, 0, 50, 50) }] }],
		);

		expect(damaging.customMetrics[0].percentage).toBeCloseTo(40);
		expect(healing.customMetrics[0].percentage).toBeCloseTo(10);
	});

	it('gives a custom metric no share when the action deals no damage and does no healing', async () => {
		const [action] = await rangedActions([{ customMetrics: [{ key: 'spec_metric', range: range(4, 100, 0, 80, 120) }] }]);

		expect(action.customMetrics[0]).toMatchObject({ value: 200, percentage: undefined });
	});

	it('gives each damage kind its bounds only when the kind landed values, and drops an empty custom metric', async () => {
		const [action] = await rangedActions([
			{
				hits: 4,
				ranges: { [HitKind.HitKindHit]: range(4, 10, 0, 8, 12), [HitKind.HitKindCrit]: range(0, 0, 0, 0, 0) },
				customMetrics: [{ key: 'spec_metric', range: range(0, 0, 0, 0, 0) }],
			},
		]);

		expect(action.damageDone.hit).toMatchObject({ min: 8, max: 12 });
		expect(action.damageDone.critHit).not.toHaveProperty('min');
		expect(action.damageDone.critHit).not.toHaveProperty('max');
		expect(action.customMetrics).toEqual([]);
	});

	it('averages each healing kind and shares the total over healing and shielding', async () => {
		const [action] = await rangedActions([
			{
				healing: 1000,
				shielding: 100,
				ranges: {
					[HitKind.HitKindHeal]: range(4, 100, 0, 90, 110),
					[HitKind.HitKindCritHeal]: range(2, 300, 0, 280, 320),
					[HitKind.HitKindShield]: range(1, 100, 0, 100, 100),
				},
			},
		]);

		const done = action.healingDone;
		expect(done.heal).toMatchObject({ value: 200, average: 100, min: 90, max: 110 });
		expect(done.critHeal).toMatchObject({ value: 300, average: 300, min: 280, max: 320 });
		expect(done.shield).toMatchObject({ value: 50, average: 100 });
		expect(done.heal.percentage).toBeCloseTo((200 / 550) * 100);
		expect(done.tick).toEqual({ value: 0, percentage: 0, average: 0 });
	});

	it('shows a shield range as the shield row of an action that only shields', async () => {
		const [action] = await rangedActions([{ hits: 2, shielding: 1000, ranges: { [HitKind.HitKindShield]: range(4, 250, 0, 200, 300) } }]);

		const done = action.healingDone;
		expect(done.shield).toMatchObject({ value: 500, average: 250, min: 200, max: 300 });
		expect(done.shield.percentage).toBeCloseTo(100);
		expect(done.heal.value).toBe(0);
		expect(done.critHeal.value).toBe(0);
	});
});

// makeSimRun() runs 1 iteration of 180 seconds, so 6 presses are 2 a minute.
describe('actions per minute', () => {
	const press = (unitIndex: number, manualCasts: number) => TargetedActionMetricsProto.create({ unitIndex, hits: 1, casts: manualCasts * 2, manualCasts });

	const withPresses = async () => {
		const { request, result } = makeSimRun();
		const warrior = result.raidMetrics!.parties[0].players[0];
		warrior.actions[0].targets = [press(TARGET, 6), press(PLAYER, 0)];
		warrior.actions.push(ActionMetricsProto.create({ id: warrior.actions[0].id, isPassive: true, targets: [press(TARGET, 3), press(PLAYER, 0)] }));
		warrior.actions.push(ActionMetricsProto.create({ id: warrior.actions[0].id, targets: [press(TARGET, 0), press(PLAYER, 0)] }));
		warrior.pets = [
			UnitMetricsProto.create({
				name: 'Pet',
				unitIndex: 2,
				actions: [ActionMetricsProto.create({ id: warrior.actions[0].id, targets: [press(TARGET, 60), press(PLAYER, 0)] })],
			}),
		];
		return (await SimResult.makeNew(request, result)).getFirstPlayer()!;
	};

	it('sums the presses of every action of the player, a passive-flagged one among them, and leaves the pets out', async () => {
		expect((await withPresses()).actionsPerMinute()).toBeCloseTo(3);
	});

	it('counts only the presses on the filtered target', async () => {
		const player = await withPresses();

		expect(player.actionsPerMinute({ target: TARGET })).toBeCloseTo(3);
		expect(player.actionsPerMinute({ target: PLAYER })).toBe(0);
	});

	it('lists the actions with presses on the filtered target as the ones APM counts', async () => {
		const player = await withPresses();

		expect(player.apmActions({ target: TARGET }).map(action => action.manualCastsPerMinute)).toEqual([2, 1]);
		expect(player.apmActions({ target: PLAYER })).toEqual([]);
	});
});
