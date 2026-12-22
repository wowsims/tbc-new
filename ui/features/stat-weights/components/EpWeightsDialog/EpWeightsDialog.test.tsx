// The store, the worker and the saved-data manager are stubbed — what is under test is the view,
// and every source it reads is driven directly.
import { ErrorOutcomeType, ProgressMetrics, type StatWeightsResult, StatWeightsTargetMetric } from '@generated/proto/api';
import { Class, PseudoStat, Spec, Stat } from '@generated/proto/common';
import { DatabaseFilters } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Stats, UnitStat } from '@sim/proto/stats';
import type { PrecisionSettings } from '@sim/settings/precision';
import { STAT_WEIGHTS_PRECISION_DEFAULTS } from '@sim/settings/stat_weight_settings';
import { SimRuns } from '@sim/sim_runs';
import { createSimStore, patchKeyed, patchSlice, PLAYER_FIELDS, seedKeyed, type SimStore, zeroVersions } from '@sim/state/sim_store';
import { formatDurationSeconds } from '@sim/utils/format';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PortalContainerContext } from '@ui-kit/hooks/usePortalContainer';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { emptyStatWeightsResult } from '../../model/ep_math';
import { EpWeightsDialog } from './EpWeightsDialog';

const source = vi.hoisted(() => {
	const listeners = new Map<string, Set<() => void>>();
	// One identity per key, like the real module: `useStoreSubscribe` resubscribes on every
	// source identity change, so a fake handing out a fresh function per call renders forever.
	const sources = new Map<string, ((onChange: () => void) => () => void) & { key: string }>();
	return {
		listeners,
		subscribe: (key: string) => {
			let existing = sources.get(key);
			if (!existing) {
				existing = Object.assign(
					(onChange: () => void) => {
						const set = listeners.get(key) ?? new Set<() => void>();
						listeners.set(key, set);
						set.add(onChange);
						return () => set.delete(onChange);
					},
					{ key },
				);
				sources.set(key, existing);
			}
			return existing;
		},
		notify: (key: string) => listeners.get(key)?.forEach(listener => listener()),
		count: () => [...listeners.values()].reduce((total, set) => total + set.size, 0),
	};
});

// The run flags live in the real store, so this one delegates instead of using the fake source:
// `useSimRun` reads them back through `useSyncExternalStore` and needs a notification that fires.
const runsStore = vi.hoisted(() => ({ store: null as { subscribe: (onChange: () => void) => () => void } | null }));

vi.mock('@sim/state/subscriptions', () => {
	const combined = new Map<string, (onChange: () => void) => () => void>();
	const runs = (onChange: () => void) => runsStore.store!.subscribe(onChange);
	return {
		// `useDisplayMetrics` folds its three ui fields into one source; the real `subscribeAll` collapses
		// same-store selectors into one, which a mock cannot, so it fans out and unsubscribes each.
		subscribeAll: (subs: Array<((onChange: () => void) => () => void) & { key?: string }>) => {
			const key = subs.map(sub => sub.key ?? '?').join('|');
			let existing = combined.get(key);
			if (!existing) {
				existing = (onChange: () => void) => {
					const unsubs = subs.map(sub => sub(onChange));
					return () => unsubs.forEach(unsub => unsub());
				};
				combined.set(key, existing);
			}
			return existing;
		},
		subscribePlayerField: (_player: unknown, field: string) => source.subscribe(`player:${field}`),
		subscribeUiField: (_sim: unknown, field: string) => source.subscribe(`ui:${field}`),
		subscribeSimField: (_sim: unknown, field: string) => source.subscribe(`sim:${field}`),
		subscribeStatWeightsChange: () => source.subscribe('statWeights'),
		subscribePlayerStatWeightsField: () => source.subscribe('statWeights'),
		subscribeRunState: () => runs,
	};
});

// Real stat names, because the vitest i18n stub answers with the enum key and the id-sanitising
// defect is about the spaces a real name has.
const STAT_NAMES: Partial<Record<Stat, string>> = {
	[Stat.StatStrength]: 'Strength',
	[Stat.StatAgility]: 'Agility',
	[Stat.StatMeleeCritRating]: 'Crit Rating',
};
vi.mock('@i18n/localization', () => ({
	translateStat: (stat: Stat) => STAT_NAMES[stat] ?? `Stat ${stat}`,
	translatePseudoStat: (pseudoStat: PseudoStat) => (pseudoStat === PseudoStat.PseudoStatSpellHitPercent ? 'Spell Hit Percent' : `Pseudo ${pseudoStat}`),
}));

vi.mock('../SavedEpWeights', () => ({ SavedEpWeights: () => null }));

// The vitest i18n stub has no resources, so `t` answers with the key and never interpolates. This keeps the
// key and shows the interpolation beside it.
vi.mock('@i18n/config', () => ({
	default: {
		t: (key: string, options?: Record<string, unknown>) => {
			const precision = options?.target === undefined ? undefined : [options.error, options.target, options.unit].filter(Boolean).join(' ');
			const shown = options?.refStatName ?? options?.step ?? options?.time ?? precision;
			return shown ? `${key}[${shown}]` : key;
		},
	},
}));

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
vi.mock('../../../../tracking/utils', () => ({ trackEvent, trackSimOutcome: vi.fn() }));

const STRENGTH = UnitStat.fromStat(Stat.StatStrength);
const AGILITY = UnitStat.fromStat(Stat.StatAgility);
const STAMINA = UnitStat.fromStat(Stat.StatStamina);

class FakePlayer {
	storeKey = 0;
	readonly sim: { store: SimStore };
	epRatios = [1, 0, 0, 0, 0, 0];
	readonly refStats: { dpsRefStat?: Stat; healRefStat?: Stat; tankRefStat?: Stat } = {};
	readonly playerClass = { classID: Class.ClassWarrior };
	playerSpec: { isTankSpec: boolean; isHealingSpec: boolean } = { isTankSpec: false, isHealingSpec: false };
	computeStatWeights = vi.fn<(...args: any[]) => Promise<StatWeightsResult>>();

	constructor(store: SimStore) {
		this.sim = { store };
		seedKeyed(store, 'players', this.storeKey, { epWeights: new Stats(), v: zeroVersions(PLAYER_FIELDS) } as never);
	}

	get epWeights(): Stats {
		return this.sim.store.getState().players[this.storeKey].epWeights;
	}
	set epWeights(next: Stats) {
		patchKeyed(this.sim.store, 'players', this.storeKey, { epWeights: next }, ['epWeights']);
	}

