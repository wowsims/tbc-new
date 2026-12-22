import { IndividualSimSettings } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { renderWithHost } from '@testing/react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// The addon importer asks GitHub for its version when its module loads. Answered offline here, in
// `vi.hoisted` so it runs before the imports, no request is left open when the window closes.
vi.hoisted(() => {
	(globalThis as unknown as { fetch: unknown }).fetch = () => Promise.reject(new Error('offline'));
});

// The export text is not what is under test.
vi.mock('@features/bulk/model/selection', () => ({ bulkSelectionOf: () => undefined, applyBulkSelection: () => {} }));

import { SimImportExport } from './SimImportExport';

const openJsonExport = async (upgrades: boolean) => {
	renderWithHost(<SimImportExport upgrades={upgrades} />, {
		sim: { waitForInit: () => Promise.resolve() },
		player: { getPlayerSpec: () => ({}) },
		toProto: () => IndividualSimSettings.create(),
	});
	fireEvent.click(screen.getByTestId('export-link'));
	fireEvent.click(await screen.findByText('JSON'));
	return waitFor(() => screen.getByRole('checkbox', { name: i18n.t('export.categories.batch.label') }));
};

describe('SimImportExport', () => {
	it.each([
		[false, 'false'],
		[true, 'true'],
	])('opens the JSON export with the Upgrades side %s and Batch ticked %s', async (upgrades, ticked) => {
		expect((await openJsonExport(upgrades)).getAttribute('aria-checked')).toBe(ticked);
	});
});
