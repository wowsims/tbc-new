import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { EligibleCount } from './EligibleCount';

loadEnglishBundles();

describe('EligibleCount', () => {
	it('gives the count in words, and as a number in data-count', () => {
		render(<EligibleCount count={523} />);
		const count = screen.getByTestId('upgrades-eligible-count');
		expect(count.textContent).toBe('523 eligible items');
		expect(count.dataset.count).toBe('523');
	});
});
