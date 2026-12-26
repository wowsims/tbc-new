import { Player as PlayerProto } from '@generated/proto/api';
import { ConsumableType, ConsumesSpec, PotionClass } from '@generated/proto/common';
import { loadRealDatabase } from '@testing/sim/real_database';
import { describe, expect, it } from 'vitest';

import { Player } from '../player/player';
import { migrateConsumes } from './migrate_consumes';
import cases from './migrate_consumes_cases.json';

const OLD_IMBUES = [25122, 25123, 26891, 27186, 27188, 28017, 28891, 28898, 29453, 34340];
const OLD_EXPLOSIVES = [15239, 30216, 30217, 30526];

// The potions the database shipped before version 17 and still ships.
const SAVED_POTIONS = [
	13442, 18253, 22828, 22829, 22832, 22837, 22838, 22839, 22841, 22842, 22844, 22845, 22846, 22847, 22849, 22850, 28100, 28101, 31676, 31677, 32763, 32905,
	32947, 32948, 33934, 33935, 34440,
];

// sim/core/consumes_migration_test.go runs the same table.
describe('migrateConsumes', () => {
	it.each(cases)('migrates $name', ({ saved, migrated, apiVersion = 16, enableItemSwap = false }) => {
		const player = PlayerProto.create({ apiVersion, enableItemSwap, consumables: ConsumesSpec.fromJson(saved as any) });
		Player.updateProtoVersion(player);
		expect(player.consumables).toEqual(ConsumesSpec.fromJson(migrated as any));
		expect(migrateConsumes(player.consumables!)).toEqual(player.consumables);
	});

	// The migration tells an old id from one of today's by its value.
	it('takes no imbue or explosive the database ships for an old one', async () => {
		const db = await loadRealDatabase();
		for (const id of OLD_IMBUES) {
			expect(db.getConsumable(id)?.type).not.toBe(ConsumableType.ConsumableTypeImbue);
			expect(db.getConsumable(migrateConsumes(ConsumesSpec.create({ mhImbueId: id })).mhImbueId)?.type).toBe(ConsumableType.ConsumableTypeImbue);
		}
		for (const id of OLD_EXPLOSIVES) expect(db.getConsumable(id)?.type).not.toBe(ConsumableType.ConsumableTypeExplosive);
	});

	it('puts every potion a player could have saved in a pick that offers it', async () => {
		const db = await loadRealDatabase();
		for (const id of SAVED_POTIONS) {
			const { resourcePotId, defensivePotId, offensivePotId } = migrateConsumes(ConsumesSpec.create({ potId: id }));
			const filled = resourcePotId
				? PotionClass.PotionClassResource
				: defensivePotId
					? PotionClass.PotionClassDefensive
					: PotionClass.PotionClassOffensive;
			expect([resourcePotId, defensivePotId, offensivePotId].filter(Boolean)).toEqual([id]);
			expect(db.getConsumable(id)?.potionClasses, String(id)).toContain(filled);
		}
	});
});
