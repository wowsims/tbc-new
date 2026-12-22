import { ErrorOutcomeType, type ProgressMetrics } from '@generated/proto/api';
import i18n from '@i18n/config';
import { useSimHost } from '@sim/context/SimHostContext';
import { SimRunKind } from '@sim/state/sim_store';
import { subscribeRunState } from '@sim/state/subscriptions';
import { ButtonGroup } from '@ui-kit/ButtonGroup';
import { Icon } from '@ui-kit/Icon';
import { SidebarActionButton } from '@ui-kit/SidebarActionButton';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { trackEvent, trackSimOutcome } from '../../../tracking/utils';
import { SimPrecisionCog } from './SimPrecisionCog';

export interface SimulateActionProps {
	/** Joins the precision cog to the button. The dock keeps it in its sheet. */
	precision?: boolean;
}

export const SimulateAction = ({ precision = true }: SimulateActionProps) => {
	const host = useSimHost();
	const runs = host.sim.runs;
	const [running, setRunning] = useState(() => runs.isRunning(SimRunKind.IndividualSim));
	const [stopping, setStopping] = useState(false);
	// Not `runs.isAborting`: that tracks the kind's run, which the facade clears as the run settles,
	// while this tracks whether *this click's* abort is still in flight. Substituting one for the
	// other leaves the button on Stop after the next run completes.
	const waitAbort = useRef(false);

	// Crossing `lg` mounts this anew, and the click that started a run stays with the button that is gone. So a button
	// that mounts during a run waits for its end itself.
	useEffect(() => {
		if (!runs.isRunning(SimRunKind.IndividualSim)) return;
		const stop = subscribeRunState(
			host.sim,
			SimRunKind.IndividualSim,
		)(() => {
			if (runs.isRunning(SimRunKind.IndividualSim)) return;
			stop();
			if (!waitAbort.current) setRunning(false);
		});
		return stop;
	}, [host.sim, runs]);

	const abort = async () => {
		if (waitAbort.current) return;
		try {
			waitAbort.current = true;
			await runs.abort(SimRunKind.IndividualSim);
		} catch (error) {
			console.error('Error on sim abort!');
			console.error(error);
		} finally {
			waitAbort.current = false;
			setStopping(false);
			if (!runs.isRunning(SimRunKind.IndividualSim)) setRunning(false);
		}
	};

	const simulate = async () => {
		const { precisionMode, target: targetErrorPct, iterations } = host.sim.getRunPrecision();
		const target = precisionMode === 'target';
		trackEvent({
			action: 'sim',
			category: 'simulate',
			label: target ? 'simulate_target' : 'simulate',
			value: target ? targetErrorPct : iterations,
		});
		if (runs.isRunning(SimRunKind.IndividualSim)) return;
		setRunning(true);

		host.resultsViewer.addAbortButton(() => void abort());

		const startedAt = Date.now();
		const result = await host.runIndividualSim((progress: ProgressMetrics) => {
			if (progress.finalRaidResult?.error) {
				host.resultsViewer.hideAll();
				return;
			}
			host.resultsViewer.setProgress(progress);
		});

		// A crash is caught by the host and leaves no result.
		const label = !result ? 'error' : 'type' in result ? (result.type === ErrorOutcomeType.ErrorOutcomeAborted ? 'cancel' : 'error') : 'complete';
		trackSimOutcome('simulate', label, startedAt, label === 'error' ? (result && 'message' in result ? result.message : 'crash') : undefined);

		host.resultsViewer.removeAbortButton();
		if (!waitAbort.current) setRunning(false);
	};

	return (
		<ButtonGroup joined className="flex w-full" testId="sim-simulate-group">
			{running ? (
				<SidebarActionButton
					testId="sim-stop-action"
					variant="cancel"
					disabled={stopping}
					onClick={() => {
						// Synchronous: the run action reads the button back in the click's own task.
						flushSync(() => setStopping(true));
						void abort();
					}}>
					<Icon name="xmark" style="base" className="mr-1" />
					{stopping ? i18n.t('sidebar.results.stopping') : i18n.t('sidebar.results.stop')}
				</SidebarActionButton>
			) : (
				<SidebarActionButton testId="dps-action" onClick={() => void simulate()}>
					{i18n.t('sidebar.buttons.simulate')}
				</SidebarActionButton>
			)}
			{precision && <SimPrecisionCog />}
		</ButtonGroup>
	);
};
