import { Class, Spec } from '@generated/proto/common';

import { getSpecSitePath, LaunchStatus } from '../../constants/other';
import { definePlayerSpec } from '../player_spec';

export const DpsPriest = definePlayerSpec<Spec.SpecDpsPriest>({
	specIndex: 0,
	specID: Spec.SpecDpsPriest,
	classID: Class.ClassPriest,
	friendlyName: 'Shadow',
	simLink: getSpecSitePath('priest', 'dps'),
	status: LaunchStatus.Alpha,
	icon: 'spell_shadow_shadowwordpain',
	isRangedDpsSpec: true,
});

export const HealerPriest = definePlayerSpec<Spec.SpecHealerPriest>({
	specIndex: 1,
	specID: Spec.SpecHealerPriest,
	classID: Class.ClassPriest,
	friendlyName: 'Healer',
	simLink: getSpecSitePath('priest', 'healer'),
	status: LaunchStatus.GearPlanner,
	icon: 'spell_holy_guardianspirit',
	isHealingSpec: true,
});
