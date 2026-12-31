import { Class } from '@generated/proto/common';

import { definePlayerClass } from '../player_class';
import { DpsPriest, HealerPriest } from '../specs/priest';

export const Priest = definePlayerClass<Class.ClassPriest>({
	classID: Class.ClassPriest,
	friendlyName: 'Priest',
	hexColor: '#fff',
	icon: 'spell_shadow_shadowwordpain',
	specs: [DpsPriest, HealerPriest],
});
