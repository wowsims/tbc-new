import { Class, Spec } from '@generated/proto/common';

import { getSpecSitePath, LaunchStatus } from '../../constants/other';
import { definePlayerSpec } from '../player_spec';

export const Hunter = definePlayerSpec<Spec.SpecHunter>({
	specIndex: 0,
	specID: Spec.SpecHunter,
	classID: Class.ClassHunter,
	friendlyName: 'Hunter',
	simLink: getSpecSitePath('hunter', 'dps'),
	status: LaunchStatus.Alpha,
	icon: 'class_hunter',
	isRangedDpsSpec: true,
});
