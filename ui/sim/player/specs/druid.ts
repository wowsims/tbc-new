import { Class, Spec } from '@generated/proto/common';

import { getSpecSitePath, LaunchStatus } from '../../constants/other';
import { definePlayerSpec } from '../player_spec';

export const BalanceDruid = definePlayerSpec<Spec.SpecBalanceDruid>({
	specIndex: 0,
	specID: Spec.SpecBalanceDruid,
	classID: Class.ClassDruid,
	friendlyName: 'Balance',
	simLink: getSpecSitePath('druid', 'balance'),
	status: LaunchStatus.Alpha,
	icon: 'spell_nature_starfall',
	isRangedDpsSpec: true,
});

export const FeralCatDruid = definePlayerSpec<Spec.SpecFeralCatDruid>({
	specIndex: 1,
	specID: Spec.SpecFeralCatDruid,
	classID: Class.ClassDruid,
	friendlyName: 'Feral Cat',
	simLink: getSpecSitePath('druid', 'feralcat'),
	status: LaunchStatus.Alpha,
	icon: 'ability_druid_catform',
	isMeleeDpsSpec: true,
});

export const FeralBearDruid = definePlayerSpec<Spec.SpecFeralBearDruid>({
	// Shares the Feral Combat tree with the cat spec, hence the repeated index.
	specIndex: 1,
	specID: Spec.SpecFeralBearDruid,
	classID: Class.ClassDruid,
	friendlyName: 'Feral Bear',
	simLink: getSpecSitePath('druid', 'feralbear'),
	status: LaunchStatus.Alpha,
	icon: 'ability_racial_bearform',
	isTankSpec: true,
	isMeleeDpsSpec: true,
});

export const RestorationDruid = definePlayerSpec<Spec.SpecRestorationDruid>({
	specIndex: 2,
	specID: Spec.SpecRestorationDruid,
	classID: Class.ClassDruid,
	friendlyName: 'Restoration',
	simLink: getSpecSitePath('druid', 'restoration'),
	status: LaunchStatus.GearPlanner,
	icon: 'spell_nature_healingtouch',
	isHealingSpec: true,
});
