import { GemColor, ItemSlot, ItemType } from '@generated/proto/common';
import { UIGem, UIItem } from '@generated/proto/ui';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { describe, expect, it, vi } from 'vitest';

import { builtGearKey, bulkGearSetups, rowGearLabel } from './gear_setups';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

const HELM = UIItem.create({
	id: 100,
	name: 'Helm',
	type: ItemType.ItemTypeHead,
	gemSockets: [GemColor.GemColorRed, GemColor.GemColorRed],
	scalingOptions: { 0: { ilvl: 100 } },
});
const RUBY = UIGem.create({ id: 1, name: 'Ruby', color: GemColor.GemColorRed });
const GARNET = UIGem.create({ id: 2, name: 'Garnet', color: GemColor.GemColorRed });

const helmWith = (...gems: UIGem[]) => new Gear({ [ItemSlot.ItemSlotHead]: new EquippedItem({ item: HELM, gems }) });

describe('gear setups', () => {
	// The gear identity key keeps only the head's meta gem, so these two would read as one set.
	it('keeps two gear sets that differ only in their gems apart', () => {
		const rubies = helmWith(RUBY, RUBY);
		const mixed = helmWith(RUBY, GARNET);

		expect(builtGearKey(rubies)).not.toBe(builtGearKey(mixed));
		expect(
			bulkGearSetups([
				{ name: 'Rubies', gear: rubies, bonusStats: new Stats() },
				{ name: 'Mixed', gear: mixed, bonusStats: new Stats() },
				{ name: 'Rubies copy', gear: helmWith(RUBY, RUBY), bonusStats: new Stats() },
			]).map(setup => setup.gearSet),
		).toEqual(['Rubies', 'Mixed']);
	});
});

describe('rowGearLabel', () => {
	// The reference row and the live gear's regemmed copy both stand for no setup; only the gems tell them apart.
	it('labels the regemmed copy of the live gear apart from the live gear as worn', () => {
		const worn = helmWith(RUBY, RUBY);

		expect(rowGearLabel({ gearSetup: null, gear: helmWith(RUBY, RUBY) }, worn)).toBe('bulk_tab.results.current_gear');
		expect(rowGearLabel({ gearSetup: null, gear: helmWith(RUBY, GARNET) }, worn)).toBe('bulk_tab.results.current_gear_regemmed');
	});
});
