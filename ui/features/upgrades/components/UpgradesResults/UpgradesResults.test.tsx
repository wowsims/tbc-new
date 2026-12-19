import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { ItemQuality } from '@generated/proto/common';
import { UIItem } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { render, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RankedItem } from '../../model/engine/rank';
import type { ContentPhase, SpecId } from '../../model/engine/types';
import type { RunState } from '../../model/run_state';
import { fakeTabHost } from '../../testing/fake_tab_host';
import { fixtureRow, RANKING_FIXTURE, STOPPED_FIXTURE } from '../../testing/ranking_fixture';
import { activePane, namesIn } from '../../testing/ui_results_dom';

vi.mock('../RowToggles', () => ({ FavoriteToggle: () => <span data-testid="favorite-stub" />, BatchToggle: () => <span data-testid="batch-stub" /> }));
vi.mock('@ui-kit/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }) }));

vi.mock('../../hooks/useVirtualRows', () => ({
	useVirtualRows: (keys: readonly string[]) => ({ indexes: keys.map((_key, index) => index), paddingTop: 0, paddingBottom: 0, measureRow: () => {} }),
}));
vi.mock('../../model/engine/items', async importOriginal => ({
	...(await importOriginal<typeof import('../../model/engine/items')>()),
	getItem: (itemId: number) =>
		itemId === 31034 || itemId === 31044 ? { setId: 676, setName: 'Thunderheart Harness' } : itemId === 0 ? undefined : { setId: null, setName: null },
}));

vi.mock('../../model/data/data', async importOriginal => ({
	...(await importOriginal<typeof import('../../model/data/data')>()),
	poolFor: (_host: unknown, _presets: unknown, phase: number) =>
		phase === 1 ? [] : [{ itemId: 32332, name: 'Torch of the Damned', slot: 'weapon', phase: 2, source: { kind: 'unknown' } }],
	bisTagPhaseFor: (_host: unknown, _presets: unknown, phase: number) => (phase < 3 ? undefined : { tagsFromPhase: 3, requestedPhase: phase }),
}));

const { UpgradesResults } = await import('./UpgradesResults');
const { upgradesStoreFor } = await import('../../hooks/useUpgradesStore');

loadEnglishBundles({ character: true });

const host = fakeTabHost({
	player: { getSpec: () => undefined },
	individualConfig: { presets: { gear: [] } },
	sim: {
		db: {
			getItemById: (id: number) => (id === 32332 ? UIItem.create({ id, name: 'Torch of the Damned', quality: ItemQuality.ItemQualityEpic }) : undefined),
		},
	},
});
beforeEach(() => {
	const store = upgradesStoreFor(host);
	store.setState(store.getInitialState(), true);
});
const show = (run: RunState, specId?: SpecId) =>
	render(
		<SimHostProvider host={host}>
			<UpgradesResults run={run} bisHeadingsOf={() => []} specId={specId} />
		</SimHostProvider>,
	);

describe('UpgradesResults', () => {
	it('shows a running run’s rows best first, in a table with nothing to sort', () => {
		const landed = [fixtureRow(3), fixtureRow(0), fixtureRow(2)];
		const { getByTestId, queryByRole, queryByTestId } = show({ status: 'running', runId: 1, startedAt: 0, landedRows: landed, stopping: false });

		const table = getByTestId('upgrades-results-table');
		expect(table.dataset.provisional).toBe('true');
		expect(namesIn(table)).toEqual(['Torch of the Damned', 'Cursed Vision of Sargeras', "Vengeful Gladiator's Greatsword"]);
		expect(queryByRole('button', { name: /^Item/ })).toBeNull();
		expect(queryByTestId('upgrades-results-subtabs')).toBeNull();
	});

	it('shows a stopped run in sub-tabs with the rows Stop never reached left out', () => {
		const { container, getByTestId } = show({ status: 'stopped', runId: 1, result: STOPPED_FIXTURE });

		expect(getByTestId('upgrades-results-subtabs')).not.toBeNull();
		const names = namesIn(activePane(container));
		expect(names).toContain('Torch of the Damned');
		expect(names).not.toContain("Shadowmaster's Boots");
		expect(names).not.toContain('Swiftsteel Bracers');
		expect(within(container).queryByText("Shadowmaster's Boots")).toBeNull();
	});

	it('colors names from the sim database', () => {
		const { container } = show({ status: 'done', runId: 1, result: RANKING_FIXTURE });
		expect(within(activePane(container)).getAllByTestId('upgrades-item-name')[0]?.classList.contains('text-quality-epic')).toBe(true);
	});

	it('works out a row’s own set break from the gear the ranking was measured on', () => {
		const worn = [8345, 30017, 30055, 29994, 30101, 29966, 31034, 30106, 31044, 28545, 29997, 30052, 30627, 29383, 32014, 0, 32387];
		const legs: RankedItem = { ...fixtureRow(0), itemId: 30900, name: 'Bow-stitched Leggings', slot: 'legs', deltaDps: 3.5, deltaPct: 0.2 };
		const result = {
			...RANKING_FIXTURE,
			items: [legs],
			brokenSetValues: [{ setId: 676, setName: 'Thunderheart Harness', threshold: 2, dps: 106.24, se: 2 }],
		};

		const measured = show({ status: 'done', runId: 1, result, measuredOn: { wornItemIds: worn, specId: 'feral' } });
		expect(within(activePane(measured.container)).getAllByTestId('upgrades-set-bonus')).toHaveLength(1);
		measured.unmount();

		const unmeasured = show({ status: 'done', runId: 1, result });
		expect(within(activePane(unmeasured.container)).queryAllByTestId('upgrades-set-bonus')).toHaveLength(0);
	});

	it('lists the candidates the engine dropped under a finished or a stopped run, and not while one runs', () => {
		const done = show({ status: 'done', runId: 1, result: RANKING_FIXTURE });
		expect(within(done.container).getByTestId('upgrades-run-notes')).not.toBeNull();
		done.unmount();

		const stopped = show({ status: 'stopped', runId: 1, result: STOPPED_FIXTURE });
		expect(within(stopped.container).getByTestId('upgrades-run-notes')).not.toBeNull();
		stopped.unmount();

		const running = show({ status: 'running', runId: 1, startedAt: 0, landedRows: [fixtureRow(0)], stopping: false });
		expect(within(running.container).queryByTestId('upgrades-run-notes')).toBeNull();
	});

	describe('a finished run with no rows', () => {
		const emptyAt = (maxPhase: ContentPhase): RunState => ({
			status: 'done',
			runId: 1,
			result: { ...RANKING_FIXTURE, items: [], assumptions: { ...RANKING_FIXTURE.assumptions, maxPhase } },
		});

		it('says the phase has no candidate list when the spec has none at that phase', () => {
			const { getByTestId } = show(emptyAt(1), 'ret');
			const text = getByTestId('upgrades-empty-state').textContent;
			expect(text).toContain('No candidate list for Phase 1');
			expect(text).not.toContain('No items to show');
		});

		it.each<{ when: string; phase: ContentPhase; specId?: SpecId }>([
			{ when: 'the phase has a list', phase: 3, specId: 'ret' },
			{ when: 'the spec is not known', phase: 1 },
		])('says it has no items to show when $when', ({ phase, specId }) => {
			expect(show(emptyAt(phase), specId).getByTestId('upgrades-empty-state').textContent).toBe('No items to showTry widening your filters.');
		});
	});

	it('says the BiS tags are from an older phase when wowsims has no set for the ranked one', () => {
		const at = (maxPhase: ContentPhase): RunState => ({
			status: 'done',
			runId: 1,
			result: { ...RANKING_FIXTURE, assumptions: { ...RANKING_FIXTURE.assumptions, maxPhase } },
		});
		const older = show(at(5));
		expect(older.getByTestId('upgrades-bis-phase-notice').textContent).toContain('from Phase 3');
		older.unmount();

		expect(show(at(3)).queryByTestId('upgrades-bis-phase-notice')).toBeNull();
	});

	it('says what to do before the first run, naming the Simulate button', () => {
		const { getByTestId } = show({ status: 'idle' });
		const text = getByTestId('upgrades-empty-state').textContent;
		expect(text).toContain('No ranking yet');
		expect(text).toContain('Simulate');
		expect(text).not.toContain('Run');
	});
});
