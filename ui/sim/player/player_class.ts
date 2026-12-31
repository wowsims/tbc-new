import { ArmorType, Class, Race, RangedWeaponType, WeaponType } from '@generated/proto/common';

import { wowheadIconUrl } from '../proto/wowhead';
import { getClassArmorTypes, getClassRaces, getClassRangedWeaponTypes, getClassWeaponTypes } from './classes/capabilities';
import type { PlayerSpec } from './player_spec';
export type IconSize = 'small' | 'medium' | 'large';

export interface EligibleWeaponType {
	weaponType: WeaponType;
	canUseTwoHand?: boolean;
}

export interface PlayerClass<ClassType extends Class> {
	readonly classID: ClassType;
	readonly friendlyName: string;
	readonly hexColor: string;
	readonly specs: Record<string, PlayerSpec<any>>;
	readonly races: Race[];
	readonly armorTypes: ArmorType[];
	readonly weaponTypes: EligibleWeaponType[];
	readonly rangedWeaponTypes: RangedWeaponType[];

	getIcon(size: IconSize): string;
}

type PlayerClassDefinition<ClassType extends Class> = Pick<PlayerClass<ClassType>, 'classID' | 'friendlyName' | 'hexColor'> & {
	icon: string;
	specs: PlayerSpec<any>[];
};

export const definePlayerClass = <ClassType extends Class>({
	classID,
	friendlyName,
	hexColor,
	icon,
	specs,
}: PlayerClassDefinition<ClassType>): PlayerClass<ClassType> => ({
	classID,
	friendlyName,
	hexColor,
	specs: Object.fromEntries(specs.map(spec => [spec.friendlyName, spec])),
	races: getClassRaces(classID),
	armorTypes: getClassArmorTypes(classID),
	weaponTypes: getClassWeaponTypes(classID),
	rangedWeaponTypes: getClassRangedWeaponTypes(classID),
	getIcon: size => wowheadIconUrl(icon, size),
});
