import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { GemColor } from '@generated/proto/common';
import { describe, expect, it, vi } from 'vitest';

import {
	BOLD,
	CAPPED_CHESTS,
	changesBetween,
	CHEST,
	holdsGem,
	INSCRIBED,
	metaOf,
	pairsOf,
	RAGESTEEL_BREASTPLATE,
	RAGESTEEL_SHOULDERS,
	retCapped,
	retInputs,
	RIGID,
	SHOULDER,
	SOVEREIGN_NIGHTSEYE,
	UNCAPPED_CHESTS,
	WRIST,
} from '../../testing/meta_repair_inputs';
import { bruteForceBestValue, repairValue } from '../../testing/meta_repair_oracle';
import { specWeightRecord } from '../../testing/spec_ep_weights';
import { gemContext } from './candidate-gems';
import { candidateSwapPreRepair, candidateSwapWithRepairs } from './gear-swap';
import { gemsForPhase, getGem } from './gems';
import { getItem } from './items';
import { gemColorCounts, isMetaConditionMet, socketBonusActive } from './meta';
import { bestMinimalRepair, type MinimalRepair, REPAIR_SEARCH_WORK_LIMIT, repairMetaGems, type SocketedItem } from './meta-repair';
import { Stat } from './stats';

vi.mock('@sim/proto/database', importOriginal => import('../../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const BOOTS = 30104;
const BELT = 30106;
const SHOULDER_30055 = 30055;

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
const rogueP2 = JSON.parse(readFileSync(path.join(REPO_ROOT, 'ui/specs/rogue/dps/gear_sets/p2.gear.json'), 'utf8')) as {
	items: ReadonlyArray<{ id?: number; gems?: readonly number[] }>;
};

function rogueAtDeficit(target: number) {
	const items: SocketedItem[] = rogueP2.items.map(it => ({
		itemId: it.id ?? 0,
		gems: [...(it.gems ?? [])],
	}));
	let removed = 0;
	outer: for (const it of items) {
		const item = getItem(it.itemId);
		if (!item) continue;
		for (let s = 0; s < it.gems.length; s++) {
			if (item.sockets[s] === GemColor.GemColorMeta || !it.gems[s]) continue;
			if (metaOf(items).deficit === target) break outer;
			const kept = it.gems[s]!;
			it.gems[s] = 0;
			if (metaOf(items).deficit > target) it.gems[s] = kept;
			else removed += 1;
		}
	}
	return { items, removed, deficit: metaOf(items).deficit };
}

describe('exact repair', () => {
	it('a chest candidate over the cap gets two Inscribed Noble Topaz and no Rigid Dawnstone', () => {
		const { equipment, capped } = retCapped();
		for (const { itemId } of CAPPED_CHESTS) {
			const out = candidateSwapWithRepairs(equipment, CHEST, itemId, capped).equipment;
			const changes = changesBetween(equipment, out, CHEST);
			expect([itemId, pairsOf(changes)]).toEqual([itemId, [`${BOLD}->${INSCRIBED}`, `${BOLD}->${INSCRIBED}`]]);
			expect(holdsGem(out, RIGID)).toBe(false);
		}
	});

	it('a chest candidate under the cap keeps two Rigid Dawnstones', () => {
		const { equipment, capped } = retCapped();
		for (const itemId of UNCAPPED_CHESTS) {
			const out = candidateSwapWithRepairs(equipment, CHEST, itemId, capped).equipment;
			expect([itemId, pairsOf(changesBetween(equipment, out, CHEST))]).toEqual([itemId, [`${BOLD}->${RIGID}`, `${BOLD}->${RIGID}`]]);
		}
	});

	it("with no budget, Heartshatter's repair is two Rigid Dawnstones", () => {
		const { equipment, gems } = retInputs();
		const out = candidateSwapWithRepairs(equipment, CHEST, 32365, gems).equipment;
		expect(pairsOf(changesBetween(equipment, out, CHEST))).toEqual([`${BOLD}->${RIGID}`, `${BOLD}->${RIGID}`]);
	});

	it("the budget caps the layout's total hit: Burning Rage's added pieces get one Rigid and one Inscribed", () => {
		const { equipment, capped } = retCapped();
		const shoulders = candidateSwapWithRepairs(equipment, SHOULDER, RAGESTEEL_SHOULDERS, capped).equipment;
		expect(changesBetween(equipment, shoulders, SHOULDER)).toEqual([]);
		const addedGear = candidateSwapWithRepairs(shoulders, CHEST, RAGESTEEL_BREASTPLATE, capped).equipment;
		expect(pairsOf(changesBetween(shoulders, addedGear, CHEST))).toEqual([`${BOLD}->${RIGID}`, `${BOLD}->${INSCRIBED}`]);
	});

	it('a recolor that switches a socket bonus on earns it: the Nightseye goes to the boots or the belt, not the shoulder', () => {
		const { equipment, capped } = retCapped();
		const out = candidateSwapWithRepairs(equipment, WRIST, 32574, capped).equipment;
		const changes = changesBetween(equipment, out, WRIST);
		expect(pairsOf(changes)).toEqual([`${BOLD}->${SOVEREIGN_NIGHTSEYE}`]);
		const where = `${changes[0]![0]}:${changes[0]![1]}`;
		expect([`${BOOTS}:0`, `${BELT}:1`]).toContain(where);
		expect(where.startsWith(`${SHOULDER_30055}:`)).toBe(false);
	});

	it('a deficit of 6 stays under the work limit, and past a small limit repair falls back to greedy with one warning', () => {
		const { items, deficit } = rogueAtDeficit(6);
		expect(deficit).toBe(6);
		const ctx = gemContext(gemsForPhase(2), specWeightRecord('rogue'), 'rogue');
		const found = bestMinimalRepair({
			items,
			weights: ctx.weights,
			allowedGems: ctx.fillGems,
			maxChanges: 7,
		});
		expect(found).toBeDefined();
		expect(found).not.toHaveProperty('overLimit');
		expect(found!.work).toBeLessThanOrEqual(REPAIR_SEARCH_WORK_LIMIT);

		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			const repaired = repairMetaGems({
				items,
				epWeights: ctx.weights,
				allowedGems: ctx.fillGems,
				workLimit: 1000,
			});
			expect(metaOf(repaired.items).status.kind).toBe('active');
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]![0])).toMatch(/^\[upgrades\] meta repair: exact search passed its work limit/);
		} finally {
			warn.mockRestore();
		}
	});
});

