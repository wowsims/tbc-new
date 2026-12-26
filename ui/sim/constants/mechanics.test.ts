import { expect, it } from 'vitest';

import { defenseReduction } from './mechanics';

it('counts whole points of defense skill as the sim does', () => {
	expect([0, 122, 123, 246, 491, 492].map(rating => Math.round(defenseReduction(rating) / 0.04))).toEqual([0, 51, 52, 104, 207, 208]);
});
