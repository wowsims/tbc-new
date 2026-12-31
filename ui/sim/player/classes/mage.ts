import { Class } from '@generated/proto/common';

import { definePlayerClass } from '../player_class';
import { Mage as MageSpec } from '../specs/mage';

export const Mage = definePlayerClass<Class.ClassMage>({
	classID: Class.ClassMage,
	friendlyName: 'Mage',
	hexColor: '#69ccf0',
	icon: 'class_mage',
	specs: [MageSpec],
});
