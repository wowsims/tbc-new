import { EquipmentSpec, UnitStats } from '@generated/proto/common';
import { BulkGearSetRef, SavedGearSet } from '@generated/proto/ui';
import type { Player } from '@sim/player/player';
import type { PresetGear } from '@sim/presets/types';
import type { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import type { IndividualSimHost } from '@sim/sim_host';

import { refName, storedSavedData } from './saved_refs';

export interface BulkGearSetEntry {
	ref: BulkGearSetRef;
	name: string;
	gear: Gear;
	bonusStats: Stats;
}

export interface BulkGearSetPick {
	name: string;
	gear: Gear;
	bonusStats: Stats;
}

export interface BulkGearSets {
	gearSets: BulkGearSetEntry[];
	/** The presets whose `enableWhen` fails for the player, and the sets whose gear the database cannot dress. */
	unavailableGearSets: BulkGearSetRef[];
}

const loadable = (preset: PresetGear, player: Player<any>) => !preset.enableWhen || preset.enableWhen(player);

// Presets first, the ones the player can load, then the user's saved sets in the order the Saved Gear panel lists them.
// A preset brings no bonus stats, and its `onLoad` never runs here. Its ref carries its group and its phase, so presets
// of one name in two groups or two phases stay apart. A set whose gear the database cannot dress, such as a saved set
// holding two items for one slot, is left out and listed as unavailable, so the batch never throws on it.
export const bulkGearSets = (presets: readonly PresetGear[], saved: ReadonlyArray<{ name: string; data: SavedGearSet }>, player: Player<any>): BulkGearSets => {
	const sets: BulkGearSets = { gearSets: [], unavailableGearSets: [] };
	const add = (ref: BulkGearSetRef, gear: () => Gear, bonusStats: Stats, available = true) => {
		if (available) {
			try {
				sets.gearSets.push({ ref, name: ref.name, gear: gear(), bonusStats });
				return;
			} catch (error) {
				console.warn(`Batch: gear set "${ref.name}" cannot be dressed`, error);
			}
		}
		sets.unavailableGearSets.push(ref);
	};
	for (const preset of presets) {
		add(
			BulkGearSetRef.create({ name: preset.name, preset: true, group: preset.group, phase: preset.phase }),
			() => player.sim.db.lookupEquipmentSpec(preset.gear),
			new Stats(),
			loadable(preset, player),
		);
	}
	for (const { name, data } of saved) {
		add(
			BulkGearSetRef.create({ name, preset: false }),
			() => player.sim.db.lookupEquipmentSpec(data.gear ?? EquipmentSpec.create()),
			Stats.fromProto(data.bonusStatsStats ?? UnitStats.create()),
		);
	}
	return sets;
};

export const pickableBulkGearSets = (host: IndividualSimHost<any>): BulkGearSets =>
	bulkGearSets(host.individualConfig.presets.gear, storedSavedData(host, host.getSavedGearStorageKey(), SavedGearSet), host.player);

// A grouped preset is named "<name> (<group>)", so the results and Compare tell two presets of one name apart.
export const bulkGearSetName = ({ ref }: BulkGearSetEntry): string => refName(ref);
