import { SimSettingCategories } from '@sim/constants/sim_settings';
import { getEnumValues } from '@sim/utils/collections';
import { describe, expect, it } from 'vitest';

import { CATEGORY_OPTIONS, EXPORT_CATEGORY_OPTIONS } from './categories';

describe('CATEGORY_OPTIONS', () => {
	it('holds exactly one option for every settings category, so the link import dialog can show each', () => {
		const categories = CATEGORY_OPTIONS.map(option => option.category);

		expect([...categories].sort()).toEqual([...(getEnumValues(SimSettingCategories) as Array<SimSettingCategories>)].sort());
	});

	it('leaves the UI settings out of the exporter', () => {
		expect(EXPORT_CATEGORY_OPTIONS.map(option => option.category)).not.toContain(SimSettingCategories.UISettings);
	});
});
