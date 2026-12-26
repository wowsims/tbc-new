import { RaidSimResult } from '@generated/proto/api';
import { MobType, Stat } from '@generated/proto/common';
import { describe, expect, it, vi } from 'vitest';

// Resolving an ActionId goes to the item/spell database; every assertion here is about the text
// around the id, so the log string stands in for the resolved action.
vi.mock('../action_id', () => {
	class ActionId {
		constructor(readonly logString: string) {}
		static fromLogString(logString: string) {
			return new ActionId(logString);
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
	}
	return { ActionId };
});

import { parseAll } from './parse';
import type { CastBeganLog, CastFailedLog, CastPushbackLog, DamageLog, ParsedLog, SpellQueuedLog } from './types';

const parseLine = async (line: string): Promise<ParsedLog> => (await parseAll(RaidSimResult.create({ logs: line })))[0];

// Lines as sim/core prints them: sim.go:304 stamps the time, unit.go:245 the entity label.
describe('parseAll on TBC log lines', () => {
	it('reads the GCD out of a cast line', async () => {
		// cast.go:182 - five call sites, all with the GCD clause MoP's sim does not print.
		const log = (await parseLine(
			'[0.00] [Player (#1)] Casting {SpellID: 11605} (Cost = 465.000, Cast Time = 2.5s, GCD = 1.5s, Effective Time = 2.5s)',
		)) as CastBeganLog;
		expect(log.kind).toBe('cast-began');
		expect(log.manaCost).toBe(465);
		expect(log.castTime).toBe(2.5);
		expect(log.gcd).toBe(1.5);
		expect(log.effectiveTime).toBe(2.5);
	});

	it.each([
		['BlockedCrit', 'critical-block', 1234.5],
		['SuppressedCrit', 'suppressed-crit', 987.65],
		['Crush', 'crush', 2000],
	])('reads %s as %s', async (token, outcome, amount) => {
		const log = (await parseLine(
			`[6.00] [Target 1] [Player (#1)] {SpellID: 12345} ${token} for ${amount.toFixed(3)} damage (SpellSchool: 1). (Threat: 0.000)`,
		)) as DamageLog;
		expect(log.kind).toBe('damage');
		expect(log.outcome).toBe(outcome);
		expect(log.amount).toBe(amount);
		expect(log.effect).toBe('damage');
		expect(log.resist).toBe(0);
	});

	it('reads a partial resist off a hit', async () => {
		// flags.go:156 appends the resist to a glance, crit, suppressed crit or hit.
		const log = (await parseLine(
			'[5.00] [Player (#1)] [Target 1] {SpellID: 25368} Hit (50% Resist) for 1234.500 damage (SpellSchool: 4). (Threat: 100.000)',
		)) as DamageLog;
		expect(log.kind).toBe('damage');
		expect(log.outcome).toBe('hit');
		expect(log.amount).toBe(1234.5);
		expect(log.resist).toBe(50);
	});

	// spell_result.go writes the mark on a channel's start that lands for no damage.
	it.each([
		['{SpellID: 10212} Hit (channel start) (SpellSchool: 64). (Threat: 0.000)', true],
		['{SpellID: 10212} Hit for 0.000 damage (SpellSchool: 64). (Threat: 0.000)', false],
	])('reads the channel start mark off %s', async (tail, channelStart) => {
		const log = (await parseLine(`[5.00] [Player (#1)] [Target 1] ${tail}`)) as DamageLog;
		expect(log.kind).toBe('damage');
		expect(log.outcome).toBe('hit');
		expect(log.channelStart).toBe(channelStart);
	});

	it('reads an auto attack delay', async () => {
		// attack.go:528.
		const log = await parseLine('[1.00] [Player (#1)] {SpellID: 6603} delayed by 250ms, was ready at 1.5s');
		expect(log.kind).toBe('auto-delay');
	});

	it('reads a queued spell', async () => {
		// spell_queueing.go:66.
		const log = (await parseLine('[2.00] [Player (#1)] Queueing up {SpellID: 11605} to cast at 2.5s.')) as SpellQueuedLog;
		expect(log.kind).toBe('spell-queued');
		expect(log.fireAt).toBe(2.5);
	});

	it('reads a cast failure', async () => {
		// cast.go:83.
		const log = (await parseLine('[3.00] [Player (#1)] {SpellID: 11605} failed to cast: GCD on cooldown for 500ms')) as CastFailedLog;
		expect(log.kind).toBe('cast-failed');
		expect(log.reason).toBe('GCD on cooldown for 500ms');
	});

	it('reads a cast pushback', async () => {
		// character.go:455.
		const log = (await parseLine('[4.00] [Player (#1)] {SpellID: 11605} pushed back 500ms while casting')) as CastPushbackLog;
		expect(log.kind).toBe('cast-pushback');
		expect(log.pushback).toBe(0.5);
		expect(log.isChanneling).toBe(false);
	});
});

// attack_table_helpers.go's versusLogTag: the tag follows "(Threat: X)" at the end of a damage line. The
// lines are what TBC's sim printed for a Humanoid target (versusLogTest), behind sim.go's timestamp.
describe('the versus tag', () => {
	const hit = '[1.00] [Warrior (#1)] [Target 1] {SpellID: 100} Hit for 111.075 damage (SpellSchool: 1). (Threat: 111.075)';
	const sourceIds = (log: DamageLog) => log.versus?.sources.map(source => String(source.actionId));
	const effects = (log: DamageLog) => log.versus?.sources.map(source => source.effect);

	it('reads the mob type and every source of a direct hit', async () => {
		const log = (await parseLine(`${hit} [Versus Humanoid: {ItemID: 11} x1.05; {SpellID: 22} +81 AttackPower]`)) as DamageLog;
		expect(log.amount).toBe(111.075);
		expect(log.threat).toBe(111.075);
		expect(log.versus?.mobType).toBe(MobType.MobTypeHumanoid);
		expect(sourceIds(log)).toEqual(['{ItemID: 11}', '{SpellID: 22}']);
		expect(effects(log)).toEqual([
			{ kind: 'damage', multiplier: 1.05 },
			{ kind: 'stat', stat: Stat.StatAttackPower, amount: 81 },
		]);
	});

	it('reads the crit, base, proc chance and proc only entries', async () => {
		const log = (await parseLine(
			`${hit.replace('Hit', 'Crit')} [Versus Humanoid: {SpellID: 33} x1.1 crit; {SpellID: 100} x2 base; {ItemID: 11815} x3 proc chance; {ItemID: 11816} proc only]`,
		)) as DamageLog;
		expect(log.outcome).toBe('crit');
		expect(effects(log)).toEqual([
			{ kind: 'crit', multiplier: 1.1 },
			{ kind: 'base', multiplier: 2 },
			{ kind: 'proc_chance', multiplier: 3 },
			{ kind: 'proc_only' },
		]);
	});

	it('reads the tag of a tick and a stat it lowers', async () => {
		const log = (await parseLine(
			'[2.00] [Warrior (#1)] [Target 1] {SpellID: 100} tick Hit for 80.000 damage (SpellSchool: 1). (Threat: 80.000) [Versus Undead: {ItemID: 12345} -3 RangedAttackPower; {ItemID: 12345} +40 SpellDamage]',
		)) as DamageLog;
		expect(log.tick).toBe(true);
		expect(log.versus?.mobType).toBe(MobType.MobTypeUndead);
		expect(effects(log)).toEqual([
			{ kind: 'stat', stat: Stat.StatRangedAttackPower, amount: -3 },
			{ kind: 'stat', stat: Stat.StatSpellDamage, amount: 40 },
		]);
	});

	it('leaves a line without the tag with no versus', async () => {
		expect(((await parseLine(hit)) as DamageLog).versus).toBeUndefined();
	});

	it('skips an entry it cannot read and keeps the rest', async () => {
		const log = (await parseLine(`${hit} [Versus Beast: {SpellID: 1} +5 NotAStat; {SpellID: 2} x1.1; garbage]`)) as DamageLog;
		expect(sourceIds(log)).toEqual(['{SpellID: 2}']);
	});

	it('drops a tag whose mob type it does not know', async () => {
		expect(((await parseLine(`${hit} [Versus Nonsense: {SpellID: 2} x1.1]`)) as DamageLog).versus).toBeUndefined();
	});
});
