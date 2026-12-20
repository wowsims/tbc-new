import { UnitStats } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { BulkGearSetup, BulkRankedResult } from '@sim/bulk/types';
import type { Gear } from '@sim/proto/gear';
import { getGearKeyWithGems } from '@sim/proto/items';
import type { Stats } from '@sim/proto/stats';

import type { BulkGearSetPick } from './gear_sets';

export const bonusStatsKey = (bonusStats: Stats): string => UnitStats.toJsonString(bonusStats.toProto());

// Every gem in: two saved sets that differ only in their gems are two setups.
export const builtGearKey = (gear: Gear): string => getGearKeyWithGems(gear.asSpec());

const gearSetupKey = (setup: Pick<BulkGearSetup, 'gear' | 'bonusStats'>): string => `${builtGearKey(setup.gear)}|${bonusStatsKey(setup.bonusStats)}`;

const firstOfEachKey = (setups: readonly BulkGearSetup[]): BulkGearSetup[] => {
	const seen = new Set<string>();
	return setups.filter(setup => {
		const key = gearSetupKey(setup);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
};

// One setup per gear set, as saved. A setup equal to an earlier one is dropped.
export const bulkGearSetups = (gearSets: readonly BulkGearSetPick[]): BulkGearSetup[] =>
	firstOfEachKey(gearSets.map(gearSet => ({ gearSet: gearSet.name, gear: gearSet.gear, bonusStats: gearSet.bonusStats })));

// Without Enchanting the request drops the ring enchants, so setups that become equal run as the first of them.
export const gearSetupsSentWith = (setups: readonly BulkGearSetup[], isEnchanter: boolean): BulkGearSetup[] =>
	firstOfEachKey(isEnchanter ? setups : setups.map(setup => ({ ...setup, gear: setup.gear.withoutEnchanting(), ownGear: setup.gear })));

// Equal for two setups that `gearSetupsSentWith` runs as one.
export const sentGearSetupKey = (setup: BulkGearSetup, isEnchanter: boolean): string =>
	gearSetupKey(isEnchanter ? setup : { gear: setup.gear.withoutEnchanting(), bonusStats: setup.bonusStats });

export const gearSetupLabel = (setup: BulkGearSetup): string => setup.gearSet || i18n.t('bulk_tab.results.current_gear');

// A Builds row's gear. A row with no setup holds the live gear: as worn on the reference row, and as the gem pre-pass
// regemmed it on the copy the reference request sends for that.
export const rowGearLabel = ({ gearSetup, gear }: Pick<BulkRankedResult, 'gearSetup' | 'gear'>, currentGear: Gear): string =>
	gearSetup ? gearSetupLabel(gearSetup) : i18n.t(gear.equals(currentGear) ? 'bulk_tab.results.current_gear' : 'bulk_tab.results.current_gear_regemmed');
