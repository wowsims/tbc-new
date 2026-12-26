import type { SavedEncounter } from '@generated/proto/ui';
import { useSimHost } from '@sim/context/SimHostContext';
import { useStoreField } from '@sim/hooks/useStoreField';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import { useCallback } from 'react';

import { encounterData, isActiveEncounter } from '../components/SavedEncounter/utils';

export const useCurrentEncounter = () => {
	const host = useSimHost();
	const current = useStoreSubscribe(useStoreField(['encounter:*', 'healingModel'])!, () => encounterData(host.sim.encounter, host));
	const isActive = useCallback(({ data }: { data: SavedEncounter }) => isActiveEncounter(data, current), [current]);
	return { current, isActive };
};
