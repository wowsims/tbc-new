import { afterEach, describe, expect, it, vi } from 'vitest';

import { type GemEntry, getGem } from './gems';
import { repairMetaGems, type SocketedItem } from './meta-repair';

vi.mock('@sim/proto/database', importOriginal => import('../../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const BOLD_RED = 24027;
const RIGID_YELLOW = 24051;
const SOLID_BLUE = 24033;
const INSCRIBED_ORANGE = 24058;
const SOVEREIGN_PURPLE = 24054;
const JAGGED_GREEN = 24067;
const STONE_OF_BLADES_YELLOW = 33143;

const SWIFT_SKYFIRE_1_RED_2_YELLOW = 25894;
const RELENTLESS_2_RED_2_YELLOW_2_BLUE = 32409;
const MYSTICAL_SKYFIRE_MORE_BLUE_THAN_YELLOW = 25893;

const PLATE_HELM = 28559;
const CHAIN_HELM = 28576;

const JUSTICAR_SHOULDERS_YELLOW_RED = 29075;
const BRACERS_OF_HAVOK_YELLOW = 24250;
const SHATARI_ARMGUARDS_YELLOW = 28167;
const STRANGER_SHOULDERPADS_RED = 30055;
const DESTROYER_GREAVES_RED = 30121;
const ONSLAUGHT_GAUNTLETS_RED = 30969;
const SHATTRATH_WRAPS_RED = 28174;
const DESTROYER_LEGGUARDS_RED = 30116;
const AUCHENAI_BRACERS_RED = 28170;

const STR = '0';
const STA = '2';
const HIT = '20';
const CRIT = '21';

const gems = (...ids: number[]): GemEntry[] => ids.map(id => getGem(id)!);

afterEach(() => {
	vi.restoreAllMocks();
});

describe('exact meta repair', () => {
	it('of two sockets that give the same colors, recolors the one that switches the socket bonus on', () => {
		const items: SocketedItem[] = [
			{ itemId: PLATE_HELM, gems: [SWIFT_SKYFIRE_1_RED_2_YELLOW] },
			{ itemId: JUSTICAR_SHOULDERS_YELLOW_RED, gems: [BOLD_RED, BOLD_RED] },
			{ itemId: BRACERS_OF_HAVOK_YELLOW, gems: [RIGID_YELLOW] },
		];
		const out = repairMetaGems({ items, epWeights: { [STR]: 1, [HIT]: 1 }, allowedGems: gems(BOLD_RED, RIGID_YELLOW) });
		expect(out.items.map(it => it.gems)).toEqual([[SWIFT_SKYFIRE_1_RED_2_YELLOW], [RIGID_YELLOW, BOLD_RED], [RIGID_YELLOW]]);
		expect(out.recolors).toEqual([{ itemId: JUSTICAR_SHOULDERS_YELLOW_RED, itemIndex: 1, socketIndex: 0, from: BOLD_RED, to: RIGID_YELLOW }]);
	});

	it('places a unique gem once, though it would be worth more on two items', () => {
		const items: SocketedItem[] = [
			{ itemId: PLATE_HELM, gems: [SWIFT_SKYFIRE_1_RED_2_YELLOW] },
			{ itemId: STRANGER_SHOULDERPADS_RED, gems: [BOLD_RED] },
			{ itemId: SHATTRATH_WRAPS_RED, gems: [BOLD_RED] },
			{ itemId: DESTROYER_LEGGUARDS_RED, gems: [BOLD_RED] },
		];
		const out = repairMetaGems({
			items,
			epWeights: { [STR]: 1, [HIT]: 1, [CRIT]: 1 },
			allowedGems: gems(BOLD_RED, RIGID_YELLOW, STONE_OF_BLADES_YELLOW),
		});
		expect(out.recolors).toHaveLength(2);
		expect(out.items.flatMap(it => it.gems).sort((a, b) => a - b)).toEqual(
			[BOLD_RED, RIGID_YELLOW, SWIFT_SKYFIRE_1_RED_2_YELLOW, STONE_OF_BLADES_YELLOW].sort((a, b) => a - b),
		);
	});
});

describe('meta repair past the work limit', () => {
	const warnOnce = () => vi.spyOn(console, 'warn').mockImplementation(() => {});

	it('drops a greedy recolor the meta no longer needs, and keeps the one it does', () => {
		warnOnce();
		const items: SocketedItem[] = [
			{ itemId: CHAIN_HELM, gems: [RELENTLESS_2_RED_2_YELLOW_2_BLUE] },
			{ itemId: STRANGER_SHOULDERPADS_RED, gems: [BOLD_RED] },
			{ itemId: DESTROYER_GREAVES_RED, gems: [BOLD_RED] },
			{ itemId: ONSLAUGHT_GAUNTLETS_RED, gems: [BOLD_RED] },
			{ itemId: BRACERS_OF_HAVOK_YELLOW, gems: [RIGID_YELLOW] },
			{ itemId: AUCHENAI_BRACERS_RED, gems: [SOLID_BLUE] },
		];
		const out = repairMetaGems({
			items,
			epWeights: { [STR]: 1, [STA]: 1, [HIT]: 1 },
			allowedGems: gems(INSCRIBED_ORANGE, SOVEREIGN_PURPLE, JAGGED_GREEN),
			workLimit: 1,
		});
		expect(out.items.map(it => it.gems)).toEqual([
			[RELENTLESS_2_RED_2_YELLOW_2_BLUE],
			[BOLD_RED],
			[JAGGED_GREEN],
			[BOLD_RED],
			[RIGID_YELLOW],
			[SOLID_BLUE],
		]);
		expect(out.recolors).toEqual([{ itemId: DESTROYER_GREAVES_RED, itemIndex: 2, socketIndex: 0, from: BOLD_RED, to: JAGGED_GREEN }]);
	});

	it('repairs a more-blue-than-yellow meta at equal blue and yellow', () => {
		warnOnce();
		const items: SocketedItem[] = [
			{ itemId: PLATE_HELM, gems: [MYSTICAL_SKYFIRE_MORE_BLUE_THAN_YELLOW] },
			{ itemId: BRACERS_OF_HAVOK_YELLOW, gems: [RIGID_YELLOW] },
			{ itemId: SHATARI_ARMGUARDS_YELLOW, gems: [SOLID_BLUE] },
		];
		const out = repairMetaGems({
			items,
			epWeights: { [STA]: 1, [HIT]: 1 },
			allowedGems: gems(RIGID_YELLOW, SOLID_BLUE),
			workLimit: 1,
		});
		expect(out.items.map(it => it.gems)).toEqual([[MYSTICAL_SKYFIRE_MORE_BLUE_THAN_YELLOW], [SOLID_BLUE], [SOLID_BLUE]]);
		expect(out.recolors).toEqual([{ itemId: BRACERS_OF_HAVOK_YELLOW, itemIndex: 1, socketIndex: 0, from: RIGID_YELLOW, to: SOLID_BLUE }]);
	});
});
