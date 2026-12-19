import type { VersusState } from '@features/gear/model/versus_state';
import { MobType } from '@generated/proto/common';
import { useSim } from '@sim/context/SimHostContext';
import { useCallback } from 'react';

import { trackEvent } from '../../../tracking/utils';
import { setTargetsMobType } from '../model/conditions';

/** Sets every target to a mob type not all of them have, and clears it back to Unknown when all of them have it. */
export const useToggleMobType = () => {
	const { encounter } = useSim();
	return useCallback(
		(mobType: MobType, state: VersusState) => {
			const active = state !== 'on';
			trackEvent({ action: 'settings', category: 'versus', label: `mobType-${mobType}`, value: active });
			setTargetsMobType(encounter, active ? mobType : MobType.MobTypeUnknown);
		},
		[encounter],
	);
};
