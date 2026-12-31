import { useActivateTab } from '@features/hooks/useActivateTab';
import { applicableSteps, OnboardingOutlet, OnboardingTour, type SimulationState, type TourEnd, type TourRun, type TourStep } from '@features/onboarding';
import { isRunStage, ResultsPanelStage } from '@features/results/components/SimResultsPanel/results_panel_store';
import i18n from '@i18n/config';
import { ADDON_URL, DISCORD_URL } from '@sim/constants/other';
import { isDevMode } from '@sim/utils/env';
import { Button } from '@ui-kit/Button';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Trans } from 'react-i18next';

import { trackEvent } from '../../tracking/utils';
import type { SimHostObject } from '../individual_sim_ui';
import { useReturnToSimTab } from '../SimTabs';
import { SIM_TOUR_STEPS, type SimTourContext } from './sim_tour';

export interface SimOnboardingProps {
	/** Null until the shell has built it. The tour waits for it. */
	host: SimHostObject<any> | null;
	/** The sim has loaded. The tour waits for it. */
	simReady: boolean;
}

/**
 * The spec page's guided tour, drawn inside `SimTabs`, which it opens tabs through. It opens by itself the
 * first time a player opens any spec page, once the page is ready (never on the dev server), and again from the
 * options dialog (`useOnboardingRestart`); the `OnboardingProvider` around the page keeps whether it has ended.
 */
export const SimOnboarding = ({ host, simReady }: SimOnboardingProps) => {
	const renderTour = useCallback((run: TourRun) => host && <SimTour host={host} run={run} />, [host]);
	// A held sim link asks its question first, so the tour does not open over it.
	const linkPending = useSyncExternalStore(host?.linkImport.subscribe ?? NO_SUBSCRIBE, host?.linkImport.getPending ?? NO_PENDING);
	return <OnboardingOutlet ready={simReady && !!host && linkPending == null} autoOpen={!isDevMode()} renderTour={renderTour} />;
};

const NO_SUBSCRIBE = () => () => {};
const NO_PENDING = () => null;

const LOGO = '/tbc/assets/img/WoW-Simulator-Icon.png';

// The links a card's words can carry, as `<addon>…</addon>` and `<discord>…</discord>`.
const LINKS = {
	addon: <Button href={ADDON_URL} target="_blank" variant="link" size="none" />,
	discord: <Button href={DISCORD_URL} target="_blank" variant="link" size="none" />,
};

const text = (step: TourStep<SimTourContext>) => ({
	title: i18n.t(`onboarding.steps.${step.id}.title`),
	body: <Trans i18n={i18n} i18nKey={`onboarding.steps.${step.id}.body`} components={LINKS} />,
	media: step.id === 'welcome' ? <img className="size-16 self-center" src={LOGO} alt="" data-testid="tour-logo" /> : undefined,
});

const simulationState = (stage: ResultsPanelStage, landed: boolean): SimulationState =>
	isRunStage(stage) ? 'running' : stage === ResultsPanelStage.Result && landed ? 'done' : 'idle';

// A stopped run shows the result from before it again, so only a result that lands during the run counts as done.
// The manager announces a new result before the panel shows it, and a swap announces one outside a run.
const useSimulationState = (host: SimHostObject<any>): SimulationState => {
	const panel = host.resultsPanel;
	const [state, setState] = useState(() => simulationState(panel.getStage(), false));
	useEffect(() => {
		let landed = false;
		const offResult = host.raidSimResultsManager.currentChangeEmitter.on(() => {
			if (isRunStage(panel.getStage())) landed = true;
		});
		const offStage = panel.subscribe(() => {
			const stage = panel.getStage();
			if (isRunStage(stage)) landed = false;
			setState(simulationState(stage, landed));
		});
		return () => {
			offResult();
			offStage();
		};
	}, [host, panel]);
	return state;
};

const SimTour = ({ host, run }: { host: SimHostObject<any>; run: TourRun }) => {
	const activateTab = useActivateTab();
	const stage = useSyncExternalStore(host.resultsPanel.subscribe, host.resultsPanel.getStage);
	const simulation = useSimulationState(host);
	const context = useMemo((): SimTourContext => ({ canSimulate: !host.simDisabled, hasResult: stage === ResultsPanelStage.Result }), [host, stage]);
	const steps = useMemo(() => applicableSteps(SIM_TOUR_STEPS, context), [context]);
	// The tour opens tabs as it goes. The player gets back the one they were on.
	const returnToTab = useReturnToSimTab();

	useEffect(() => {
		if (run.trigger === 'restart') trackEvent({ action: 'click', category: 'onboarding', label: 'start' });
	}, [run.trigger]);

	const prepare = useCallback(
		(step: TourStep<SimTourContext>) => {
			if (step.tab) activateTab(step.tab);
		},
		[activateTab],
	);

	const onEnd = useCallback(
		({ outcome, step, index, total }: TourEnd<TourStep<SimTourContext>>) => {
			trackEvent({
				action: 'click',
				category: 'onboarding',
				label: outcome,
				value: step.id,
				additionalData: { trigger: run.trigger, step: index + 1, steps: total },
			});
			returnToTab();
			run.end(outcome);
		},
		[returnToTab, run],
	);

	return <OnboardingTour steps={steps} text={text} prepare={prepare} simulation={simulation} onEnd={onEnd} />;
};
