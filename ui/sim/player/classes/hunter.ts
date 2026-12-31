import { Class } from '@generated/proto/common';

import { definePlayerClass } from '../player_class';
import { Hunter as HunterSpec } from '../specs/hunter';

export const Hunter = definePlayerClass<Class.ClassHunter>({
	classID: Class.ClassHunter,
	friendlyName: 'Hunter',
	hexColor: '#abd473',
	icon: 'class_hunter',
	specs: [HunterSpec],
});
