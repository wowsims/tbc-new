import { Class, Spec } from '@generated/proto/common';

import { getSpecSitePath, LaunchStatus } from '../../constants/other';
import { definePlayerSpec } from '../player_spec';

export const ElementalShaman = definePlayerSpec<Spec.SpecElementalShaman>({
	specIndex: 0,
	specID: Spec.SpecElementalShaman,
	classID: Class.ClassShaman,
	friendlyName: 'Elemental',
	simLink: getSpecSitePath('shaman', 'elemental'),
	status: LaunchStatus.Alpha,
	icon: 'spell_nature_lightning',
	isRangedDpsSpec: true,
});

export const EnhancementShaman = definePlayerSpec<Spec.SpecEnhancementShaman>({
	specIndex: 1,
	specID: Spec.SpecEnhancementShaman,
	classID: Class.ClassShaman,
	friendlyName: 'Enhancement',
	simLink: getSpecSitePath('shaman', 'enhancement'),
	status: LaunchStatus.Alpha,
	icon: 'spell_nature_lightningshield',
	isMeleeDpsSpec: true,
});

export const RestorationShaman = definePlayerSpec<Spec.SpecRestorationShaman>({
	specIndex: 2,
	specID: Spec.SpecRestorationShaman,
	classID: Class.ClassShaman,
	friendlyName: 'Restoration',
	simLink: getSpecSitePath('shaman', 'restoration'),
	status: LaunchStatus.GearPlanner,
	icon: 'spell_nature_magicimmunity',
	isHealingSpec: true,
});
