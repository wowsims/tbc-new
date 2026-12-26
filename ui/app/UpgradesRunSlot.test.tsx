import type { BulkSettingsDock } from '@features/bulk/components/BulkSettings';
import { cleanup, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { UpgradesRunPanel, UpgradesRunSlotProvider, useUpgradesRunSlot, useUpgradesRunSlotRef } from './UpgradesRunSlot';

vi.mock('@features/bulk/components/BulkSettings', () => ({
	BulkSettings: ({ dock }: { dock: BulkSettingsDock | null }) => <span data-testid="run-panel">{dock ? 'dock' : 'sidebar'}</span>,
}));

afterEach(cleanup);

const DOCK: BulkSettingsDock = { layout: ({ panel }) => panel, onRunStart: () => {} };

const Slot = ({ dock }: { dock: BulkSettingsDock | null }) => <div ref={useUpgradesRunSlotRef(dock)} data-testid="slot" />;
const TabBody = () => {
	const element = useUpgradesRunSlot();
	return element ? createPortal(<UpgradesRunPanel />, element) : <span data-testid="no-slot" />;
};

describe('UpgradesRunSlot', () => {
	it('puts the run panel in the mounted slot, hands it the dock, and clears it when the slot goes', () => {
		const { rerender } = render(
			<UpgradesRunSlotProvider>
				<Slot dock={null} />
				<TabBody />
			</UpgradesRunSlotProvider>,
		);
		expect(screen.getByTestId('slot').textContent).toBe('sidebar');

		rerender(
			<UpgradesRunSlotProvider>
				<Slot dock={DOCK} />
				<TabBody />
			</UpgradesRunSlotProvider>,
		);
		expect(screen.getByTestId('slot').textContent).toBe('dock');

		rerender(
			<UpgradesRunSlotProvider>
				<TabBody />
			</UpgradesRunSlotProvider>,
		);
		expect(screen.getByTestId('no-slot')).toBeTruthy();
	});

	it('gives no element in a shell without the provider', () => {
		render(<TabBody />);

		expect(screen.getByTestId('no-slot')).toBeTruthy();
	});
});
