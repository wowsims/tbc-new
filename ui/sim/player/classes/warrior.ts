import { Class } from '@generated/proto/common';

import { definePlayerClass } from '../player_class';
import { DpsWarrior, ProtectionWarrior } from '../specs/warrior';

export const Warrior = definePlayerClass<Class.ClassWarrior>({
	classID: Class.ClassWarrior,
	friendlyName: 'Warrior',
	hexColor: '#c79c6e',
	icon: 'class_warrior',
	specs: [DpsWarrior, ProtectionWarrior],
});
