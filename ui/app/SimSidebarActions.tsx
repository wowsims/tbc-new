import { SimulateAction } from '@features/results/components/SimulateAction';
import { StatSweepAction } from '@features/stat-sweep/components/StatSweepAction';
import { StatWeightsAction } from '@features/stat-weights/components/StatWeightsAction';
import { SidebarDisabledContext } from '@ui-kit/SidebarActionButton';

import type { SimHostObject } from './individual_sim_ui';
import { NoticeNativeSim } from './NoticeNativeSim';
import { SidebarActions } from './SidebarActions';

export interface SimSidebarActionsProps {
	host: SimHostObject<any>;
}

// This order is observable, not incidental: `SidebarRegistry` sorts stably, so the spec's entries land
// between these two actions.
export const SimSidebarActions = ({ host }: SimSidebarActionsProps) => (
	<SidebarDisabledContext value={host.disabled}>
		{!host.simDisabled && <SimulateAction />}
		<SidebarActions registry={host.sidebar} />
		<StatWeightsAction />
		<StatSweepAction settings={host.statSweepSettings} />
		<NoticeNativeSim container={host.simActionsContainer} />
	</SidebarDisabledContext>
);
