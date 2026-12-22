import type { VersusCondition, VersusState } from '@features/gear/model/versus_state';
import { useSim } from '@sim/context/SimHostContext';
import { useCallback } from 'react';

import { trackEvent } from '../../../tracking/utils';
import { setCondition } from '../model/conditions';

/** Sets a condition the encounter does not fully meet, and clears one it does. */
export const useToggleCondition = () => {
	const { encounter } = useSim();
	return useCallback(
		(condition: VersusCondition, state: VersusState) => {
			const active = state !== 'on';
			trackEvent({ action: 'settings', category: 'versus', label: `${condition.kind}-${condition.value}`, value: active });
			setCondition(encounter, condition, active);
		},
		[encounter],
	);
};
