import { OnboardingOutlet, OnboardingProvider } from '@features/onboarding';
import { supportedLanguages } from '@i18n/locale_service';
import { createSimStore } from '@sim/state/sim_store';
import { renderWithHost } from '@testing/react';
import { memoryEnv } from '@testing/sim/memory_env';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SettingsDialog, SettingsDialogView, type SettingsDialogViewProps } from './SettingsDialog';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

const toasts = vi.hoisted(() => [] as Array<{ variant: string; body: unknown }>);
vi.mock('@ui-kit/Toast', async importOriginal => ({
	...(await importOriginal<typeof import('@ui-kit/Toast')>()),
	toastManager: {
		add: (options: { variant: string; body: unknown }) => {
			toasts.push(options);
			return '';
		},
		close: () => {},
	},
}));
const trackEvent = vi.hoisted(() => vi.fn());
vi.mock('../../tracking/utils', () => ({ trackEvent }));

class FakeSim {
	readonly store = createSimStore();
	wasm = Promise.resolve(true);
	init = Promise.resolve();

	waitForInit() {
		return this.init;
	}

	isWasm() {
		return this.wasm;
	}
	setFixedRngSeed(value: number) {
		this.store.setState(state => ({ sim: { ...state.sim, fixedRngSeed: value } }));
	}
	recordLastUsedRngSeed(value: number) {
		this.store.setState(state => ({
			sim: { ...state.sim, lastUsedRngSeed: value, lastUsedRngSeedVersion: state.sim.lastUsedRngSeedVersion + 1 },
		}));
	}
	setLanguage(value: string) {
		this.store.setState(state => ({ ui: { ...state.ui, language: value } }));
	}
	getShowThreatMetrics() {
		return this.store.getState().ui.showThreatMetrics;
	}
	setShowThreatMetrics(value: boolean) {
		this.store.setState(state => ({ ui: { ...state.ui, showThreatMetrics: value } }));
	}
	setShowExperimental(value: boolean) {
		this.store.setState(state => ({ ui: { ...state.ui, showExperimental: value } }));
	}
	setShowPowerTools(value: boolean) {
		this.store.setState(state => ({ ui: { ...state.ui, showPowerTools: value } }));
	}
	setShowQuickSwap(value: boolean) {
		this.store.setState(state => ({ ui: { ...state.ui, showQuickSwap: value } }));
	}
	setWasmConcurrency(value: number) {
		this.store.setState(state => ({ ui: { ...state.ui, wasmConcurrency: value } }));
	}
}

const fakeHost = (applyDefaults = vi.fn()) => ({ applyDefaults, player: { getPlayerSpec: () => ({ isHealingSpec: false }) } }) as never;

const mount = (sim: FakeSim, applyDefaults = vi.fn()) => {
	const rendered = renderWithHost(<SettingsDialog open onOpenChange={() => {}} host={fakeHost(applyDefaults)} />, { sim });
	return { ...rendered, applyDefaults };
};

const byId = (id: string) => document.getElementById(id) as HTMLElement;
const concurrencyRow = () => screen.getByTestId('use-concurrency-container');

