import i18n from '@i18n/config';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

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

// The exporters reach the addon importer, which asks GitHub for its version when its module loads.
// Answered offline here, in `vi.hoisted` so it runs before the imports, no request is left open
// when the window closes.
vi.hoisted(() => {
	(globalThis as unknown as { fetch: unknown }).fetch = () => Promise.reject(new Error('offline'));
});

import { renderWithHost } from '@testing/react';

import { EXPORT_CATEGORY_OPTIONS } from '../../exporters';
import { JSON_EXPORTER } from '../../exporters/json';
import { LINK_EXPORTER } from '../../exporters/link';
import { SIML_EXPORTER } from '../../exporters/siml';
import { exporterDialog } from './ExporterDialog';

const DOWNLOAD = i18n.t('export.json.download_button');

const getData = () => '{"player":{}}';
const TestExporterDialog = exporterDialog({ title: 'Test Export', getData });
const FullExporterDialog = exporterDialog({ title: 'Full Export', allowDownload: true, selectCategories: true, getData });

describe('exporterDialog', () => {
	it('leaves the category pickers and the download button out unless the definition asks', () => {
		renderWithHost(<TestExporterDialog open onOpenChange={() => {}} />);
		expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
		expect(screen.queryByRole('button', { name: DOWNLOAD })).toBeNull();
	});

	it('shows the category pickers and the download button when the definition asks', () => {
		renderWithHost(<FullExporterDialog open onOpenChange={() => {}} />);
		expect(screen.getAllByRole('checkbox')).toHaveLength(EXPORT_CATEGORY_OPTIONS.length);
		expect(screen.getByRole('button', { name: DOWNLOAD })).toBeTruthy();
	});

	it('offers the Batch category in the JSON and SIML exports alone, unticked, with the other categories ticked', () => {
		const BATCH = i18n.t('export.categories.batch.label');
		const LinkDialog = exporterDialog({ ...LINK_EXPORTER, getData });
		const { unmount } = renderWithHost(<LinkDialog open onOpenChange={() => {}} />);
		expect(screen.queryByRole('checkbox', { name: BATCH })).toBeNull();
		unmount();

		for (const definition of [JSON_EXPORTER, SIML_EXPORTER]) {
			const Dialog = exporterDialog({ ...definition, getData });
			const { unmount } = renderWithHost(<Dialog open onOpenChange={() => {}} />);
			expect(screen.getByRole('checkbox', { name: BATCH }).getAttribute('aria-checked')).toBe('false');
			const ticked = EXPORT_CATEGORY_OPTIONS.map(option => screen.getByRole('checkbox', { name: option.label }).getAttribute('aria-checked'));
			expect(ticked).toEqual(EXPORT_CATEGORY_OPTIONS.map(() => 'true'));
			unmount();
		}
	});

	it('leaves the Batch category out on a gear planner page, which has no batch tab', () => {
		const Dialog = exporterDialog({ ...JSON_EXPORTER, getData });
		renderWithHost(<Dialog open onOpenChange={() => {}} />, { simDisabled: true });
		expect(screen.queryByRole('checkbox', { name: i18n.t('export.categories.batch.label') })).toBeNull();
	});
});

describe('an exporter whose text comes later', () => {
	it('offers Copy and Download only once its promise resolves', async () => {
		let resolve: (text: string) => void = () => {};
		const AsyncExporterDialog = exporterDialog({ title: 'Async Export', allowDownload: true, getData: () => new Promise<string>(r => (resolve = r)) });
		renderWithHost(<AsyncExporterDialog open onOpenChange={() => {}} />);
		const copy = screen.getByTestId<HTMLButtonElement>('copy-button');
		const download = screen.getByRole<HTMLButtonElement>('button', { name: DOWNLOAD });
		expect([copy.disabled, download.disabled]).toEqual([true, true]);

		resolve('siml 1\n');
		await waitFor(() => expect([copy.disabled, download.disabled]).toEqual([false, false]));
	});

	it('reports a rejected promise as an error toast', async () => {
		toasts.length = 0;
		const FailingExporterDialog = exporterDialog({ title: 'Failing Export', getData: () => Promise.reject(new Error('the chunk did not load')) });
		renderWithHost(<FailingExporterDialog open onOpenChange={() => {}} />);
		await waitFor(() => expect(toasts).toEqual([{ variant: 'error', body: i18n.t('export.error', { message: 'the chunk did not load' }) }]));
		expect(screen.getByTestId<HTMLTextAreaElement>('exporter-textarea').value).toBe('');
		expect(screen.getByTestId<HTMLButtonElement>('copy-button').disabled).toBe(true);
	});
});