	getClass() {
		return Class.ClassWarrior;
	}
	getSpec() {
		return Spec.SpecUnknown;
	}
	getEpWeights() {
		return this.epWeights;
	}
	setEpWeights(weights: Stats) {
		this.epWeights = weights;
	}
	getEpRatios() {
		return this.epRatios.slice();
	}
	setEpRatios(ratios: number[]) {
		this.epRatios = ratios;
		source.notify('player:epRatios');
	}
	getRefStat(kind: 'dpsRefStat' | 'healRefStat' | 'tankRefStat') {
		return this.refStats[kind];
	}
	setRefStat(kind: 'dpsRefStat' | 'healRefStat' | 'tankRefStat', stat: Stat | undefined) {
		this.refStats[kind] = stat;
		source.notify('player:epRefStat');
	}
}

class FakeSettings {
	excludedStats: Stat[] = [];
	excludedPseudoStats: PseudoStat[] = [];
	precision: PrecisionSettings = { ...STAT_WEIGHTS_PRECISION_DEFAULTS };

	setPrecision(patch: Partial<PrecisionSettings>) {
		this.precision = { ...this.precision, ...patch };
		source.notify('statWeights');
	}

	isStatExcludedFromCalc(stat: Stat) {
		return this.excludedStats.includes(stat);
	}
	isPseudoStatExcludedFromCalc(pseudoStat: PseudoStat) {
		return this.excludedPseudoStats.includes(pseudoStat);
	}
	isUnitStatExcludedFromCalc(stat: UnitStat) {
		return stat.isStat() ? this.isStatExcludedFromCalc(stat.getStat()) : this.isPseudoStatExcludedFromCalc(stat.getPseudoStat());
	}
	setStatExcluded(stat: UnitStat, exclude: boolean) {
		const list = stat.isStat() ? this.excludedStats : this.excludedPseudoStats;
		const value = stat.isStat() ? stat.getStat() : stat.getPseudoStat();
		const at = list.indexOf(value as never);
		if (exclude && at === -1) list.push(value as never);
		if (!exclude && at !== -1) list.splice(at, 1);
		source.notify('statWeights');
	}
}

const rootElem = document.createElement('div');
rootElem.className = 'sim-ui';

let player: FakePlayer;
let settings: FakeSettings;
let host: any;
let abortType: ReturnType<typeof vi.fn>;

// The server returns `epValues` already normalised by `epReferenceStat`; `calculateEp` divides them again by the
// references the dialog shows.
const weightsResult = (values: Array<[UnitStat, number]>): StatWeightsResult => {
	const result = emptyStatWeightsResult();
	const reference = values.find(([stat]) => stat.equalsStat(Stat.StatStrength))?.[1] ?? 1;
	for (const [stat, value] of values) {
		stat.setProtoValue(result.dps!.weights!, value);
		stat.setProtoValue(result.dps!.epValues!, value / reference);
	}
	return result;
};

const setup = () => {
	source.listeners.clear();
	toasts.length = 0;
	const store = createSimStore();
	patchSlice(store, 'ui', { showPowerTools: true });
	player = new FakePlayer(store);
	settings = new FakeSettings();
	abortType = vi.fn().mockResolvedValue(undefined);
	runsStore.store = store;
	const runs = new SimRuns(store, { abortType: abortType as unknown as (mask: number) => Promise<void> });
	host = {
		rootElem,
		player,
		getStorageKey: (keyPart: string) => `test${keyPart}`,
		sim: {
			showThreatMetrics: false,
			getShowThreatMetrics() {
				return this.showThreatMetrics;
			},
			// `useDisplayMetrics` reads all three through one subscription; only threat varies here.
			getShowDamageMetrics: () => true,
			showHealingMetrics: true,
			getShowHealingMetrics() {
				return this.showHealingMetrics;
			},
			getFilters: () => DatabaseFilters.clone(store.getState().sim.filters),
			setFilters: (filters: DatabaseFilters) => patchSlice(store, 'sim', { filters: DatabaseFilters.clone(filters) }),
			store,
			runs,
			signalManager: { abortType },
		},
		individualConfig: {
			epStats: [Stat.StatStrength, Stat.StatAgility, Stat.StatMeleeCritRating],
			epPseudoStats: [PseudoStat.PseudoStatSpellHitPercent],
			epReferenceStat: Stat.StatStrength,
			defaults: { epWeights: new Stats().withStat(Stat.StatAgility, 7) },
		},
	};
};

// `SimApp` owns the open state; the harness stands in for it, and records what the dialog asks for.
const openChanges: boolean[] = [];
const DialogHarness = () => {
	const [open, setOpen] = useState(true);
	return (
		<>
			<button type="button" data-testid="toggle-open" onClick={() => setOpen(!open)} />
			<EpWeightsDialog
				open={open}
				onOpenChange={next => {
					openChanges.push(next);
					setOpen(next);
				}}
				settings={settings as never}
			/>
		</>
	);
};

const renderDialog = () => {
	document.body.appendChild(rootElem);
	openChanges.length = 0;
	return render(
		<PortalContainerContext value={rootElem}>
			<SimHostProvider host={host}>
				<DialogHarness />
			</SimHostProvider>
		</PortalContainerContext>,
	);
};

const popup = () => rootElem.querySelector('[data-testid="ep-weights-menu"]')!;
const table = () => popup().querySelector('[data-testid="results-ep-table"]')!;
const pickOption = async (id: string, index: number) => {
	await userEvent.click(popup().querySelector<HTMLElement>(`#${id}`)!);
	await userEvent.click(screen.getAllByRole('option')[index]);
};
const rowFor = (name: string) => [...table().querySelectorAll('tbody tr')].find(row => row.firstElementChild?.textContent === name)!;
const calculate = () => popup().querySelector<HTMLButtonElement>('[data-testid="calc-weights"]')!;
const statFilterTrigger = () => popup().querySelector<HTMLElement>('[data-testid="ep-stat-filter-button"]')!;
const openStatFilter = () =>
	act(async () => {
		fireEvent.click(statFilterTrigger());
	});
const statFilterBox = (stat: UnitStat) => rootElem.querySelector<HTMLElement>(`#ep-stat-filter-${stat.getKey()}`)!;

