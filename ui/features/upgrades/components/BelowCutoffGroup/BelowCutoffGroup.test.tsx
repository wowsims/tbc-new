import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { IndividualSimHost } from '@sim/sim_host';
import { render, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeTabHost } from '../../testing/fake_tab_host';
import { fixtureRow } from '../../testing/ranking_fixture';

vi.mock('../RowToggles', () => ({ FavoriteToggle: () => <span data-testid="favorite-stub" />, BatchToggle: () => <span data-testid="batch-stub" /> }));
vi.mock('@ui-kit/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }) }));

const { BelowCutoffGroup } = await import('./BelowCutoffGroup');
const { useResultsTable } = await import('../../hooks/useResultsTable');
type RankedItem = import('../../model/engine/rank').RankedItem;

loadEnglishBundles({ character: true });

const ROWS = [fixtureRow(5), fixtureRow(3)];
const CONTEXT = { itemOf: () => undefined, sim: fakeTabHost().sim, rankingContext: {}, gearSetBadgesOf: () => [], bisHeadingsOf: () => [] };
const HEAD = (
	<thead data-testid="head-stub">
		<tr />
	</thead>
);

let host: IndividualSimHost<any>;
beforeEach(() => {
	host = fakeTabHost({ player: { getSpec: () => undefined } });
});

const Group = ({ rows, context }: { rows: readonly RankedItem[]; context: typeof CONTEXT }) => {
	const table = useResultsTable(rows, context);
	const [open, setOpen] = useState(false);
	return <BelowCutoffGroup head={HEAD} table={table} rowContext={context} open={open} onOpenChange={setOpen} />;
};
const group = (rows: readonly RankedItem[] = ROWS, context: typeof CONTEXT = CONTEXT) =>
	render(
		<SimHostProvider host={host}>
			<Group rows={rows} context={context} />
		</SimHostProvider>,
	);
const withCutoff = (absDps: number) => ({ ...CONTEXT, rankingContext: { ranking: { cutoff: { absDps } } } }) as unknown as typeof CONTEXT;

describe('BelowCutoffGroup', () => {
	it('starts collapsed, with its row count, and renders no table until opened', () => {
		const { getByRole, queryByTestId } = group();

		expect(getByRole('button', { name: '2 more items' })).toBeTruthy();
		expect(queryByTestId('upgrades-results-table')).toBeNull();
	});

	it.each([
		{ says: '"item", not "items", for one row', rows: [ROWS[0]!], context: CONTEXT, title: '1 more item' },
		{ says: 'the cutoff, singular for one row', rows: [ROWS[0]!], context: withCutoff(3), title: '1 item that gains less than 3 DPS' },
		{ says: 'the cutoff and counts the rows', rows: ROWS, context: withCutoff(3), title: '2 items that gain less than 3 DPS' },
	])('says $says in its title', ({ rows, context, title }) => {
		expect(group(rows, context).getByRole('button', { name: title })).toBeTruthy();
	});

	it('puts its button in a level-3 heading', () => {
		const { getByRole, getByTestId } = group();
		const trigger = within(getByRole('heading', { level: 3 })).getByRole('button', { name: '2 more items' });

		expect(trigger).toBe(getByTestId('upgrades-below-cutoff-trigger'));
	});
});
