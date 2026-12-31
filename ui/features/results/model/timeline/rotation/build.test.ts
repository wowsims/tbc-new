import { OtherAction } from '@generated/proto/common';
import { ResourceType } from '@generated/proto/spell';
import { ActionId } from '@sim/proto/action_id';
import type { AuraUptimeLog, CastLog, ResourceGroupLog } from '@sim/proto/combat_log';
import type { UnitMetrics } from '@sim/proto/sim_result';
import { describe, expect, it, vi } from 'vitest';

import { buildRotationModel } from './build';
import type { AuraRow, CastItem, CastRow, ResourceItem, ResourceRow } from './types';

const SEAL = ActionId.fromSpellId(20293);

const cast = (timestamp: number): CastLog =>
	({
		actionId: SEAL,
		timestamp,
		castTime: 0,
		gcd: 0,
		effectiveTime: 0,
		travelTime: 0,
		cancelTime: 0,
		delay: 0,
		castCancelledLog: null,
		damageDealtLogs: [],
	}) as unknown as CastLog;

const unit = (castLogs: Array<CastLog>) =>
	({
		castLogs,
		auraUptimeLogs: [],
		groupedResourceLogs: new Proxy({}, { get: () => [] }),
		pets: [],
		getMeleeActions: () => [],
		getSpellActions: () => [],
	}) as unknown as UnitMetrics;

const stacks = (timestamps: Array<number>) => {
	const model = buildRotationModel({ player: unit(timestamps.map(cast)), targets: [unit([])], duration: 30, showGcd: false });
	const row = model.rows.find(r => r.kind === 'cast') as CastRow;
	return (row.items as Array<CastItem>).map(item => item.stack.map(log => log.timestamp));
};

const castOf = (actionId: ActionId, timestamp: number, travelTime = 0): CastLog => ({ ...cast(timestamp), actionId, travelTime }) as CastLog;

const castRows = (castLogs: Array<CastLog>) =>
	buildRotationModel({ player: unit(castLogs), targets: [unit([])], duration: 30, showGcd: false }).rows.filter((r): r is CastRow => r.kind === 'cast');

describe('cast rows', () => {
	it('draws a finisher at every combo point count in one row, labelled with the rank and without the combo points', async () => {
		vi.spyOn(ActionId, 'getTooltipData').mockImplementation(async () => ({ name: 'Eviscerate', icon: '', rank: 10 }) as never);
		const [five, three] = await Promise.all([ActionId.fromSpellId(26865, 0, 5).fill(), ActionId.fromSpellId(26865, 0, 3).fill()]);
		const rows = castRows([castOf(five, 1), castOf(three, 5)]);

		expect(rows.map(row => row.label)).toEqual(['Eviscerate (Rank 10)']);
		const items = rows[0].items.filter((item): item is CastItem => item.kind === 'cast');
		expect(items.map(item => item.log.actionId!.name)).toEqual(['Eviscerate (5 CP) (Rank 10)', 'Eviscerate (3 CP) (Rank 10)']);
	});

	it('keeps the main-hand and off-hand autos in rows of their own', () => {
		const attack = (tag: number) => ActionId.fromOtherId(OtherAction.OtherActionAttack, tag);
		expect(castRows([castOf(attack(1), 1), castOf(attack(2), 1.5)])).toHaveLength(2);
	});

	it('keeps the tags of a spell outside the grouped list in rows of their own', () => {
		expect(castRows([castOf(ActionId.fromSpellId(20293), 1), castOf(ActionId.fromSpellId(20293, 0, 1), 2)])).toHaveLength(2);
	});
});

