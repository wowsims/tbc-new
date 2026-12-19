import i18n from '@i18n/config';
import { useSim, useSimHost } from '@sim/context/SimHostContext';
import { useSimStatus } from '@sim/hooks/useSimStatus';
import type { StatSweepSettings } from '@sim/settings/stat_sweep_settings';
import { SidebarActionButton } from '@ui-kit/SidebarActionButton';
import { useState } from 'react';

import { trackPageView } from '../../../../tracking/utils';
import { StatSweepDialog } from '../StatSweepDialog';

export interface StatSweepActionProps {
	settings: StatSweepSettings;
}

// A gear planner has no sim to sweep with, so it shows no button.
export const StatSweepAction = ({ settings }: StatSweepActionProps) => {
	const host = useSimHost();
	const { status } = useSimStatus(useSim());
	const [open, setOpen] = useState(false);

	if (host.simDisabled) return null;

	return (
		<>
			<SidebarActionButton
				testId="stat-sweep-action"
				disabled={status !== 'ready'}
				loading={status === 'loading'}
				onClick={() => {
					trackPageView('Stat Sweep', '/stat-sweep');
					setOpen(true);
				}}>
				{i18n.t('sidebar.buttons.stat_sweep.title')}
			</SidebarActionButton>
			<StatSweepDialog open={open} onOpenChange={setOpen} settings={settings} />
		</>
	);
};
