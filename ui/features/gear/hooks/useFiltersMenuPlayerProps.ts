import type { ArmorType, RangedWeaponType, WeaponType } from '@generated/proto/common';
import type { Player } from '@sim/player/player';

export interface FiltersMenuPlayerProps {
	armorTypes: ReadonlyArray<ArmorType>;
	weaponTypes: ReadonlyArray<WeaponType>;
	rangedWeaponTypes: ReadonlyArray<RangedWeaponType>;
	canDualWield: boolean;
}

/** What the Filters menu offers from the player's class and spec. */
export const useFiltersMenuPlayerProps = (player: Player<any>): FiltersMenuPlayerProps => {
	const playerClass = player.getPlayerClass();
	return {
		armorTypes: playerClass.armorTypes,
		weaponTypes: playerClass.weaponTypes.map(entry => entry.weaponType),
		rangedWeaponTypes: playerClass.rangedWeaponTypes,
		canDualWield: player.getPlayerSpec().canDualWield,
	};
};
