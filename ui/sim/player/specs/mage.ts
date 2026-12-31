import { Class, Spec } from '@generated/proto/common';

import { getSpecSitePath, LaunchStatus } from '../../constants/other';
import { definePlayerSpec } from '../player_spec';

export const Mage = definePlayerSpec<Spec.SpecMage>({
	specIndex: 0,
	specID: Spec.SpecMage,
	classID: Class.ClassMage,
	friendlyName: 'Mage',
	simLink: getSpecSitePath('mage', 'dps'),
	status: LaunchStatus.Alpha,
	icon: 'class_mage',
	isRangedDpsSpec: true,
});
