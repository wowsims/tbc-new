import { Class, Spec } from '@generated/proto/common';

import { getSpecSitePath, LaunchStatus } from '../../constants/other';
import { definePlayerSpec } from '../player_spec';

export const Warlock = definePlayerSpec<Spec.SpecWarlock>({
	specIndex: 0,
	specID: Spec.SpecWarlock,
	classID: Class.ClassWarlock,
	friendlyName: 'Warlock',
	simLink: getSpecSitePath('warlock', 'dps'),
	status: LaunchStatus.Alpha,
	icon: 'class_warlock',
	isRangedDpsSpec: true,
});
