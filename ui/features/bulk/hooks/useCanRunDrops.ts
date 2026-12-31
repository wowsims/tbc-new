import { usePlayer } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';

import { useDropsSetup } from '../context/DropsSetupContext';
import { bulkRunLimits, canRunDropsBatch } from '../model/selectors';
import { useBulkMode } from './useBulkMode';
import { useBulkState } from './useBulkState';

// The Drops run gate for the selected items, off until the sim is ready.
export const useCanRunDrops = (): boolean => {
	const player = usePlayer();
	const ready = useSimReady();
	const { powerTools } = useBulkMode();
	const selected = useDropsSetup().selected.length;
	const limits = bulkRunLimits(player.sim.isNative, powerTools);
	const canRun = useBulkState(slice => canRunDropsBatch(slice, selected, limits.combinations, limits.iterations));
	return ready && canRun;
};
