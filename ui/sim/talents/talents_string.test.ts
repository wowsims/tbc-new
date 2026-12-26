import { MageTalents } from '@generated/proto/mage';
import { talentStringToProto } from '@sim/talents/factory';
import { mageTalentsConfig } from '@sim/talents/mage';
import { describe, expect, it } from 'vitest';

import { parseTalentsString, serializeTalentsString, totalPointsSpent, treePointTotal, withTalentPoints, withTreeCleared } from './talents_string';

const MAGE_DEFAULT = '2500052300030150330125--053500031003001';

describe('talents string codec', () => {
	it('round-trips a real TBC default byte-identically, empty middle tree and all', () => {
		expect(serializeTalentsString(parseTalentsString(mageTalentsConfig, MAGE_DEFAULT))).toBe(MAGE_DEFAULT);
	});

	it('keeps the empty middle tree as an empty run rather than collapsing the dashes', () => {
		const points = parseTalentsString(mageTalentsConfig, MAGE_DEFAULT);
		expect(treePointTotal(points, 1)).toBe(0);
		expect(
			serializeTalentsString(points)
				.split('-')
				.map(tree => tree.length),
		).toEqual([22, 0, 15]);
	});

	it('widens a short string to the config shape and trims it back', () => {
		const points = parseTalentsString(mageTalentsConfig, '25');
		expect(points[0].length).toBe(mageTalentsConfig[0].talents.length);
		expect(points[1].every(value => value === 0)).toBe(true);
		expect(serializeTalentsString(points)).toBe('25');
	});

	it('trims trailing zeroes and trailing empty trees', () => {
		expect(
			serializeTalentsString([
				[1, 0, 0],
				[0, 0, 0],
				[0, 0, 0],
			]),
		).toBe('1');
		expect(
			serializeTalentsString([
				[0, 0, 0],
				[0, 0, 0],
				[0, 0, 2],
			]),
		).toBe('--002');
	});

	it('clamps a digit above the talent maximum, as setPoints did', () => {
		const firstMax = mageTalentsConfig[0].talents[0].maxPoints;
		expect(parseTalentsString(mageTalentsConfig, '9')[0][0]).toBe(firstMax);
	});

	it('reads a non-digit as unspent', () => {
		expect(parseTalentsString(mageTalentsConfig, 'x5')[0][0]).toBe(0);
		expect(parseTalentsString(mageTalentsConfig, 'x5')[0][1]).toBe(5);
	});

	it('replaces one talent without disturbing the rest', () => {
		const points = parseTalentsString(mageTalentsConfig, MAGE_DEFAULT);
		const next = withTalentPoints(points, 2, 0, 3);
		expect(next[2][0]).toBe(3);
		expect(next[0]).toEqual(points[0]);
		expect(totalPointsSpent(next)).toBe(totalPointsSpent(points) + 3);
	});

	it('clears exactly one tree', () => {
		const points = parseTalentsString(mageTalentsConfig, MAGE_DEFAULT);
		const next = withTreeCleared(points, 0);
		expect(treePointTotal(next, 0)).toBe(0);
		expect(treePointTotal(next, 2)).toBe(treePointTotal(points, 2));
		expect(serializeTalentsString(next)).toBe('--053500031003001');
	});

	it('counts 61 points in a full default build', () => {
		expect(totalPointsSpent(parseTalentsString(mageTalentsConfig, MAGE_DEFAULT))).toBe(61);
	});

	// A saved or edited build can be longer than the tree it is read into. Walking the string and
	// indexing the config read past the end and threw on undefined.fieldName during page load.
	it('reads a build longer than the tree, or with a tree too many, without throwing', () => {
		const [arcane, fire, frost] = MAGE_DEFAULT.split('-');
		// Pad to the tree's exact width before overflowing: extra digits inside the tree are read legitimately.
		const overlongTree = [arcane.padEnd(mageTalentsConfig[0].talents.length, '0') + '555', fire, frost].join('-');
		const extraTree = `${MAGE_DEFAULT}-555`;
		const expected = talentStringToProto(MageTalents.create(), MAGE_DEFAULT, mageTalentsConfig);

		expect(talentStringToProto(MageTalents.create(), overlongTree, mageTalentsConfig)).toEqual(expected);
		expect(talentStringToProto(MageTalents.create(), extraTree, mageTalentsConfig)).toEqual(expected);
	});

	it('reads a build shorter than the tree, and an empty one', () => {
		expect(() => talentStringToProto(MageTalents.create(), '25', mageTalentsConfig)).not.toThrow();
		expect(talentStringToProto(MageTalents.create(), '', mageTalentsConfig)).toEqual(MageTalents.create());
	});
});
