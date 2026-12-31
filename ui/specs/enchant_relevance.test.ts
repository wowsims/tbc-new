import { isEnchantRelevantFor } from '@sim/settings/enchant_relevance';
import type { SpecDefinition } from '@sim/spec_config';
import { loadRealDatabase } from '@testing/sim/real_database';
import { describe, expect, it } from 'vitest';

const modules = import.meta.glob<{ default: SpecDefinition<any> }>('./*/*/spec.ts');

describe.each(Object.entries(modules))('%s', (_path, load) => {
	it('lists every enchant its gear presets wear', async () => {
		const [{ default: config }, db] = await Promise.all([load(), loadRealDatabase()]);
		const worn = config.presets.gear.flatMap(({ gear }) =>
			db
				.lookupEquipmentSpec(gear)
				.asArray()
				.flatMap(item => item?.enchant ?? []),
		);

		expect(worn.length).toBeGreaterThan(0);
		expect([...new Set(worn.filter(enchant => !isEnchantRelevantFor(enchant, config)).map(enchant => enchant.name))]).toEqual([]);
	});
});