describe('repair matches brute force', () => {
	it('the search places only changes the meta needs', () => {
		const { equipment, gems } = retInputs();
		const pre = candidateSwapPreRepair(equipment, CHEST, 32365, gems);
		const hitBudget = { stat: Stat.StatMeleeHitRating, remaining: 93 };
		const found = bestMinimalRepair({
			items: pre.socketed,
			weights: gems.weights,
			allowedGems: gems.fillGems,
			hitBudget,
			maxChanges: 3,
		});
		expect(found).toBeDefined();
		expect(found).not.toHaveProperty('overLimit');
		const repair = found as MinimalRepair;
		expect(repair.recolors.map(c => `${c.from}->${c.to}`).sort()).toEqual([`${BOLD}->${RIGID}`, `${BOLD}->${RIGID}`]);
		const oracleEngine = { getItem, getGem, socketBonusActive, gemColorCounts, isMetaConditionMet };
		const oracleOpts = { items: pre.socketed, weights: gems.weightRecord, allowedGems: gems.fillGems, hitBudget, maxChanges: 3 };
		const best = bruteForceBestValue(oracleEngine, oracleOpts, 'reduced');
		expect(best).toBeDefined();
		expect(repair.value).toBeCloseTo(best!, 9);
		expect(repairValue(oracleEngine, oracleOpts, repair.items)).toBeCloseTo(best!, 9);
	});
});
