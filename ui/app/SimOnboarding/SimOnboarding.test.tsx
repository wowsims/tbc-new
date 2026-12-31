// What the tour hears from the results panel on its "Run the sim" step: a run that lands a result is done, and a
// stopped run that shows the earlier result again is not.
import { OnboardingProvider, useOnboardingRestart } from '@features/onboarding';
import { ResultsPanelStore } from '@features/results/components/SimResultsPanel/results_panel_store';
import { Emitter } from '@sim/state/events';
import { LinkImportPrompt } from '@sim/state/link_import_prompt';
import { memoryEnv } from '@testing/sim/memory_env';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SimOnboarding } from './SimOnboarding';

vi.mock('../../tracking/utils', () => ({ trackEvent: () => {} }));
vi.mock('@features/onboarding', async importOriginal => ({
	...(await importOriginal<typeof import('@features/onboarding')>()),
	OnboardingTour: ({ simulation }: { simulation?: string }) => <div data-testid="tour" data-simulation={simulation} />,
}));

const RestartButton = () => (
	<button type="button" data-testid="restart" onClick={useOnboardingRestart()}>
		Tour
	</button>
);

const setup = (linkImport = new LinkImportPrompt()) => {
	const panel = new ResultsPanelStore();
	const currentChangeEmitter = new Emitter();
	const host = { resultsPanel: panel, raidSimResultsManager: { currentChangeEmitter }, simDisabled: false, linkImport } as never;
	render(
		<OnboardingProvider storage={memoryEnv().storage} storageKey="tour">
			<RestartButton />
			<SimOnboarding host={host} simReady />
		</OnboardingProvider>,
	);
	fireEvent.click(screen.getByTestId('restart'));
	const simulation = () => screen.getByTestId('tour').getAttribute('data-simulation');
	return { panel, landResult: () => currentChangeEmitter.emit(), simulation };
};

describe('the tour', () => {
	it('is done when a run lands its result', () => {
		const { panel, landResult, simulation } = setup();
		act(() => panel.setPending());
		expect(simulation()).toBe('running');
		act(() => {
			landResult();
			panel.showResult();
		});
		expect(simulation()).toBe('done');
	});

	it('is not done when a stopped run shows the earlier result again', () => {
		const { panel, landResult, simulation } = setup();
		act(() => {
			landResult();
			panel.showResult();
		});
		act(() => panel.setPending());
		act(() => panel.showResult());
		expect(simulation()).toBe('idle');
	});

	it('is not done when a swap after a stopped run changes the result', () => {
		const { panel, landResult, simulation } = setup();
		act(() => {
			panel.setPending();
			landResult();
			panel.showResult();
		});
		act(() => panel.setPending());
		act(() => panel.showResult());
		act(() => {
			landResult();
			panel.addAbortButton(() => {});
		});
		expect(simulation()).toBe('idle');
	});
});

describe('the tour and a held sim link', () => {
	it('waits for the link prompt', () => {
		const prompt = new LinkImportPrompt();
		prompt.offer({ categories: [], resolve: () => prompt.clear() });
		setup(prompt);
		expect(screen.queryByTestId('tour')).toBeNull();

		act(() => prompt.getPending()!.resolve(null));
		expect(screen.getByTestId('tour')).toBeTruthy();
	});
});