describe('buffs section', () => {
	const aura = (actionId: ActionId): AuraUptimeLog => ({ actionId, timestamp: 1, gainedAt: 1, fadedAt: 3, stacksChange: [] }) as unknown as AuraUptimeLog;

	const build = (castLogs: Array<CastLog>, auraUptimeLogs: Array<AuraUptimeLog>) => {
		const player = { ...unit(castLogs), auraUptimeLogs } as unknown as UnitMetrics;
		return buildRotationModel({ player, targets: [unit([])], duration: 30, showGcd: false });
	};

	const BESTIAL_WRATH = ActionId.fromSpellId(19574);
	const BEAST_WITHIN = ActionId.fromSpellId(34471);

	it('draws an aura mapped onto a cast row in that row and gives it no Buffs row', () => {
		const model = build([castOf(BESTIAL_WRATH, 1)], [aura(BEAST_WITHIN)]);
		const rows = model.rows.filter((r): r is CastRow => r.kind === 'cast');
		expect(rows).toHaveLength(1);
		expect(rows[0].items.filter(item => item.kind === 'aura')).toHaveLength(1);
		expect(model.rows.filter(r => r.kind === 'aura')).toHaveLength(0);
	});

	it('keeps the Buffs row of an aura with no cast to map onto', () => {
		const model = build([castOf(BESTIAL_WRATH, 1)], [aura(ActionId.fromSpellId(12345))]);
		expect(model.rows.filter(r => r.kind === 'aura')).toHaveLength(1);
	});

	describe("the raid's Windfury Totem", () => {
		const auraRows = async (spellIds: Array<number>) => {
			vi.spyOn(ActionId, 'getTooltipData').mockImplementation(async () => ({ name: 'Windfury Totem', icon: '' }) as never);
			const ids = await Promise.all(spellIds.map(spellId => ActionId.fromSpellId(spellId, 0, -1).fill()));
			return build([], ids.map(aura)).rows.filter((r): r is AuraRow => r.kind === 'aura');
		};

		it('leaves the standing totem to the row of the aura that rolls its proc', async () => {
			const rows = await auraRows([25587, 25580]);
			expect(rows.map(row => [row.actionId.spellId, row.label, row.items.length])).toEqual([[25580, 'Windfury Totem (External)', 1]]);
		});

		it('keeps the standing totem on a row of its own without the aura that rolls the proc', async () => {
			expect((await auraRows([25587])).map(row => row.actionId.spellId)).toEqual([25587]);
		});
	});
});

describe('resource rows', () => {
	const group = (resourceType: ResourceType, timestamp: number, valueBefore: number, valueAfter: number): ResourceGroupLog =>
		({ resourceType, timestamp, valueBefore, valueAfter, maxValue: 1000, logs: [] }) as unknown as ResourceGroupLog;

	const resourceItems = (resourceType: ResourceType, groups: Array<ResourceGroupLog>) => {
		const player = {
			...unit([]),
			groupedResourceLogs: new Proxy({}, { get: (_, key) => (Number(key) === resourceType ? groups : []) }),
		} as unknown as UnitMetrics;
		const rows = buildRotationModel({ player, targets: [unit([])], duration: 30, showGcd: false }).rows.filter(
			(r): r is ResourceRow => r.kind === 'resource',
		);
		expect(rows).toHaveLength(1);
		return rows[0].items as Array<ResourceItem>;
	};

	const regen = (resourceType: ResourceType) => [group(resourceType, 0, 1000, 1000), group(resourceType, 0.1, 400, 450), group(resourceType, 0.2, 450, 500)];

	it('draws mana as a percent per step', () => {
		const items = resourceItems(ResourceType.ResourceTypeMana, regen(ResourceType.ResourceTypeMana));
		expect(items.map(item => [item.display, item.text])).toEqual([
			['percent', '100%'],
			['percent', '45%'],
			['percent', '50%'],
		]);
	});

	it('draws energy as a level bar per step, without a number in the block', () => {
		const items = resourceItems(ResourceType.ResourceTypeEnergy, regen(ResourceType.ResourceTypeEnergy));
		expect(items.map(item => [item.display, item.fillPercent, item.text])).toEqual([
			['fill', 100, ''],
			['fill', 45, ''],
			['fill', 50, ''],
		]);
	});

	it('ends a slice before the pull where the next group starts, even at 0', () => {
		const mana = ResourceType.ResourceTypeMana;
		const items = resourceItems(mana, [group(mana, -0.1, 1000, 900), group(mana, 0, 900, 900), group(mana, 0.1, 900, 950)]);
		expect(items.map(item => [item.start, item.end])).toEqual([
			[-0.1, 0],
			[0, 0.1],
			[0.1, 30],
		]);
	});

	it('keeps health as a percent and rage as a number', () => {
		expect(resourceItems(ResourceType.ResourceTypeHealth, regen(ResourceType.ResourceTypeHealth))[1]).toMatchObject({ display: 'percent', text: '45%' });
		expect(resourceItems(ResourceType.ResourceTypeRage, regen(ResourceType.ResourceTypeRage))[1]).toMatchObject({ display: 'number', text: '450' });
	});
});

describe('cast stacks', () => {
	it('runs casts closer than the window into one stack, each carrying the casts before it', () => {
		expect(stacks([1, 1, 1.15, 5])).toEqual([[1], [1, 1], [1, 1, 1.15], [5]]);
	});

	it('starts a new stack after a gap of the window or more', () => {
		expect(stacks([1, 1.22])).toEqual([[1], [1.22]]);
	});
});
