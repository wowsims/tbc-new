import { RaidSimResult } from '@generated/proto/api';
import { ResourceType } from '@generated/proto/spell';
import { describe, expect, it, vi } from 'vitest';

// Casts and hits are bucketed by the action's string, so the braced id in the log text stands in
// for the resolved action.
vi.mock('../action_id', () => {
	class ActionId {
		readonly spellId: number;
		constructor(readonly logString: string) {
			this.spellId = parseInt(/SpellID: (\d+)/.exec(logString)?.[1] ?? '0');
		}
		static fromLogString(logString: string) {
			return new ActionId(/\{.*?\}/.exec(logString)?.[0] ?? logString);
		}
		static async replaceAllInString(str: string) {
			return str;
		}
		async fill() {
			return this;
		}
		toString() {
			return this.logString;
		}
		toStringIgnoringTag() {
			return this.logString;
		}
	}
	return { ActionId };
});

import { buildCastLogs, buildResourceGroups } from './derive';
import { parseAll } from './parse';

const MISSILE = '{SpellID: 25346}';
const THORNS = '{SpellID: 9910}';

const cast = (time: number, spell = MISSILE) => [
	`[${time.toFixed(2)}] [Player (#1)] Casting ${spell} (Cost = 0.000, Cast Time = 0s, GCD = 0s, Effective Time = 0s)`,
	`[${time.toFixed(2)}] [Player (#1)] Completed cast ${spell}`,
];
const hit = (time: number, amount: number, spell = MISSILE) =>
	`[${time.toFixed(2)}] [Player (#1)] [Target 1] ${spell} Hit for ${amount.toFixed(3)} damage (SpellSchool: 64). (Threat: 0.000)`;

const castLogsOf = async (lines: Array<string>) => buildCastLogs(await parseAll(RaidSimResult.create({ logs: lines.join('\n') })));

// Lines as sim/core prints them for an instant cast and its hit.
describe('buildCastLogs', () => {
	// A Missile Barrage channel at 20 yards: a missile every 0.5 sec, each landing 1 sec after it fires.
	it('gives each missile in flight its own hit', async () => {
		const lines = [
			...cast(1.5),
			...cast(2.0),
			hit(2.5, 100),
			...cast(2.5),
			hit(3.0, 200),
			...cast(3.0),
			hit(3.5, 300),
			...cast(3.5),
			hit(4.0, 400),
			hit(4.5, 500),
		];

		const castLogs = await castLogsOf(lines);

		expect(castLogs.map(log => log.damageDealtLogs.map(ddl => ddl.amount))).toEqual([[100], [200], [300], [400], [500]]);
		expect(castLogs.map(log => log.travelTime)).toEqual([1, 1, 1, 1, 1]);
	});

	it('leaves the missile still flying at the end of the log without a hit', async () => {
		const lines = [...cast(1.5), ...cast(2.0), hit(2.5, 100), ...cast(2.5), hit(3.0, 200)];

		const castLogs = await castLogsOf(lines);

		expect(castLogs.map(log => log.damageDealtLogs.map(ddl => ddl.amount))).toEqual([[100], [200], []]);
	});

	it('pairs by window when two casts complete at one timestamp', async () => {
		// Thorns on two attackers: two casts at 4.48, both hits with them, and nothing in flight.
		const lines = [
			...cast(4.48, THORNS),
			...cast(4.48, THORNS),
			hit(4.48, 100, THORNS),
			hit(4.48, 200, THORNS),
			...cast(4.77, THORNS),
			hit(4.77, 300, THORNS),
		];

		const castLogs = await castLogsOf(lines);

		expect(castLogs.map(log => log.damageDealtLogs.map(ddl => ddl.amount))).toEqual([[], [100, 200], [300]]);
	});

	it('pairs by window when a cast deals nothing and the rest land as they complete', async () => {
		// Evenly spaced, so pairing by order would read each hit as the earlier cast's after a steady flight.
		const lines = [...cast(1.0), ...cast(2.0), hit(2.0, 200), ...cast(3.0), hit(3.0, 300)];

		const castLogs = await castLogsOf(lines);

		expect(castLogs.map(log => log.damageDealtLogs.map(ddl => ddl.amount))).toEqual([[], [200], [300]]);
		expect(castLogs.map(log => log.travelTime)).toEqual([0, 0, 0]);
	});

	it('keeps a hit that lands before the next cast on its own cast', async () => {
		const lines = [...cast(1.0), hit(1.2, 100), ...cast(2.0), hit(2.2, 200)];

		const castLogs = await castLogsOf(lines);

		expect(castLogs.map(log => log.damageDealtLogs.map(ddl => ddl.amount))).toEqual([[100], [200]]);
		expect(castLogs.map(log => log.travelTime.toFixed(2))).toEqual(['0.20', '0.20']);
	});
});

// A regen line as mana.go and energy.go log it: the gain, then the ticks it credits, from the one before the
// first to the last, and the first.
const regen = (
	time: number,
	resource: string,
	amount: number,
	before: number,
	after: number,
	from: number,
	to: number,
	ticks: number,
	firstTick: number,
	id = '{OtherID: 2, Tag: 2}',
) =>
	`[${time.toFixed(2)}] [Player (#1)] Gained ${amount.toFixed(3)} ${resource} from ${id} (${before.toFixed(3)} --> ${after.toFixed(3)}) of 1000 total, ` +
	`regenerating from ${from.toFixed(6)}s to ${to.toFixed(6)}s in ${ticks} ticks from ${firstTick.toFixed(6)}s.`;
const spend = (time: number, amount: number, before: number) =>
	`[${time.toFixed(2)}] [Player (#1)] Spent ${amount.toFixed(3)} mana from {SpellID: 25346} (${before.toFixed(3)} --> ${(before - amount).toFixed(3)}) of 1000 total.`;

const stepsOf = async (lines: Array<string>, resourceType: ResourceType) =>
	buildResourceGroups(await parseAll(RaidSimResult.create({ logs: lines.join('\n') })))[resourceType].map(group => [
		group.timestamp,
		Number(group.valueAfter.toFixed(3)),
	]);

describe('buildResourceGroups', () => {
	// Mana ticks every 2.0235 s on the bar's own phase. A read at 11.25 credits the mana ticks up to 10.4175: 2 mana
	// a tick up to the end of the five-second rule, then 40 a tick, which max mana stops at 1000.
	it('gives a mana regen stretch a step per 2.0235 s tick, split at the five-second rule and capped at max mana', async () => {
		const lines = [
			regen(11.25, 'mana', 6, 950, 956, 0.3, 6.3705, 3, 2.3235, '{OtherID: 2, Tag: 1}'),
			regen(11.25, 'mana', 80, 956, 1000, 6.3705, 10.4175, 2, 8.394),
			spend(11.25, 100, 1000),
		];

		expect(await stepsOf(lines, ResourceType.ResourceTypeMana)).toEqual([
			[2.32, 952],
			[4.35, 954],
			[6.37, 956],
			[8.39, 996],
			[10.42, 1000],
			[11.25, 900],
		]);
	});

	// Energy ticks every 2.0245 s on its own phase, 20 or 21 a tick; the steps share the stretch's gain evenly.
	it('gives an energy regen stretch a step per 2.0245 s tick', async () => {
		expect(await stepsOf([regen(5, 'energy', 41, 50, 91, 0.31, 4.359, 2, 2.3345, '{OtherID: 5}')], ResourceType.ResourceTypeEnergy)).toEqual([
			[2.33, 70.5],
			[4.36, 91],
		]);
	});
});