describe('EpWeightsDialog', () => {
	beforeEach(setup);

	it('builds the column set in order, each metric column tagged with the type its hide rule selects on', () => {
		host.sim.showThreatMetrics = true;
		renderDialog();
		const headers = [...table().querySelectorAll('thead tr:first-child th')];
		expect(headers.map(th => th.getAttribute('data-column-type'))).toEqual([
			null,
			null,
			'weight',
			'ep',
			'weight',
			'ep',
			'weight',
			'ep',
			'weight',
			'ep',
			'weight',
			'ep',
			'weight',
			'ep',
			null,
		]);
		expect(headers.map(th => th.textContent)).toEqual([
			'sidebar.buttons.stat_weights.modal.column_headers.stat',
			'sidebar.buttons.stat_weights.modal.column_headers.update',
			'sidebar.buttons.stat_weights.modal.dps_weight.label',
			'sidebar.buttons.stat_weights.modal.dps_ep.label',
			'sidebar.buttons.stat_weights.modal.hps_weight.label',
			'sidebar.buttons.stat_weights.modal.hps_ep.label',
			'sidebar.buttons.stat_weights.modal.tps_weight.label',
			'sidebar.buttons.stat_weights.modal.tps_ep.label',
			'sidebar.buttons.stat_weights.modal.dtps_weight.label',
			'sidebar.buttons.stat_weights.modal.dtps_ep.label',
			'sidebar.buttons.stat_weights.modal.tmi_weight.label',
			'sidebar.buttons.stat_weights.modal.tmi_ep.label',
			'sidebar.buttons.stat_weights.modal.death_weight.label',
			'sidebar.buttons.stat_weights.modal.death_ep.label',
			'sidebar.buttons.stat_weights.modal.current_ep.label',
		]);
	});

	// A gear planner never computes weights: no Calculate button, no computed columns, no Update
	// column, no reference picker. What is left is the editable Current EP column the item pickers sort by.
	it('gives a gear planner only the editable Current EP column', () => {
		host.simDisabled = true;
		host.sim.showThreatMetrics = true;
		renderDialog();

		expect(popup().querySelector('[data-testid="calc-weights"]')).toBeNull();
		expect(popup().querySelector('[data-testid="ep-reference-options"]')).toBeNull();
		const headers = [...table().querySelectorAll('thead tr:first-child th')];
		expect(headers.map(th => th.textContent)).toEqual([
			'sidebar.buttons.stat_weights.modal.column_headers.stat',
			'sidebar.buttons.stat_weights.modal.current_ep.label',
		]);
		expect(table().querySelectorAll('thead tr').length).toBe(1);
		expect(rowFor('Agility').querySelector('[data-testid="swcalc-include-toggle"]')).toBeNull();
		expect(rowFor('Agility').querySelector('[data-testid="current-ep"] input')).not.toBeNull();
	});

	// Vanilla's `.sim-type--tank .ep-weights-menu { display: none }` block is commented out, so a tank
	// gets the whole dialog there. Re-implementing that dead rule in TSX left the three tank specs
	// with no Calculate button at all and no way to compute weights.
	it('gives a tank the same dialog as everyone else', () => {
		player.playerSpec = { isTankSpec: true, isHealingSpec: false };
		host.sim.showThreatMetrics = true;
		renderDialog();

		expect(popup().querySelector('[data-testid="calc-weights"]')).not.toBeNull();
		expect(popup().querySelector('[data-testid="ep-reference-options"]')).not.toBeNull();
		expect(table().querySelectorAll('thead tr')[0].querySelectorAll('th').length).toBeGreaterThan(2);
	});

	it('shows the spec stats, and a stat ticked in the stat filter without an include toggle', async () => {
		renderDialog();
		const names = () => [...table().querySelectorAll('tbody tr')].map(row => row.firstElementChild!.textContent);
		expect(names()).toEqual(['Strength', 'Agility', 'Crit Rating', 'Spell Hit Percent']);

		await openStatFilter();
		act(() => {
			fireEvent.click(statFilterBox(STAMINA));
		});

		const unweighted = STAMINA.getFullName(Class.ClassWarrior);
		expect(names()).toEqual(['Strength', 'Agility', unweighted, 'Crit Rating', 'Spell Hit Percent']);
		expect(rowFor(unweighted).querySelector('[data-testid="swcalc-include-toggle"] input')).toBeNull();
		expect(rowFor('Strength').querySelector('[data-testid="swcalc-include-toggle"] input')).not.toBeNull();
	});

	it('drops the row of a spec stat hidden in the stat filter, and still weights that stat', async () => {
		player.computeStatWeights.mockResolvedValue(weightsResult([[STRENGTH, 2]]));
		renderDialog();

		await openStatFilter();
		act(() => {
			fireEvent.click(statFilterBox(AGILITY));
		});
		expect(rowFor('Agility')).toBeUndefined();

		await act(async () => {
			fireEvent.click(calculate());
		});
		expect(player.computeStatWeights.mock.calls[0][0]).toEqual([Stat.StatStrength, Stat.StatAgility, Stat.StatMeleeCritRating]);
	});

	it('switches the table between EP and weight columns, and keeps that and the stat filter in step across a close and reopen', async () => {
		const { getByTestId } = renderDialog();
		const select = () => popup().querySelector<HTMLElement>('#ep-type-select')!;
		expect(table().getAttribute('data-stats-type')).toBe('ep');
		await pickOption('ep-type-select', 1);
		expect(table().getAttribute('data-stats-type')).toBe('weight');
		await openStatFilter();
		act(() => {
			fireEvent.click(statFilterBox(STAMINA));
		});

		await act(async () => {
			fireEvent.click(getByTestId('toggle-open'));
		});
		expect(rootElem.querySelector('[data-testid="ep-weights-menu"]')).toBeNull();
		await act(async () => {
			fireEvent.click(getByTestId('toggle-open'));
		});

		expect(table().getAttribute('data-stats-type')).toBe('weight');
		expect(select().textContent).toBe('sidebar.buttons.stat_weights.modal.weights');
		expect(rowFor(STAMINA.getFullName(Class.ClassWarrior))).toBeTruthy();
	});

	// DEFECT FIXED. `makeEpRatioCell` was applied to the six EP cells and the six weight cells, both
	// indexed 0-5, so `ep-ratio-0`…`ep-ratio-5` each existed twice.
	it('gives every EP-ratio picker a unique id, and writes each ratio at its own index', () => {
		host.sim.showThreatMetrics = true;
		renderDialog();
		const ids = [...table().querySelectorAll('[data-testid="ep-ratios"] input')].map(input => input.id);
		expect(ids).toHaveLength(12);
		expect(new Set(ids).size).toBe(12);
		expect(ids.slice(0, 2)).toEqual(['ep-ratio-weight-0', 'ep-ratio-ep-0']);

		const input = table().querySelector<HTMLInputElement>('#ep-ratio-ep-2')!;
		act(() => {
			input.value = '0.5';
			fireEvent.change(input);
		});
		expect(player.epRatios).toEqual([1, 0, 0.5, 0, 0, 0]);
	});

	// DEFECT FIXED. The id was the untranslated full name, so it carried ASCII spaces — the line
	// below it in the same function already called `sanitizeId`.
	it('sanitises the include-toggle id, and disables the toggle on the reference stat', () => {
		renderDialog();
		expect(rowFor('Spell Hit Percent').querySelector('[data-testid="swcalc-include-toggle"] input')!.id).toBe('sw-stat-toggle-spellhitpercent');
		expect(rowFor('Crit Rating').querySelector('[data-testid="current-ep"] input')!.id).toBe('ep-weight-stat-crit');

		expect(rowFor('Strength').querySelector<HTMLInputElement>('[data-testid="swcalc-include-toggle"] input')!.disabled).toBe(true);
		expect(rowFor('Agility').querySelector<HTMLInputElement>('[data-testid="swcalc-include-toggle"] input')!.disabled).toBe(false);
	});

	// DEFECT FIXED. Every `<button>` in the panel was written without one, so any inside a form would
	// submit it.
	it('types every button it renders', () => {
		host.sim.showThreatMetrics = true;
		renderDialog();
		const buttons = [...rootElem.querySelectorAll('button')];
		expect(buttons.length).toBeGreaterThan(14);
		expect(buttons.filter(button => !button.getAttribute('type'))).toEqual([]);
	});

	// DEFECT FIXED. The three reference selects were named by an adjacent `<span>`, which is not an
	// accessible name at all.
	it('labels each reference select', () => {
		host.sim.showThreatMetrics = true;
		renderDialog();
		for (const name of ['dps_tps_reference', 'healing_reference', 'mitigation_reference']) {
			expect(screen.getByRole('combobox', { name: `sidebar.buttons.stat_weights.modal.${name}` })).toBeTruthy();
		}
	});

	// DEFECT FIXED. The `<option>`s carried no `value`, so the selection round-tripped through the
	// translated display string.
	it('carries the stat enum on each reference option, writes it, and follows it in the column tooltip', async () => {
		renderDialog();
		// The options run Strength, Agility, Crit Rating.
		await userEvent.click(popup().querySelector<HTMLElement>('#ep-ref-stat-damage')!);
		expect(screen.getAllByRole('option').map(option => option.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
		await userEvent.keyboard('{Escape}');

		const dpsEpLabel = () => table().querySelectorAll('thead tr:first-child th')[3].querySelector('span')!;
		expect(dpsEpLabel().getAttribute('data-tooltip-content')).toContain('Strength');

		await pickOption('ep-ref-stat-damage', 1);
		expect(player.getRefStat('dpsRefStat')).toBe(Stat.StatAgility);
		expect(dpsEpLabel().getAttribute('data-tooltip-content')).toContain('Agility');
		expect(dpsEpLabel().getAttribute('data-tooltip-content')).not.toContain('Strength');
	});

	it('copies a column into the current EP weights, leaving excluded stats alone', () => {
		host.sim.showThreatMetrics = true;
		host.individualConfig.defaults.epWeights = new Stats().withStat(Stat.StatAgility, 7).withStat(Stat.StatStrength, 11);
		renderDialog();
		act(() => {
			player.setEpWeights(new Stats().withStat(Stat.StatAgility, 3));
			settings.setStatExcluded(AGILITY, true);
		});

		act(() => {
			fireEvent.click(table().querySelectorAll('thead tr:first-child th')[14].querySelector('[data-testid="col-action"]')!);
		});

		expect(player.epWeights.getStat(Stat.StatStrength)).toBe(11);
		expect(player.epWeights.getStat(Stat.StatAgility)).toBe(3);
	});

	it('folds the ratios into the current EP weights on Update EP, per stats type', async () => {
		player.computeStatWeights.mockResolvedValue(
			weightsResult([
				[STRENGTH, 2],
				[AGILITY, 1],
			]),
		);
		renderDialog();
		await act(async () => {
			fireEvent.click(calculate());
		});
		act(() => player.setEpWeights(new Stats().withStat(Stat.StatStrength, 5)));

		act(() => {
			fireEvent.click(table().querySelector('[data-testid="ep-ratios"] [data-testid="compute-ep"]')!);
		});
		expect(player.epWeights.getStat(Stat.StatStrength)).toBe(1);
		expect(player.epWeights.getStat(Stat.StatAgility)).toBe(0.5);

		await pickOption('ep-type-select', 1);
		act(() => {
			fireEvent.click(table().querySelector('[data-testid="ep-ratios"] [data-testid="compute-ep"]')!);
		});
		expect(player.epWeights.getStat(Stat.StatStrength)).toBe(2);
		expect(player.epWeights.getStat(Stat.StatAgility)).toBe(1);
	});

	describe('calculating', () => {
		it('runs, shows progress, and fills the table, greying the columns whose EP ratio is zero', async () => {
			let report: ((metrics: any) => void) | null = null;
			let finish: ((result: StatWeightsResult) => void) | null = null;
			player.computeStatWeights.mockImplementation(
				(_stats, _pseudo, _ref, onProgress) =>
					new Promise(resolve => {
						report = onProgress;
						finish = resolve;
					}),
			);
			renderDialog();

			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(trackEvent).toHaveBeenCalledWith({ action: 'sim', category: 'stat_weights', label: 'calculate' });
			expect(player.computeStatWeights).toHaveBeenCalledWith(
				[Stat.StatStrength, Stat.StatAgility, Stat.StatMeleeCritRating],
				[PseudoStat.PseudoStatSpellHitPercent],
				Stat.StatStrength,
				expect.any(Function),
				// The default Target ±, on the shown DPS: healing shows, but only a healer's run targets it.
				{
					targetEpCi: STAT_WEIGHTS_PRECISION_DEFAULTS.target,
					maxIterationMultiplier: 0,
					targetMetrics: [StatWeightsTargetMetric.StatWeightsTargetMetricDps],
					hpsReferenceStat: Stat.StatStrength,
				},
			);

			const progress = rootElem.querySelector('[data-testid="progress-tracker-dialog"]')!;
			expect(progress.hasAttribute('hidden')).toBe(false);
			expect(popup().hasAttribute('hidden')).toBe(false);
			// Read off the *outer* popup: Base UI counts the dialogs nested inside it, and it only counts
			// this one because the progress dialog is rendered among the EP dialog's own children. A
			// sibling would leave it at 0 and make the inner backdrop an outside press on the outer.
			expect((popup() as HTMLElement).style.getPropertyValue('--nested-dialogs')).toBe('1');

			act(() =>
				report!({
					completedSims: 0,
					totalSims: 8,
					completedIterations: 250,
					totalIterations: 1000,
					weightStats: [{ unitStat: Stat.StatStrength, progress: 0.25, done: false }],
				}),
			);
			expect(progress.querySelector('[data-testid="progress-tracker-modal-progress-text"]')!.textContent).toBe('250/1000');
			// Every lane leaves at the count, so the lanes done are not shown; each stat shows its own progress.
			expect(progress.querySelector('[data-testid="progress-tracker-modal-progress-title"]')).toBeNull();
			const statRow = progress.querySelector('[data-testid="ep-stat-progress-row"]')!;
			expect(statRow.textContent).toContain('Strength');
			expect(statRow.querySelector('[data-testid="ep-stat-progress-line"] [role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('0.25');

			await act(async () =>
				finish!(
					weightsResult([
						[STRENGTH, 2],
						[AGILITY, 1],
					]),
				),
			);

			expect(rootElem.querySelector('[data-testid="progress-tracker-dialog"]')).toBeNull();
			const strength = rowFor('Strength');
			expect(strength.querySelector('[data-column-type="weight"] [data-testid="results-avg"]')!.textContent).toBe('2.00');
			expect(strength.querySelector('[data-column-type="ep"] [data-testid="results-avg"]')!.textContent).toBe('1.00');
			expect(rowFor('Agility').querySelector('[data-column-type="ep"] [data-testid="results-avg"]')!.textContent).toBe('0.50');

			const stdevCells = [...strength.querySelectorAll('[data-testid="stdev-cell"]')];
			expect(stdevCells[0].hasAttribute('data-unused')).toBe(false);
			expect(stdevCells[2].hasAttribute('data-unused')).toBe(true);
		});

		// DEFECT FIXED. The delta test was `if (…) epAvgElem;` — an expression statement that does
		// nothing, so a column at its current EP was styled as a change.
		it('marks the EP cell against the current weight with a live colour utility, and not at all when they match', async () => {
			player.computeStatWeights.mockResolvedValue(
				weightsResult([
					[STRENGTH, 2],
					[AGILITY, 1],
				]),
			);
			renderDialog();
			act(() => player.setEpWeights(new Stats().withStat(Stat.StatAgility, 0.5)));

			await act(async () => {
				fireEvent.click(calculate());
			});

			const epValue = (stat: string) => rowFor(stat).querySelector('[data-column-type="ep"] [data-testid="results-avg"]')!;
			expect(epValue('Strength').getAttribute('data-sign')).toBe('positive');
			expect([...epValue('Strength').classList]).toEqual(['text-success']);
			expect(epValue('Agility').getAttribute('data-sign')).toBeNull();
			expect([...epValue('Agility').classList]).toEqual([]);

			act(() => player.setEpWeights(new Stats().withStat(Stat.StatAgility, 9)));
			expect(epValue('Agility').getAttribute('data-sign')).toBe('negative');
			expect([...epValue('Agility').classList]).toEqual(['text-danger']);
		});

		it('shows N/A for a stat excluded from the calculation', async () => {
			player.computeStatWeights.mockResolvedValue(
				weightsResult([
					[STRENGTH, 2],
					[AGILITY, 1],
				]),
			);
			renderDialog();
			act(() => settings.setStatExcluded(AGILITY, true));

			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(player.computeStatWeights.mock.calls[0][0]).toEqual([Stat.StatStrength, Stat.StatMeleeCritRating]);
			expect(rowFor('Agility').querySelector('[data-column-type="ep"] [data-notapplicable]')).not.toBeNull();
		});

		it('aborts through the progress dialog and leaves the EP dialog open', async () => {
			player.computeStatWeights.mockImplementation(() => new Promise(() => {}));
			renderDialog();
			await act(async () => {
				fireEvent.click(calculate());
			});
			abortType.mockClear();

			await act(async () => {
				fireEvent.click(rootElem.querySelector('button[data-testid="progress-tracker-modal-cancel-btn"]')!);
			});

			expect(abortType).toHaveBeenCalledTimes(1);
			expect(openChanges).toEqual([]);
			expect(popup().hasAttribute('hidden')).toBe(false);
		});

		// DEFECT FIXED. `isRunning` was set before the pre-run abort and the catch returned without
		// clearing it, so one rejection left the Calculate button inert for the life of the page —
		// and it was never disabled, so it still looked live.
		it('stays usable after the pre-run abort rejects', async () => {
			abortType.mockRejectedValueOnce(new Error('worker gone'));
			player.computeStatWeights.mockResolvedValue(weightsResult([[STRENGTH, 2]]));
			renderDialog();

			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(player.computeStatWeights).not.toHaveBeenCalled();
			expect(calculate().disabled).toBe(false);

			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(player.computeStatWeights).toHaveBeenCalledTimes(1);
		});

		it('aborts the run in flight when the dialog is closed', async () => {
			let settle!: (result: StatWeightsResult) => void;
			player.computeStatWeights.mockReturnValueOnce(new Promise<StatWeightsResult>(resolve => (settle = resolve)));
			renderDialog();

			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(calculate().disabled).toBe(true);
			// The pre-run abort has already fired; this counts only the one the close triggers.
			abortType.mockClear();
			const closeButton = popup().querySelector<HTMLButtonElement>('button[data-testid="sim-dialog-close"]')!;

			await act(async () => {
				fireEvent.click(closeButton);
			});
			expect(abortType).toHaveBeenCalledTimes(1);

			await act(async () => {
				settle(weightsResult([[STRENGTH, 2]]));
			});
		});

		it('reports a thrown run, then an aborted one, and closes afterwards without aborting', async () => {
			player.computeStatWeights.mockRejectedValueOnce(new Error('sim exploded'));
			renderDialog();

			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(toasts).toEqual([{ variant: 'error', body: 'sim exploded' }]);
			expect(calculate().disabled).toBe(false);
			expect(rootElem.querySelector('[data-testid="progress-tracker-dialog"]')).toBeNull();

			player.computeStatWeights.mockResolvedValue({ ...emptyStatWeightsResult(), error: { type: ErrorOutcomeType.ErrorOutcomeAborted, message: '' } });
			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(toasts).toEqual([
				{ variant: 'error', body: 'sim exploded' },
				{ variant: 'info', body: 'sidebar.buttons.stat_weights.modal.notifications.cancelled' },
			]);
			expect(rowFor('Strength').querySelector('[data-column-type="ep"] [data-notapplicable]')).not.toBeNull();

			abortType.mockClear();
			await act(async () => {
				fireEvent.click(popup().querySelector('button[data-testid="sim-dialog-close"]')!);
			});
			expect(openChanges).toEqual([false]);
			expect(abortType).not.toHaveBeenCalled();
		});

		const precisionButton = (mode: string) =>
			[...popup().querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === `common.precision.mode_${mode}`)!;

		// The sidebar's Target ± mode keeps the sim's fixed count in the store. An empty Iterations field runs that count,
		// so the field shows it.
		it('shows the count an empty Iterations field runs, and sends a typed one', async () => {
			player.computeStatWeights.mockResolvedValue(weightsResult([[STRENGTH, 2]]));
			renderDialog();
			act(() => {
				fireEvent.click(precisionButton('iterations'));
			});
			const field = popup().querySelector<HTMLInputElement>('#ep-precision-iterations')!;
			expect(field.value).toBe('');
			expect(field.placeholder).toBe(String(host.sim.store.getState().sim.iterations));

			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(player.computeStatWeights.mock.calls[0][4]).toEqual({ iterations: undefined, hpsReferenceStat: Stat.StatStrength });

			act(() => {
				field.value = '4000';
				fireEvent.change(field);
			});
			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(player.computeStatWeights.mock.calls[1][4]).toEqual({ iterations: 4000, hpsReferenceStat: Stat.StatStrength });
		});

		it('measures a target against the picked reference stats, and targets HPS only for a healer', async () => {
			player.computeStatWeights.mockResolvedValue(weightsResult([[STRENGTH, 2]]));
			player.refStats.dpsRefStat = Stat.StatAgility;
			player.refStats.healRefStat = Stat.StatMeleeCritRating;
			player.playerSpec = { isTankSpec: false, isHealingSpec: true };
			renderDialog();

			await act(async () => {
				fireEvent.click(calculate());
			});
			const [, , reference, , options] = player.computeStatWeights.mock.calls[0];
			expect(reference).toBe(Stat.StatAgility);
			expect(options).toMatchObject({
				hpsReferenceStat: Stat.StatMeleeCritRating,
				targetMetrics: [StatWeightsTargetMetric.StatWeightsTargetMetricDps, StatWeightsTargetMetric.StatWeightsTargetMetricHps],
			});
		});

		it('leaves Calculate disabled while the target is cleared', () => {
			renderDialog();
			const field = popup().querySelector<HTMLInputElement>('#ep-precision-target')!;
			act(() => {
				field.value = '';
				fireEvent.change(field);
			});
			expect(settings.precision.target).toBe(0);
			expect(calculate().disabled).toBe(true);

			act(() => {
				field.value = '0.2';
				fireEvent.change(field);
			});
			expect(calculate().disabled).toBe(false);
		});

		it('leaves the HPS reference unset while healing is hidden', async () => {
			player.computeStatWeights.mockResolvedValue(weightsResult([[STRENGTH, 2]]));
			host.sim.showHealingMetrics = false;
			player.refStats.healRefStat = Stat.StatMeleeCritRating;
			renderDialog();

			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(player.computeStatWeights.mock.calls[0][4]).not.toHaveProperty('hpsReferenceStat');
		});

		it('weighs a picked reference the saved exclusions leave out, and locks its toggle on', async () => {
			player.computeStatWeights.mockResolvedValue(
				weightsResult([
					[STRENGTH, 2],
					[AGILITY, 1],
				]),
			);
			player.refStats.dpsRefStat = Stat.StatAgility;
			renderDialog();
			act(() => settings.setStatExcluded(AGILITY, true));

			const toggle = () => rowFor('Agility').querySelector<HTMLInputElement>('[data-testid="swcalc-include-toggle"] input')!;
			expect(toggle().disabled).toBe(true);
			expect(toggle().checked).toBe(true);

			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(player.computeStatWeights.mock.calls[0][0]).toContain(Stat.StatAgility);
			expect(rowFor('Agility').querySelector('[data-column-type="ep"] [data-notapplicable]')).toBeNull();
		});

		// Ranged Hit % drops Melee Hit Rating from a Hunter's run, so Go would have no weight to divide by.
		it('sends the spec reference when a weighed percent drops the picked one', async () => {
			player.computeStatWeights.mockResolvedValue(weightsResult([[STRENGTH, 2]]));
			host.individualConfig.epStats = [Stat.StatStrength, Stat.StatAgility, Stat.StatMeleeHitRating];
			host.individualConfig.epPseudoStats = [PseudoStat.PseudoStatRangedHitPercent];
			player.refStats.dpsRefStat = Stat.StatMeleeHitRating;
			renderDialog();

			await act(async () => {
				fireEvent.click(calculate());
			});
			const [, , reference, , options] = player.computeStatWeights.mock.calls[0];
			expect(reference).toBe(Stat.StatStrength);
			expect(options.hpsReferenceStat).toBe(Stat.StatStrength);
		});

		it('leaves a hidden metric’s saved EP ratio out of Update EP and the EP colouring, and keeps it saved', async () => {
			const result = weightsResult([
				[STRENGTH, 2],
				[AGILITY, 1],
			]);
			STRENGTH.setProtoValue(result.tps!.weights!, 1);
			AGILITY.setProtoValue(result.tps!.weights!, 5);
			player.computeStatWeights.mockResolvedValue(result);
			player.epRatios = [1, 0, 1, 0, 0, 0];
			renderDialog();
			await act(async () => {
				fireEvent.click(calculate());
			});

			act(() => player.setEpWeights(new Stats().withStat(Stat.StatAgility, 0.5)));
			expect(rowFor('Agility').querySelector('[data-column-type="ep"] [data-testid="results-avg"]')!.getAttribute('data-sign')).toBeNull();

			const updateEp = () => fireEvent.click(table().querySelector('[data-testid="ep-ratios"] [data-testid="compute-ep"]')!);
			act(updateEp);
			expect([player.epWeights.getStat(Stat.StatStrength), player.epWeights.getStat(Stat.StatAgility)]).toEqual([1, 0.5]);
			await pickOption('ep-type-select', 1);
			act(updateEp);
			expect([player.epWeights.getStat(Stat.StatStrength), player.epWeights.getStat(Stat.StatAgility)]).toEqual([2, 1]);
			expect(player.epRatios).toEqual([1, 0, 1, 0, 0, 0]);
		});

		it('keeps the saved EP of a stat the run did not weigh when it becomes the DPS reference afterwards, and shows it no result', async () => {
			player.computeStatWeights.mockResolvedValue(
				weightsResult([
					[STRENGTH, 2],
					[AGILITY, 1],
				]),
			);
			settings.excludedStats = [Stat.StatMeleeCritRating];
			player.epWeights = new Stats().withStat(Stat.StatMeleeCritRating, 4).withStat(Stat.StatStrength, 1).withStat(Stat.StatAgility, 0.8);
			renderDialog();
			await act(async () => {
				fireEvent.click(calculate());
			});
			const saved = () => [Stat.StatMeleeCritRating, Stat.StatStrength, Stat.StatAgility].map(stat => player.epWeights.getStat(stat));

			// Crit Rating weighs 0 in the run, so every DPS EP divided by it reads 0, and Update EP and the EP copy wait.
			act(() => player.setRefStat('dpsRefStat', Stat.StatMeleeCritRating));
			expect(rowFor('Crit Rating').querySelector('[data-column-type="ep"] [data-notapplicable]')).not.toBeNull();
			act(() => {
				fireEvent.click(table().querySelector('[data-testid="ep-ratios"] [data-testid="compute-ep"]')!);
			});
			expect(saved()).toEqual([4, 1, 0.8]);

			act(() => {
				fireEvent.click(table().querySelector('thead th[data-column-type="ep"] [data-testid="col-action"]')!);
			});
			expect(saved()).toEqual([4, 1, 0.8]);

			act(() => {
				fireEvent.click(table().querySelector('thead th[data-column-type="weight"] [data-testid="col-action"]')!);
			});
			expect(saved()).toEqual([4, 2, 1]);
		});

		it('updates the EPs when the only EP column whose reference the run did not weigh carries no ratio', async () => {
			player.computeStatWeights.mockResolvedValue(
				weightsResult([
					[STRENGTH, 2],
					[AGILITY, 1],
				]),
			);
			host.sim.showThreatMetrics = true;
			renderDialog();
			await act(async () => {
				fireEvent.click(calculate());
			});

			// The mitigation EPs divide by Armor, which the run did not weigh; their ratios are 0.
			act(() => {
				fireEvent.click(table().querySelector('[data-testid="ep-ratios"] [data-testid="compute-ep"]')!);
			});
			expect([player.epWeights.getStat(Stat.StatStrength), player.epWeights.getStat(Stat.StatAgility)]).toEqual([1, 0.5]);
		});

		it('runs against the DPS reference stat with no metric shown', async () => {
			player.computeStatWeights.mockResolvedValue(weightsResult([[STRENGTH, 2]]));
			host.sim.getShowDamageMetrics = () => false;
			host.sim.showHealingMetrics = false;
			player.refStats.dpsRefStat = Stat.StatAgility;
			renderDialog();

			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(player.computeStatWeights.mock.calls[0][2]).toBe(Stat.StatAgility);
		});

		it('shows the DPS/TPS reference picker while threat shows without damage', () => {
			host.sim.getShowDamageMetrics = () => false;
			host.sim.showHealingMetrics = false;
			host.sim.showThreatMetrics = true;
			renderDialog();

			expect(popup().querySelector('#ep-ref-stat-damage')).not.toBeNull();
			expect(popup().querySelector('#ep-ref-stat-healing')).toBeNull();
			expect(popup().querySelector('#ep-ref-stat-threat')).not.toBeNull();
		});

		it('counts the mitigation reference stat excluded before as included while threat shows, and the run weighs it', async () => {
			player.computeStatWeights.mockResolvedValue(weightsResult([[STRENGTH, 2]]));
			player.refStats.tankRefStat = Stat.StatAgility;
			settings.excludedStats = [Stat.StatAgility];
			renderDialog();
			const toggle = () => rowFor('Agility').querySelector<HTMLInputElement>('[data-testid="swcalc-include-toggle"] input')!;
			expect([toggle().checked, toggle().disabled]).toEqual([false, false]);

			act(() => {
				host.sim.showThreatMetrics = true;
				source.notify('ui:showThreatMetrics');
			});
			expect([toggle().checked, toggle().disabled]).toEqual([true, true]);
			await act(async () => {
				fireEvent.click(calculate());
			});
			expect(player.computeStatWeights.mock.calls[0][0]).toContain(Stat.StatAgility);
		});

		it('divides the mitigation EPs by Armor with no mitigation pick, keeping their sign', async () => {
			const result = weightsResult([[STRENGTH, 2]]);
			UnitStat.fromStat(Stat.StatArmor).setProtoValue(result.dtps!.weights!, 0.5);
			AGILITY.setProtoValue(result.dtps!.weights!, -1);
			// The sim's own EPs are absolute.
			AGILITY.setProtoValue(result.dtps!.epValues!, 2);
			player.computeStatWeights.mockResolvedValue(result);
			host.individualConfig.epStats = [Stat.StatStrength, Stat.StatAgility, Stat.StatArmor];
			host.sim.showThreatMetrics = true;
			renderDialog();
			await act(async () => {
				fireEvent.click(calculate());
			});

			// DPS, HPS, TPS and DTPS EP.
			const dtpsEp = rowFor('Agility').querySelectorAll('[data-column-type="ep"] [data-testid="results-avg"]')[3];
			expect(dtpsEp.textContent).toBe('-2.00');
			act(() => {
				fireEvent.click(table().querySelectorAll('thead th[data-column-type="ep"] [data-testid="col-action"]')[3]);
			});
			expect(player.epWeights.getStat(Stat.StatAgility)).toBe(-2);
		});

		it('reads out a Target ± run’s widest EP ± against the target under the bar, the target alone before a ±, with the bar on the iterations and a row per stat the run names', async () => {
			let report!: (metrics: Parameters<typeof ProgressMetrics.create>[0]) => void;
			let finish!: (result: StatWeightsResult) => void;
			player.computeStatWeights.mockImplementation(
				(_stats, _pseudo, _ref, onProgress) =>
					new Promise(resolve => {
						report = metrics => onProgress(ProgressMetrics.create(metrics));
						finish = resolve;
					}),
			);
			renderDialog();
			await act(async () => {
				fireEvent.click(calculate());
			});
			const progress = rootElem.querySelector('[data-testid="progress-tracker-dialog"]')!;
			const readout = () => progress.querySelector('[data-testid="progress-tracker-modal-progress-text"]')!.textContent;

			const statRows = () =>
				[...progress.querySelectorAll('[data-testid="ep-stat-progress-row"]')].map(row => [
					row.querySelector('td')!.textContent,
					row.getAttribute('data-state'),
				]);
			const open = [Stat.StatStrength, Stat.StatAgility].map(unitStat => ({ unitStat, progress: 0, done: false }));
			const names = [STRENGTH, AGILITY].map(stat => stat.getFullName(player.getClass()));

			act(() => report({ completedSims: 0, totalSims: 8, completedIterations: 300, totalIterations: 0, precisionTarget: 0.05, weightStats: open }));
			expect(readout()).toBe('sidebar.precision.running_unit_target[0.05 sidebar.buttons.stat_weights.modal.ep]');
			expect(statRows()).toEqual(names.map(name => [name, 'running']));

			act(() =>
				report({
					completedSims: 2,
					totalSims: 8,
					completedIterations: 1000,
					totalIterations: 4000,
					precisionError: 0.1234,
					precisionTarget: 0.05,
					weightStats: [
						{ unitStat: Stat.StatStrength, progress: 1, done: true },
						{ unitStat: Stat.StatAgility, progress: 0.4, done: false },
					],
				}),
			);
			expect(readout()).toBe('sidebar.precision.running_unit[0.123 0.05 sidebar.buttons.stat_weights.modal.ep]');
			expect(progress.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('0.25');
			expect(statRows()).toEqual([
				[names[0], 'done'],
				[names[1], 'running'],
			]);

			act(() => report({ finalWeightResult: weightsResult([[STRENGTH, 2]]) }));
			expect(readout()).toBe('sidebar.precision.running_unit[0.123 0.05 sidebar.buttons.stat_weights.modal.ep]');

			await act(async () => finish(weightsResult([[STRENGTH, 2]])));
		});

		it('shows the time left beside the elapsed time once an iteration is done, and raises it when Target ± plans more', async () => {
			let report!: (metrics: Parameters<typeof ProgressMetrics.create>[0]) => void;
			let finish!: (result: StatWeightsResult) => void;
			player.computeStatWeights.mockImplementation(
				(_stats, _pseudo, _ref, onProgress) =>
					new Promise(resolve => {
						report = metrics => onProgress(ProgressMetrics.create(metrics));
						finish = resolve;
					}),
			);
			renderDialog();
			vi.useFakeTimers();
			try {
				await act(async () => {
					fireEvent.click(calculate());
				});
				const elapsedLine = () => rootElem.querySelector('[data-testid="time-elapsed"]')!.parentElement!.textContent;
				const shown = (elapsed: number, left?: number) =>
					`common.elapsed_time: ${formatDurationSeconds(elapsed)}${left === undefined ? '' : ` · common.time_left[${formatDurationSeconds(left)}]`}`;

				act(() => report({ completedSims: 0, totalSims: 8, completedIterations: 0, totalIterations: 1000 }));
				act(() => vi.advanceTimersByTime(1000));
				expect(elapsedLine()).toBe(shown(1));

				// 3 s for 250 of 1000 iterations: 9 s for the other 750.
				act(() => vi.advanceTimersByTime(1000));
				act(() => report({ completedSims: 2, totalSims: 8, completedIterations: 250, totalIterations: 1000 }));
				act(() => vi.advanceTimersByTime(1000));
				expect(elapsedLine()).toBe(shown(3, 9));

				// A higher projection brings the total to 4000: 28 s left at that rate, which the shown time climbs toward.
				act(() => report({ completedSims: 8, totalSims: 14, completedIterations: 500, totalIterations: 4000 }));
				act(() => vi.advanceTimersByTime(1000));
				expect(elapsedLine()).toBe(shown(4, 14));

				await act(async () => finish(weightsResult([[STRENGTH, 2]])));
				expect(rootElem.querySelector('[data-testid="progress-tracker-dialog"]')).toBeNull();
			} finally {
				vi.useRealTimers();
			}
		});

		it('reads out how far a Target ± run is without power tools, and calculating before it has a total', async () => {
			let report: ((metrics: any) => void) | null = null;
			player.computeStatWeights.mockImplementation((_stats, _pseudo, _ref, onProgress) => {
				report = onProgress;
				return new Promise(() => {});
			});
			patchSlice(host.sim.store, 'ui', { showPowerTools: false });
			renderDialog();
			await act(async () => {
				fireEvent.click(calculate());
			});
			const readout = () =>
				rootElem.querySelector('[data-testid="progress-tracker-dialog"] [data-testid="progress-tracker-modal-progress-text"]')!.textContent;

			act(() => report!({ completedIterations: 300, totalIterations: 0, precisionError: 0, precisionTarget: 0.1, weightStats: [] }));
			expect(readout()).toBe('sidebar.results.progress.calculating');

			act(() => report!({ completedIterations: 250, totalIterations: 1000, precisionError: 0.3, precisionTarget: 0.1, weightStats: [] }));
			expect(readout()).toBe('25%');
		});

		it('hides the precision block without power tools and runs to the default target, whatever is saved', async () => {
			player.computeStatWeights.mockResolvedValue(weightsResult([[STRENGTH, 2]]));
			patchSlice(host.sim.store, 'ui', { showPowerTools: false });
			settings.precision = { precisionMode: 'iterations', iterations: 4000, target: 0.02, maxIterationMultiplier: 4 };
			renderDialog();

			expect(popup().querySelector('#ep-precision-iterations, #ep-precision-target')).toBeNull();
			expect(popup().textContent).not.toContain('common.precision.label');
			await act(async () => {
				fireEvent.click(calculate());
			});

			expect(player.computeStatWeights.mock.calls[0][4]).toMatchObject({ targetEpCi: STAT_WEIGHTS_PRECISION_DEFAULTS.target, maxIterationMultiplier: 0 });
			expect(player.computeStatWeights.mock.calls[0][4]).not.toHaveProperty('iterations');
			expect(settings.precision.iterations).toBe(4000);
		});

		// Go fills Crit Rating's weights in from Melee Crit %'s, which it weighed in place of the rating, and leaves the
		// rating's count and step unset.
		it("sizes each row's ± by its own samples, a filled-in rating's by its percent's, and shows none without samples", async () => {
			const result = weightsResult([
				[STRENGTH, 2],
				[AGILITY, 1],
				[UnitStat.fromStat(Stat.StatMeleeCritRating), 1],
			]);
			// The EP stdevs are the weights' over Strength's weight of 2: 10, 3 and 2.
			result.dps!.weightsStdev = Stats.fromMap({ [Stat.StatStrength]: 20, [Stat.StatAgility]: 6, [Stat.StatMeleeCritRating]: 4 }).toProto();
			result.sampleCounts = Stats.fromMap({ [Stat.StatStrength]: 400 }, { [PseudoStat.PseudoStatMeleeCritPercent]: 100 }).toProto();
			const percentStep = 10 / 22.076923;
			result.stepBelow = Stats.fromMap({ [Stat.StatStrength]: -10 }, { [PseudoStat.PseudoStatMeleeCritPercent]: -percentStep }).toProto();
			result.stepAbove = Stats.fromMap({ [Stat.StatStrength]: 10 }, { [PseudoStat.PseudoStatMeleeCritPercent]: percentStep }).toProto();
			player.computeStatWeights.mockResolvedValue(result);
			renderDialog();
			await act(async () => {
				fireEvent.click(calculate());
			});

			const row = (name: string) => [...table().querySelectorAll('tbody tr')].find(tr => tr.firstElementChild?.textContent?.startsWith(name))!;
			const epCell = (name: string) => row(name).querySelector('[data-column-type="ep"]')!.textContent;
			expect(epCell('Strength')).toBe('1.00 (0.82)');
			expect(epCell('Crit Rating')).toBe('0.50 (0.33)');
			expect(epCell('Agility')).toBe('0.50');

			const step = (name: string) => row(name).querySelector('[data-testid="tooltip-button"]')?.getAttribute('aria-label');
			expect(step('Strength')).toBe('sidebar.buttons.stat_weights.modal.simulated_step[±10]');
			expect(step('Crit Rating')).toBe('sidebar.buttons.stat_weights.modal.simulated_step[±10]');
			expect(step('Agility')).toBeUndefined();
		});
	});

	// DEFECT FIXED. The panel discarded the unsubscribe its table-level `subscribePlayerField`
	// returned, so the subscription outlived the panel.
	it('drops every subscription when it unmounts', () => {
		const { unmount } = renderDialog();
		expect(source.count()).toBeGreaterThan(0);
		unmount();
		expect(source.count()).toBe(0);
	});
});
