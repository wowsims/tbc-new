import { PrecisionCog } from '@features/components/PrecisionCog';
import { useSim } from '@sim/context/SimHostContext';
import { useSimRun } from '@sim/hooks/useSimRun';
import { useUiStore } from '@sim/hooks/useUiStore';
import { SimRunKind } from '@sim/state/sim_store';
import { SidebarDisabledContext } from '@ui-kit/SidebarActionButton';
import { use } from 'react';

import { SimPrecisionPopover } from './SimPrecisionPopover';

/** The single sim's precision, off during its run. A power tool: without it a run takes the defaults (`Sim.getRunPrecision`). */
export const SimPrecisionCog = () => {
	const sim = useSim();
	const { isRunning } = useSimRun(SimRunKind.IndividualSim);
	const sidebarDisabled = use(SidebarDisabledContext);
	if (!useUiStore('showPowerTools')) return null;
	return (
		<PrecisionCog testId="sim-precision-settings" disabled={isRunning || sidebarDisabled}>
			<SimPrecisionPopover sim={sim} />
		</PrecisionCog>
	);
};
