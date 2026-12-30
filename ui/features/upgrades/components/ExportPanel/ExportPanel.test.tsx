import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { fireEvent, render as renderInPage, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';

import { upgradesStoreFor } from '../../hooks/useUpgradesStore';
import { fakeTabHost } from '../../testing/fake_tab_host';
import { fixtureRow } from '../../testing/ranking_fixture';
import { exportedIds } from '../../testing/ui_results_dom';
import { ExportPanel } from './ExportPanel';

loadEnglishBundles();

const TORCH = fixtureRow(0);
const DRAGONSPINE_WORN = fixtureRow(7);
const GREAVES_TOKEN = fixtureRow(9);

let host = fakeTabHost({ player: { getSpec: () => undefined } });
beforeEach(() => {
	host = fakeTabHost({ player: { getSpec: () => undefined } });
});
const render = (panel: ReactNode) => renderInPage(<SimHostProvider host={host}>{panel}</SimHostProvider>);

describe('ExportPanel', () => {
	it('exports the tier token a tier piece drops from, skips worn rows, and keeps the order it is given', () => {
		render(<ExportPanel rows={[GREAVES_TOKEN, DRAGONSPINE_WORN, TORCH]} />);

		expect(screen.getByText('JSON export of prioritized list (same order as the table)')).toBeTruthy();
		expect(exportedIds()).toEqual([31098, TORCH.itemId]);
		expect(screen.getByTestId('upgrades-export-count').textContent).toBe('2 items');
		expect(screen.getByText('Exporting the token ID for tier pieces — the item that actually drops.')).toBeTruthy();
	});

	it('exports the gear item ids once the token flavor is turned off', () => {
		render(<ExportPanel rows={[GREAVES_TOKEN, TORCH]} />);
		fireEvent.click(screen.getByRole('checkbox'));

		expect(exportedIds()).toEqual([GREAVES_TOKEN.itemId, TORCH.itemId]);
		expect(screen.getByText('Exporting the gear item ID for every row.')).toBeTruthy();
	});

	it('starts from the choice the page saved, and keeps a new one in the tab’s store', () => {
		const store = upgradesStoreFor(host);
		store.getState().setExportFlavor('gear');
		render(<ExportPanel rows={[GREAVES_TOKEN, TORCH]} />);
		expect(exportedIds()).toEqual([GREAVES_TOKEN.itemId, TORCH.itemId]);

		fireEvent.click(screen.getByRole('checkbox'));
		expect(exportedIds()).toEqual([31098, TORCH.itemId]);
		expect(store.getState().exportFlavour).toBe('token');
	});

	it('shows nothing when every row is worn', () => {
		const { container } = render(<ExportPanel rows={[DRAGONSPINE_WORN]} />);
		expect(container.innerHTML).toBe('');
	});
});
