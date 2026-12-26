import { render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { expect, it, vi } from 'vitest';

import { Bar } from './lazy_charts';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));
vi.mock('./charts', () => {
	throw new TypeError('Failed to fetch dynamically imported module');
});

it('shows a message in the place of a chart whose file failed to load, and keeps the page', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	render(
		<>
			<p>Results</p>
			<Suspense>
				<Bar data={{ datasets: [] }} />
			</Suspense>
		</>,
	);

	expect(await screen.findByTestId('missing-page-file')).toBeDefined();
	expect(screen.getByText('Results')).toBeDefined();
});
