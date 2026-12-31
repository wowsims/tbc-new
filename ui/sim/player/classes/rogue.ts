import { Class } from '@generated/proto/common';

import { definePlayerClass } from '../player_class';
import { Rogue as RogueSpec } from '../specs/rogue';

export const Rogue = definePlayerClass<Class.ClassRogue>({
	classID: Class.ClassRogue,
	friendlyName: 'Rogue',
	hexColor: '#fff569',
	icon: 'class_rogue',
	specs: [RogueSpec],
});
