import { Class } from '@generated/proto/common';
import { describe, expect, it } from 'vitest';

import { mageTalentsConfig } from '../talents/mage';
import { Player } from './player';

const MAGE_DEFAULT = '2500052300030150330125--053500031003001';

// Import, a saved build, a link and saved settings all reach the player through setTalentsString. A build longer than
// its trees was stored as given: the page read it, but the engine panicked on the talent it has no field for
// ("Couldn't find proto field for talent #67") until a talent was edited.
describe('Player.setTalentsString', () => {
	const setup = (stored = '') => {
		const player = {
			playerSpec: { classID: Class.ClassMage },
			slice: () => ({ talentsString: stored }),
			getTalentsString: () => stored,
			patch: (_field: string, talentsString: string) => {
				stored = talentsString;
			},
		} as unknown as Player<any>;
		const set = (talentsString: string) => Player.prototype.setTalentsString.call(player, talentsString);
		return { set, stored: () => Player.prototype.getTalentsString.call(player) };
	};

	it('stores an over-long build as the trees read it, so the request carries no talent past a tree end', () => {
		const { set, stored } = setup();
		const [arcane, fire, frost] = MAGE_DEFAULT.split('-');
		const overlong = [arcane.padEnd(mageTalentsConfig[0].talents.length, '0') + '555', fire, `${frost}0000000000000000005`, '555'].join('-');

		set(overlong);

		expect(stored()).toBe(MAGE_DEFAULT);
		stored()
			.split('-')
			.forEach((tree, treeIdx) => expect(tree.length).toBeLessThanOrEqual(mageTalentsConfig[treeIdx].talents.length));
	});

	it('leaves a build that is already as the trees read it unchanged', () => {
		const { set, stored } = setup('25');
		set('2500--');
		expect(stored()).toBe('25');
		set(MAGE_DEFAULT);
		expect(stored()).toBe(MAGE_DEFAULT);
	});
});

describe('Player.getBrokenTalentNames', () => {
	const brokenNames = (talentsString: string) =>
		Player.prototype.getBrokenTalentNames.call({
			playerSpec: { classID: Class.ClassMage },
			getTalentsString: () => talentsString,
		} as unknown as Player<any>);

	it('names nothing in a build the game allows, and the talent whose tier is not open in one it does not', () => {
		expect(brokenNames(MAGE_DEFAULT)).toEqual([]);

		const secondTier = mageTalentsConfig[0].talents.findIndex(talent => talent.location.rowIdx === 1);
		expect(brokenNames('0'.repeat(secondTier) + '1')).toEqual([mageTalentsConfig[0].talents[secondTier].fancyName]);
	});
});
