import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Class } from '@generated/proto/common';
import { describe, expect, it } from 'vitest';

import { classTalentsConfig, normalizeTalentString, talentStringToProto } from './factory';
import { mageTalentsConfig } from './mage';

const MAGE_DEFAULT = '2500052300030150330125--053500031003001';
const SPECS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../specs');

// Every preset build, with the class whose trees it is written for (its spec folder).
const presetBuilds = (): Array<[string, string]> =>
	readdirSync(SPECS_DIR, { withFileTypes: true })
		.filter(entry => entry.isDirectory())
		.flatMap(({ name: className }) =>
			readdirSync(path.join(SPECS_DIR, className), { recursive: true, encoding: 'utf-8' })
				.filter(file => file.endsWith('presets.ts'))
				.flatMap(file =>
					[...readFileSync(path.join(SPECS_DIR, className, file), 'utf-8').matchAll(/makePresetTalents\('[^']*', '([^']*)'\)/g)].map(
						([, build]): [string, string] => [className, build],
					),
				),
		);

describe('normalizeTalentString', () => {
	it('drops the digits past a tree end and a tree too many, as the trees read the string', () => {
		const [arcane, fire, frost] = MAGE_DEFAULT.split('-');
		const overlongTree = [arcane.padEnd(mageTalentsConfig[0].talents.length, '0') + '555', fire, frost].join('-');

		expect(normalizeTalentString(overlongTree, mageTalentsConfig)).toBe(MAGE_DEFAULT);
		expect(normalizeTalentString(`${MAGE_DEFAULT}-555`, mageTalentsConfig)).toBe(MAGE_DEFAULT);
	});

	it('caps a digit at its talent maximum and reads anything else as unspent', () => {
		const firstMax = mageTalentsConfig[0].talents[0].maxPoints;
		expect(normalizeTalentString('9', mageTalentsConfig)).toBe(String(firstMax));
		expect(normalizeTalentString('x5', mageTalentsConfig)).toBe('05');
	});

	it('trims trailing zeroes and dashes, and keeps an empty build empty', () => {
		expect(normalizeTalentString('2500--000', mageTalentsConfig)).toBe('25');
		expect(normalizeTalentString('', mageTalentsConfig)).toBe('');
	});

	// Preset and saved-build matching compares strings, so a preset must come back as written.
	it('leaves every preset build as written', () => {
		const builds = presetBuilds();
		expect(builds.length).toBeGreaterThan(20);
		builds.forEach(([className, build]) => {
			const config = classTalentsConfig[Class[`Class${className[0].toUpperCase()}${className.slice(1)}` as keyof typeof Class]];
			expect(normalizeTalentString(build, config), `${className} ${build}`).toBe(build);
		});
	});
});

describe('talentStringToProto', () => {
	// The engine takes a one-point talent for any digit above 0, so a digit of 2 on one must not read as unspent.
	it('takes a one-point talent for any digit above zero', () => {
		const config = [
			{
				talents: [
					{ fieldName: 'single', maxPoints: 1 },
					{ fieldName: 'ranked', maxPoints: 3 },
					{ fieldName: 'unspent', maxPoints: 1 },
				],
			},
		];
		const proto = talentStringToProto({ single: false, ranked: 0, unspent: true }, '230', config as never);
		expect(proto).toEqual({ single: true, ranked: 3, unspent: false });
	});
});
