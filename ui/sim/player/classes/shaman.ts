import { Class } from '@generated/proto/common';

import { definePlayerClass } from '../player_class';
import { ElementalShaman, EnhancementShaman, RestorationShaman } from '../specs/shaman';

export const Shaman = definePlayerClass<Class.ClassShaman>({
	classID: Class.ClassShaman,
	friendlyName: 'Shaman',
	hexColor: '#2459ff',
	icon: 'class_shaman',
	specs: [ElementalShaman, EnhancementShaman, RestorationShaman],
});
