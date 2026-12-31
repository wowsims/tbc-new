import { Class, Spec } from '@generated/proto/common';

import { getSpecSitePath, LaunchStatus } from '../../constants/other';
import { definePlayerSpec } from '../player_spec';

export const DpsWarrior = definePlayerSpec<Spec.SpecDpsWarrior>({
	specIndex: 0,
	specID: Spec.SpecDpsWarrior,
	classID: Class.ClassWarrior,
	friendlyName: 'DPS Warrior',
	simLink: getSpecSitePath('warrior', 'dps'),
	status: LaunchStatus.Alpha,
	icon: 'ability_warrior_innerrage',
	isMeleeDpsSpec: true,
});

export const ProtectionWarrior = definePlayerSpec<Spec.SpecProtectionWarrior>({
	specIndex: 2,
	specID: Spec.SpecProtectionWarrior,
	classID: Class.ClassWarrior,
	friendlyName: 'Protection',
	simLink: getSpecSitePath('warrior', 'protection'),
	status: LaunchStatus.Alpha,
	icon: 'ability_warrior_defensivestance',
	isTankSpec: true,
});
