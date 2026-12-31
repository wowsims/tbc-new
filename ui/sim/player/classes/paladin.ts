import { Class } from '@generated/proto/common';

import { definePlayerClass } from '../player_class';
import { HolyPaladin, ProtectionPaladin, RetributionPaladin } from '../specs/paladin';

export const Paladin = definePlayerClass<Class.ClassPaladin>({
	classID: Class.ClassPaladin,
	friendlyName: 'Paladin',
	hexColor: '#f58cba',
	icon: 'class_paladin',
	specs: [HolyPaladin, ProtectionPaladin, RetributionPaladin],
});
