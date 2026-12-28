import { Class } from '@generated/proto/common';

import { definePlayerClass } from '../player_class';
import { BalanceDruid, FeralBearDruid, FeralCatDruid, RestorationDruid } from '../specs/druid';

export const Druid = definePlayerClass<Class.ClassDruid>({
	classID: Class.ClassDruid,
	friendlyName: 'Druid',
	hexColor: '#ff7d0a',
	icon: 'class_druid',
	specs: [BalanceDruid, FeralCatDruid, FeralBearDruid, RestorationDruid],
});
