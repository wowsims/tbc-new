import { Class } from '@generated/proto/common';

import { definePlayerClass } from '../player_class';
import { Warlock as WarlockSpec } from '../specs/warlock';

export const Warlock = definePlayerClass<Class.ClassWarlock>({
	classID: Class.ClassWarlock,
	friendlyName: 'Warlock',
	hexColor: '#9482c9',
	icon: 'class_warlock',
	specs: [WarlockSpec],
});
