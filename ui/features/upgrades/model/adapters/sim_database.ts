import { EquipmentSpec } from '@generated/proto/common';
import { SimDatabase } from '@generated/proto/db';
import type { Player } from '@sim/player/player';
import { Database } from '@sim/proto/database';

import type { RaidSimRequest } from '../engine/seams/sim-runner';
import type { SimItemSpec } from '../engine/slots';

export function simDatabaseResolverFor(
	player: Player<any>,
	skeleton: RaidSimRequest,
): (equipment: readonly SimItemSpec[]) => Readonly<Record<string, unknown>> | undefined {
	const skeletonPlayer = (skeleton as { raid?: { parties?: Array<{ players?: Array<{ database?: unknown }> }> } }).raid?.parties?.[0]?.players?.[0];
	const skeletonDb = SimDatabase.fromJson((skeletonPlayer?.database ?? {}) as Record<string, never>, { ignoreUnknownFields: true });
	const pageRows = SimDatabase.create({ consumables: skeletonDb.consumables, spellEffects: skeletonDb.spellEffects });

	return equipment => {
		const db = Database.getSync();

		const spec = EquipmentSpec.fromJson({ items: equipment.map(item => ({ ...item })) }, { ignoreUnknownFields: true });
		const gear = db.lookupEquipmentSpec(spec);
		const swap = player.itemSwapSettings.getGear().toDatabase(db);
		return SimDatabase.toJson(Database.mergeSimDatabases(Database.mergeSimDatabases(gear.toDatabase(db), swap), pageRows)) as Readonly<
			Record<string, unknown>
		>;
	};
}