describe('SettingsDialog', () => {
	it('keeps the concurrency row mounted and hides it with the attribute when the sim is not wasm', async () => {
		const sim = new FakeSim();
		sim.wasm = Promise.resolve(false);
		mount(sim);

		expect(concurrencyRow().hidden).toBe(false);
		await waitFor(() => expect(concurrencyRow().hidden).toBe(true));
		expect(concurrencyRow().isConnected).toBe(true);
	});

	it('writes a toggle through to the sim', () => {
		const sim = new FakeSim();
		mount(sim);

		act(() => {
			fireEvent.click(byId('simui-show-threat-metrics'));
		});
		expect(sim.getShowThreatMetrics()).toBe(true);
	});

	it('turns power tools on from their toggle, off by default, and reports it', () => {
		trackEvent.mockClear();
		const sim = new FakeSim();
		mount(sim);
		expect(sim.store.getState().ui.showPowerTools).toBe(false);

		act(() => {
			fireEvent.click(byId('simui-show-power-tools'));
		});

		expect(sim.store.getState().ui.showPowerTools).toBe(true);
		expect(trackEvent).toHaveBeenCalledWith({ action: 'settings', category: 'show-power-tools', label: 'update', value: true });
	});

	it('follows the last used rng seed', async () => {
		const sim = new FakeSim();
		mount(sim);

		const lastUsedRngSeedText = () => screen.getByText('info.options.fixed_rng_seed.last_used').parentElement!.textContent;
		expect(lastUsedRngSeedText()).toContain('0');
		act(() => {
			sim.recordLastUsedRngSeed(1234);
		});
		await waitFor(() => expect(lastUsedRngSeedText()).toContain('1234'));
	});

	it('restores defaults once the sim has loaded, reports it and toasts', async () => {
		toasts.length = 0;
		trackEvent.mockClear();
		const sim = new FakeSim();
		let finishLoading = () => {};
		sim.init = new Promise(resolve => (finishLoading = resolve));
		const { applyDefaults } = mount(sim);
		const restore = screen.getByRole('button', { name: 'info.options.restore_defaults.button' });

		fireEvent.click(restore);
		expect(applyDefaults).not.toHaveBeenCalled();

		await act(async () => finishLoading());
		fireEvent.click(restore);

		expect(applyDefaults).toHaveBeenCalledTimes(1);
		expect(trackEvent).toHaveBeenCalledWith({ action: 'settings', category: 'restore-defaults', label: 'restore' });
		expect(toasts).toEqual([{ variant: 'success', body: 'info.options.restore_defaults.success_message' }]);
	});
});

describe('SettingsDialog and the guided tour', () => {
	it('offers no restart on a page with no tour', () => {
		mount(new FakeSim());
		expect(screen.queryByTestId('restart-tour')).toBeNull();
	});

	it('closes and opens the tour again', () => {
		const onOpenChange = vi.fn();
		renderWithHost(
			<OnboardingProvider storage={memoryEnv().storage} storageKey="tour">
				<SettingsDialog open onOpenChange={onOpenChange} host={fakeHost()} />
				<OnboardingOutlet ready autoOpen={false} renderTour={({ trigger }) => <div data-testid="tour">{trigger}</div>} />
			</OnboardingProvider>,
			{ sim: new FakeSim() },
		);
		expect(screen.queryByTestId('tour')).toBeNull();

		fireEvent.click(screen.getByTestId('restart-tour'));

		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(screen.getByTestId('tour').textContent).toBe('restart');
	});
});

const props = (overrides: Partial<SettingsDialogViewProps> = {}): SettingsDialogViewProps => ({
	open: true,
	onOpenChange: vi.fn(),
	fixedRngSeed: 0,
	onFixedRngSeedChange: vi.fn(),
	lastUsedRngSeed: 0,
	language: 'en',
	onLanguageChange: vi.fn(),
	showThreatMetrics: false,
	onShowThreatMetricsChange: vi.fn(),
	showDamageMetrics: false,
	onShowDamageMetricsChange: vi.fn(),
	showDamageMetricsRow: false,
	showExperimental: false,
	onShowExperimentalChange: vi.fn(),
	showPowerTools: false,
	onShowPowerToolsChange: vi.fn(),
	showQuickSwap: true,
	onShowQuickSwapChange: vi.fn(),
	wasmConcurrency: 0,
	onWasmConcurrencyChange: vi.fn(),
	showConcurrency: true,
	maxWorkers: 4,
	firefox: false,
	onApplyDefaults: vi.fn(),
	...overrides,
});

describe('SettingsDialogView', () => {
	it('offers Off and two up to the maximum worker count', async () => {
		render(<SettingsDialogView {...props({ maxWorkers: 4 })} />);

		await userEvent.click(byId('simui-concurrent-workers-picker'));
		expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['info.options.use_multiple_cpu_cores.off', '2', '3', '4']);
	});

	it('shows the worker note on Firefox only', () => {
		const { rerender } = render(<SettingsDialogView {...props()} />);
		expect(screen.queryByText('info.options.use_multiple_cpu_cores.firefox_note')).toBeNull();

		rerender(<SettingsDialogView {...props({ firefox: true })} />);
		expect(screen.getByText('info.options.use_multiple_cpu_cores.firefox_note')).toBeTruthy();
	});

	it('selects English for a language it does not know', () => {
		render(<SettingsDialogView {...props({ language: '' })} />);

		expect(byId('simui-language-picker').textContent).toBe(supportedLanguages.en);
	});
});
