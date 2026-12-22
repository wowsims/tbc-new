import { APLRotation } from '@generated/proto/apl';
import { makePlayer } from '@testing/apl/player';
import { describe, expect, it, vi } from 'vitest';

import { actionKinds } from './action_kinds';
import { actionKindOptions, valueKindOptions, withSavedKind } from './kind_options';
import { valueKinds } from './value_kinds';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

const player = (): any => makePlayer(APLRotation.create());

describe('valueKindOptions includeIf', () => {
	it('drops a prepull-excluded kind when isPrepull is true, and keeps it otherwise', () => {
		const notPrepull = valueKindOptions(player(), false, false).map(option => option.value);
		const prepull = valueKindOptions(player(), true, false).map(option => option.value);
		expect(notPrepull).toContain('currentTime');
		expect(prepull).not.toContain('currentTime');
	});
});

describe('actionKindOptions includeIf', () => {
	it('drops a prepull-excluded kind when isPrepull is true, and keeps it otherwise', () => {
		const notPrepull = actionKindOptions(player(), false).map(option => option.value);
		const prepull = actionKindOptions(player(), true).map(option => option.value);
		expect(notPrepull).toContain('multidot');
		expect(prepull).not.toContain('multidot');
	});
});

describe('kind tooltip', () => {
	it('wraps the short description and appends the full description when one exists', () => {
		const options = valueKindOptions(player(), false, false);
		const withFull = options.find(option => option.value === 'const');
		expect(withFull?.tooltip).toBe(`<p>${valueKinds.const.shortDescription}</p> ${valueKinds.const.fullDescription}`);
	});

	it('is just the short description when there is no full description', () => {
		const options = valueKindOptions(player(), false, false);
		const shortOnly = options.find(option => option.value === 'cmp');
		expect(valueKinds.cmp.fullDescription).toBeUndefined();
		expect(shortOnly?.tooltip).toBe(valueKinds.cmp.shortDescription);
	});
});

describe('withSavedKind', () => {
	const offered = [{ value: 'math', label: 'Math' }];

	it('leaves the options alone for a kind the menu offers, and for no kind', () => {
		expect(withSavedKind(offered, 'math', 'Math')).toBe(offered);
		expect(withSavedKind<string | undefined>(offered, undefined, undefined)).toBe(offered);
	});

	it('names a saved kind no menu offers, by its own key when it has no label', () => {
		expect(withSavedKind(offered, 'currentSolarEnergy', 'Solar Energy')).toEqual([...offered, { value: 'currentSolarEnergy', label: 'Solar Energy' }]);
		expect(withSavedKind(offered, 'catOptimalRotationAction', '')).toEqual([
			...offered,
			{ value: 'catOptimalRotationAction', label: 'catOptimalRotationAction' },
		]);
	});
});

describe('table insertion order', () => {
	it('valueKindOptions preserves the value-kind table order', () => {
		const order = Object.keys(valueKinds);
		const indices = valueKindOptions(player(), false, false).map(option => order.indexOf(option.value));
		expect(indices).toEqual([...indices].sort((a, b) => a - b));
		expect(new Set(indices).size).toBe(indices.length);
	});

	it('actionKindOptions preserves the action-kind table order', () => {
		const order = Object.keys(actionKinds);
		const indices = actionKindOptions(player(), false).map(option => order.indexOf(option.value));
		expect(indices).toEqual([...indices].sort((a, b) => a - b));
		expect(new Set(indices).size).toBe(indices.length);
	});
});
