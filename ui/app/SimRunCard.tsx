import { SimEncounterPicker } from '@features/encounter/components/SimEncounterPicker';
import { RESULTS_TAB_ID, useActivateTab } from '@features/hooks/useActivateTab';
import { SimPrecisionCog } from '@features/results/components/SimPrecisionCog';
import { SimResultsPanel } from '@features/results/components/SimResultsPanel';
import { SimulateAction } from '@features/results/components/SimulateAction';
import { StatWeightsAction } from '@features/stat-weights/components/StatWeightsAction';
import { useSimStatus } from '@sim/hooks/useSimStatus';
import { useUiStore } from '@sim/hooks/useUiStore';
import type { Sim } from '@sim/sim';
import { ButtonGroup } from '@ui-kit/ButtonGroup';
import { RunCard } from '@ui-kit/RunCard';
import { SidebarDisabledContext } from '@ui-kit/SidebarActionButton';
import clsx from 'clsx';
import type { ReactNode } from 'react';

import type { SimHostObject } from './individual_sim_ui';
import { NoticeNativeSim } from './NoticeNativeSim';
import { SidebarActions } from './SidebarActions';

export interface SimRunActionsProps {
	host: SimHostObject<any>;
	sim: Sim;
	/** In the dock's bar, which leaves the power tools to its sheet (`SimPowerTools`) and does not wrap. */
	dock?: boolean;
	className?: string;
}

/**
 * Stat weights, the actions features register and Simulate, on one row: in the run card, where it wraps, or in the dock
 * below `lg`. Mounted once, because `SimulateAction` holds whether its run is going. It is off while the sim loads.
 */
export const SimRunActions = ({ host, sim, dock = false, className }: SimRunActionsProps) => {
	const { status } = useSimStatus(sim);
	return (
		<SidebarDisabledContext value={host.disabled || status === 'loading'}>
			<ButtonGroup
				gap
				className={clsx(
					'items-center justify-end',
					// Reversed so that Simulate, last in the row, stays on the top line. Without it the lines keep reading order.
					!dock && (host.simDisabled ? 'flex-wrap' : 'flex-wrap-reverse'),
					className,
				)}
				testId="sim-run-card-run-row">
				<StatWeightsAction />
				<SidebarActions registry={host.sidebar} powerTools={dock ? false : undefined} />
				{/* Last although a registered action orders itself (`order-20`), and as wide as the row leaves it; on a line of its own where the row wraps. */}
				{!host.simDisabled && (
					<div className={clsx('order-last min-w-24 flex-1', !dock && 'basis-full')}>
						<SimulateAction precision={!dock} />
					</div>
				)}
			</ButtonGroup>
		</SidebarDisabledContext>
	);
};

/** The power tools the dock's bar leaves out, on a row of their own at the top of its sheet. */
export const SimPowerTools = ({ host, sim }: Pick<SimRunActionsProps, 'host' | 'sim'>) => {
	const { status } = useSimStatus(sim);
	if (!useUiStore('showPowerTools') || host.simDisabled) return null;
	return (
		<SidebarDisabledContext value={host.disabled || status === 'loading'}>
			<ButtonGroup gap className="items-center justify-end" testId="sim-dock-power-tools">
				<SidebarActions registry={host.sidebar} powerTools />
				<SimPrecisionCog />
			</ButtonGroup>
		</SidebarDisabledContext>
	);
};

export interface SimRunCardProps {
	/** Null on the render that builds the containers it is constructed from. */
	host: SimHostObject<any> | null;
	sim: Sim;
	/** At the top of the card. The dock carries them itself below `lg`. */
	actions?: ReactNode;
}

export const SimRunCard = ({ host, sim, actions }: SimRunCardProps) => {
	const activateTab = useActivateTab();
	const runs = !host?.simDisabled;
	const { status } = useSimStatus(sim);

	return (
		<SidebarDisabledContext value={!!host?.disabled}>
			<RunCard testId="sim-run-card" loading={status === 'loading'} controls={runs && host && <SimEncounterPicker />} action={actions}>
				{host && (
					<>
						<SimResultsPanel
							panel={host.resultsPanel}
							results={host.raidSimResultsManager}
							onOpenBreakdown={runs ? () => activateTab(RESULTS_TAB_ID) : undefined}
						/>
						<NoticeNativeSim />
					</>
				)}
			</RunCard>
		</SidebarDisabledContext>
	);
};
