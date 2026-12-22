import { OnboardingOutlet, OnboardingProvider } from '@features/onboarding';
import type { Sim } from '@sim/sim';
import { createSimStore } from '@sim/state/sim_store';
import { memoryEnv } from '@testing/sim/memory_env';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SettingsDialog } from './SettingsDialog';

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

	isWasm() {
		return this.wasm;
	}
	getFixedRngSeed() {
		return this.store.getState().sim.fixedRngSeed;
	}
	setFixedRngSeed(value: number) {
		this.store.setState(state => ({ sim: { ...state.sim, fixedRngSeed: value } }));
	}
	getLastUsedRngSeed() {
		return this.store.getState().sim.lastUsedRngSeed;
	}
	recordLastUsedRngSeed(value: number) {
		this.store.setState(state => ({
			sim: { ...state.sim, lastUsedRngSeed: value, lastUsedRngSeedVersion: state.sim.lastUsedRngSeedVersion + 1 },
		}));
	}
	getLanguage() {
		return this.store.getState().ui.language;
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
	getShowExperimental() {
		return this.store.getState().ui.showExperimental;
	}
	setShowExperimental(value: boolean) {
		this.store.setState(state => ({ ui: { ...state.ui, showExperimental: value } }));
	}
	getShowPowerTools() {
		return this.store.getState().ui.showPowerTools;
	}
	setShowPowerTools(value: boolean) {
		this.store.setState(state => ({ ui: { ...state.ui, showPowerTools: value } }));
	}
	getShowQuickSwap() {
		return this.store.getState().ui.showQuickSwap;
	}
	setShowQuickSwap(value: boolean) {
		this.store.setState(state => ({ ui: { ...state.ui, showQuickSwap: value } }));
	}
	getWasmConcurrency() {
		return this.store.getState().ui.wasmConcurrency;
	}
	setWasmConcurrency(value: number) {
		this.store.setState(state => ({ ui: { ...state.ui, wasmConcurrency: value } }));
	}
}

const mount = (sim: FakeSim, applyDefaults = vi.fn()) => {
	const host = { rootElem: document.body, sim: sim as unknown as Sim, applyDefaults } as never;
	const rendered = render(<SettingsDialog open onOpenChange={() => {}} host={host} />);
	return { ...rendered, applyDefaults };
};

const container = () => document.querySelector('[data-testid="use-concurrency-container"]') as HTMLElement;

describe('SettingsDialog', () => {
	it('renders every picker under the id the vanilla menu used', () => {
		mount(new FakeSim());

		for (const id of [
			'simui-fixed-rng-seed',
			'simui-language-picker',
			'simui-show-threat-metrics',
			'simui-show-experimental',
			'simui-show-power-tools',
			'simui-show-quick-swap',
			'simui-concurrent-workers-picker',
		]) {
			expect(document.getElementById(id), id).toBeTruthy();
		}
	});

	it('keeps the concurrency row mounted and hides it with the attribute when the sim is not wasm', async () => {
		const sim = new FakeSim();
		sim.wasm = Promise.resolve(false);
		mount(sim);

		expect(container().hidden).toBe(false);
		await waitFor(() => expect(container().hidden).toBe(true));
		expect(container().isConnected).toBe(true);
	});

	it('keeps the worker note mounted and hidden off firefox', () => {
		mount(new FakeSim());

		const note = container().querySelector('.ui-help-text') as HTMLElement;
		expect(note.hidden).toBe(true);
		expect(note.textContent).toBe('');
	});

	it('writes a toggle through to the sim', () => {
		const sim = new FakeSim();
		mount(sim);

		act(() => {
			fireEvent.click(document.getElementById('simui-show-threat-metrics')!);
		});
		expect(sim.getShowThreatMetrics()).toBe(true);
	});

	it('turns power tools on from their toggle, off by default, and reports it', () => {
		trackEvent.mockClear();
		const sim = new FakeSim();
		mount(sim);
		expect(sim.getShowPowerTools()).toBe(false);

		act(() => {
			fireEvent.click(document.getElementById('simui-show-power-tools')!);
		});

		expect(sim.getShowPowerTools()).toBe(true);
		expect(trackEvent).toHaveBeenCalledWith({ action: 'settings', category: 'show-power-tools', label: 'update', value: true });
	});

	it('follows the last used rng seed', async () => {
		const sim = new FakeSim();
		mount(sim);

		expect(document.querySelector('[data-testid="last-used-rng-seed"]')!.textContent).toBe('0');
		act(() => {
			sim.recordLastUsedRngSeed(1234);
		});
		await waitFor(() => expect(document.querySelector('[data-testid="last-used-rng-seed"]')!.textContent).toBe('1234'));
	});

	it('restores defaults, reports it and toasts', () => {
		toasts.length = 0;
		trackEvent.mockClear();
		const { applyDefaults } = mount(new FakeSim());

		act(() => {
			fireEvent.click(screen.getByRole('button', { name: 'info.options.restore_defaults.button' }));
		});

		expect(applyDefaults).toHaveBeenCalledTimes(1);
		expect(trackEvent).toHaveBeenCalledWith({ action: 'settings', category: 'restore-defaults', label: 'restore' });
		expect(toasts).toEqual([{ variant: 'success', body: 'info.options.restore_defaults.success_message' }]);
	});
});

describe('SettingsDialog and the guided tour', () => {
	const host = () => ({ sim: new FakeSim() }) as never;

	it('offers no restart on a page with no tour', () => {
		render(<SettingsDialog open onOpenChange={() => {}} host={host()} />);
		expect(screen.queryByTestId('restart-tour')).toBeNull();
	});

	it('closes and opens the tour again', () => {
		const onOpenChange = vi.fn();
		render(
			<OnboardingProvider storage={memoryEnv().storage} storageKey="tour">
				<SettingsDialog open onOpenChange={onOpenChange} host={host()} />
				<OnboardingOutlet ready autoOpen={false} renderTour={({ trigger }) => <div data-testid="tour">{trigger}</div>} />
			</OnboardingProvider>,
		);
		expect(screen.queryByTestId('tour')).toBeNull();

		fireEvent.click(screen.getByTestId('restart-tour'));

		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(screen.getByTestId('tour').textContent).toBe('restart');
	});
});
