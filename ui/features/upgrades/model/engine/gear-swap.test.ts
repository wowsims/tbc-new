import { describe, expect, it, vi } from 'vitest';

import { gemContext } from './candidate-gems';
import { candidateSwapWithRepairs } from './gear-swap';
import { getGem } from './gems';
import { SIM_ORDER, type SimItemSpec } from './slots';

vi.mock('@sim/proto/database', importOriginal => import('../../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const HEAD = SIM_ORDER.indexOf('head');
const SHOULDER = SIM_ORDER.indexOf('shoulder');
const WRIST = SIM_ORDER.indexOf('wrist');
const MAINHAND = SIM_ORDER.indexOf('mainhand');
const OFFHAND = SIM_ORDER.indexOf('offhand');

const BOLD_RED = 24027;
const RIGID_YELLOW = 24051;
const SWIFT_SKYFIRE_1_RED_2_YELLOW = 25894;

const PLATE_HELM = 28559;
const JUSTICAR_SHOULDERS_YELLOW_RED = 29075;
const SOULCLOTH_SHOULDERS_YELLOW_RED = 21864;
const BRACERS_OF_HAVOK_YELLOW = 24250;
const SHATARI_ARMGUARDS_YELLOW = 28167;

const BLACKBLADE_TWO_HANDER = 12592;
const RUNEBLADE_TWO_HANDER = 13505;
const TEEBUS_LONGSWORD_ONE_HANDER = 1728;
const GRAND_MARSHALS_LONGSWORD_ONE_HANDER = 12584;
const SKULLFLAME_SHIELD = 1168;

const MAJOR_AGILITY_2H = 2670;

function gear(filled: Record<number, SimItemSpec>): SimItemSpec[] {
	return SIM_ORDER.map((_, i) => filled[i] ?? { gems: [] });
}

const strAndHit = gemContext([getGem(BOLD_RED)!, getGem(RIGID_YELLOW)!], { '0': 1, '20': 1 });

describe('recolors a swap reports', () => {
	it('leaves out a recolor inside the swapped item, though the gear was repaired', () => {
		const worn = gear({
			[HEAD]: { id: PLATE_HELM, gems: [SWIFT_SKYFIRE_1_RED_2_YELLOW] },
			[SHOULDER]: { id: SOULCLOTH_SHOULDERS_YELLOW_RED, gems: [BOLD_RED, BOLD_RED] },
			[WRIST]: { id: BRACERS_OF_HAVOK_YELLOW, gems: [RIGID_YELLOW] },
		});
		const out = candidateSwapWithRepairs(worn, SHOULDER, JUSTICAR_SHOULDERS_YELLOW_RED, strAndHit);
		expect(out.equipment[SHOULDER]).toEqual({ id: JUSTICAR_SHOULDERS_YELLOW_RED, gems: [RIGID_YELLOW, BOLD_RED] });
		expect(out.repaired).toBe(true);
		expect(out.recolors).toEqual([]);
	});

	it('lists a recolor in another worn item', () => {
		const worn = gear({
			[HEAD]: { id: PLATE_HELM, gems: [SWIFT_SKYFIRE_1_RED_2_YELLOW] },
			[SHOULDER]: { id: JUSTICAR_SHOULDERS_YELLOW_RED, gems: [BOLD_RED, BOLD_RED] },
			[WRIST]: { id: BRACERS_OF_HAVOK_YELLOW, gems: [RIGID_YELLOW] },
		});
		const out = candidateSwapWithRepairs(worn, WRIST, SHATARI_ARMGUARDS_YELLOW, strAndHit);
		expect(out.equipment[SHOULDER]).toEqual({ id: JUSTICAR_SHOULDERS_YELLOW_RED, gems: [RIGID_YELLOW, BOLD_RED] });
		expect(out.recolors).toEqual([{ itemId: JUSTICAR_SHOULDERS_YELLOW_RED, itemIndex: SHOULDER, socketIndex: 0, from: BOLD_RED, to: RIGID_YELLOW }]);
	});
});

describe('enchant on the swapped item', () => {
	const worn = gear({ [MAINHAND]: { id: BLACKBLADE_TWO_HANDER, gems: [], enchant: MAJOR_AGILITY_2H } });

	it('a one-hander does not keep a two-hand-only enchant', () => {
		const out = candidateSwapWithRepairs(worn, MAINHAND, TEEBUS_LONGSWORD_ONE_HANDER, strAndHit);
		expect(out.equipment[MAINHAND]).toEqual({ id: TEEBUS_LONGSWORD_ONE_HANDER, gems: [] });
	});

	it('another two-hander keeps it', () => {
		const out = candidateSwapWithRepairs(worn, MAINHAND, RUNEBLADE_TWO_HANDER, strAndHit);
		expect(out.equipment[MAINHAND]).toEqual({ id: RUNEBLADE_TWO_HANDER, gems: [], enchant: MAJOR_AGILITY_2H });
	});
});

describe('off hand under a main-hand swap', () => {
	const worn = gear({
		[MAINHAND]: { id: TEEBUS_LONGSWORD_ONE_HANDER, gems: [] },
		[OFFHAND]: { id: SKULLFLAME_SHIELD, gems: [] },
	});

	it('a two-hander empties the off hand and reports the item it took off', () => {
		const out = candidateSwapWithRepairs(worn, MAINHAND, BLACKBLADE_TWO_HANDER, strAndHit);
		expect(out.equipment[MAINHAND]).toEqual({ id: BLACKBLADE_TWO_HANDER, gems: [] });
		expect(out.equipment[OFFHAND]).toEqual({ gems: [] });
		expect(out.removed).toEqual([{ slotIndex: OFFHAND, itemId: SKULLFLAME_SHIELD }]);
	});

	it('a one-hander leaves the off hand on', () => {
		const out = candidateSwapWithRepairs(worn, MAINHAND, GRAND_MARSHALS_LONGSWORD_ONE_HANDER, strAndHit);
		expect(out.equipment[OFFHAND]).toEqual({ id: SKULLFLAME_SHIELD, gems: [] });
		expect(out.removed).toEqual([]);
	});
});
