import { IndividualSimSettings } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { renderWithHost } from '@testing/react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

// The exporters reach the addon importer, which asks GitHub for its version when its module loads.
vi.hoisted(() => {
	(globalThis as unknown as { fetch: unknown }).fetch = () => Promise.reject(new Error('offline'));
});
// The fake host has no player to read the batch selection from.
vi.mock('@features/bulk/model/selection', () => ({ bulkSelectionOf: () => undefined }));
vi.mock('@sim/hooks/useSimReady', () => ({ useSimReady: () => true }));

import { SimImportExport } from './SimImportExport';
import { SimSideProvider } from './SimSide';

const BATCH = i18n.t('export.categories.batch.label');

describe('SimImportExport', () => {
	it.each([
		['upgrades', 'true'],
		['single', 'false'],
	] as const)('opens the JSON export on the %s side with the Batch box aria-checked=%s', async (side, ticked) => {
		renderWithHost(
			<SimSideProvider side={side} singleTabId={null}>
				<SimImportExport />
			</SimSideProvider>,
			{ toProto: () => IndividualSimSettings.create() },
		);

		await userEvent.click(screen.getByTestId('export-link'));
		await userEvent.click(await screen.findByRole('menuitem', { name: 'JSON' }));

		expect((await screen.findByRole('checkbox', { name: BATCH })).getAttribute('aria-checked')).toBe(ticked);
	});
});
