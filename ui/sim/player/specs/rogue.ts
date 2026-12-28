import { Class, Spec } from '@generated/proto/common';

import { getSpecSitePath, LaunchStatus } from '../../constants/other';
import { definePlayerSpec } from '../player_spec';

export const Rogue = definePlayerSpec<Spec.SpecRogue>({
	specIndex: 0,
	specID: Spec.SpecRogue,
	classID: Class.ClassRogue,
	friendlyName: 'Rogue',
	simLink: getSpecSitePath('rogue', 'dps'),
	status: LaunchStatus.Alpha,
	icon: 'class_rogue',
	isMeleeDpsSpec: true,
});
