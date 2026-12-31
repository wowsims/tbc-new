import { Class, Spec } from '@generated/proto/common';

import { getSpecSitePath, LaunchStatus } from '../../constants/other';
import { definePlayerSpec } from '../player_spec';

export const HolyPaladin = definePlayerSpec<Spec.SpecHolyPaladin>({
	specIndex: 0,
	specID: Spec.SpecHolyPaladin,
	classID: Class.ClassPaladin,
	friendlyName: 'Holy',
	simLink: getSpecSitePath('paladin', 'holy'),
	status: LaunchStatus.GearPlanner,
	icon: 'spell_holy_holybolt',
	isHealingSpec: true,
});

export const ProtectionPaladin = definePlayerSpec<Spec.SpecProtectionPaladin>({
	specIndex: 1,
	specID: Spec.SpecProtectionPaladin,
	classID: Class.ClassPaladin,
	friendlyName: 'Protection',
	simLink: getSpecSitePath('paladin', 'protection'),
	status: LaunchStatus.Alpha,
	icon: 'ability_paladin_shieldofthetemplar',
	isTankSpec: true,
});

export const RetributionPaladin = definePlayerSpec<Spec.SpecRetributionPaladin>({
	specIndex: 2,
	specID: Spec.SpecRetributionPaladin,
	classID: Class.ClassPaladin,
	friendlyName: 'Retribution',
	simLink: getSpecSitePath('paladin', 'retribution'),
	status: LaunchStatus.Alpha,
	icon: 'spell_holy_auraoflight',
	isMeleeDpsSpec: true,
});
