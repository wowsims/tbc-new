import i18n from '@i18n/config';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import type { BulkBundleListProps } from '../BulkBundleList';
import { BuildBundlesView } from './BuildBundles';

beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

const ROWS: BulkBundleListProps['rows'] = [
	{ key: '0', label: 'Fury', checked: true },
	{ key: '1', label: 'Arms', checked: true },
];

const StatefulBundles = () => {
	const [rows, setRows] = useState(ROWS);
	return (
		<BuildBundlesView
			list={{
				current: { label: 'Current bundle', checked: true, onCheckedChange: vi.fn() },
				rows,
				onCheckedChange: vi.fn(),
				onEdit: vi.fn(),
				onDelete: key => setRows(current => current.filter(row => row.key !== key)),
				onMove: vi.fn(),
				testIds: { list: 'bulk-bundles', row: 'bulk-bundle', current: 'bulk-bundle-current' },
			}}
			onNew={vi.fn()}
			dialog={null}
			enchantPicks={[]}
			onEnchantPickCheckedChange={vi.fn()}
			onNewEnchantPreset={vi.fn()}
			enchantPresetDialog={null}
		/>
	);
};

describe('BuildBundlesView', () => {
	it('moves focus to New bundle once a bundle is deleted, since its × goes with it', async () => {
		render(<StatefulBundles />);

		fireEvent.click(screen.getByRole('button', { name: 'Delete Arms' }));
		fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

		expect(screen.getAllByTestId('bulk-bundle')).toHaveLength(1);
		expect(document.activeElement).toBe(screen.getByTestId('bulk-bundle-new'));
	});
});
