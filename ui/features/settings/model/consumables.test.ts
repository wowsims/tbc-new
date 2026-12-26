import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Stat } from '@generated/proto/common';
import { describe, expect, it } from 'vitest';

import { OVERWRITING_BUFFS } from './consumables';

const BUFFS_GO = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../sim/core/buffs.go'), 'utf8');

// The buffs' amounts are in no database, so the settings repeat them. This fails when the sim's differ or it gains one.
describe('OVERWRITING_BUFFS', () => {
	it('repeats every raid buff the sim files under StatBuffCategory, with its amount', () => {
		const buffs = BUFFS_GO.split(/^func /m).filter(body => /\bStatBuffCategory\b/.test(body));
		const bids = buffs.slice(1).map(body => body.match(/stats\.(\w+), (\d+), /)!.slice(1, 3));

		expect(bids).toEqual(OVERWRITING_BUFFS.map(({ stat, amount }) => [Stat[stat].replace('Stat', ''), String(amount)]));
	});
});
