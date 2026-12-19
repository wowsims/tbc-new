import i18n from '@i18n/config';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LandingHeader } from './LandingHeader';

describe('LandingHeader', () => {
	it('names the icon-only nav links', () => {
		render(<LandingHeader />);
		for (const name of [i18n.t('info.discord'), i18n.t('info.github')]) {
			expect(screen.getByRole('link', { name }).getAttribute('target')).toBe('_blank');
		}
	});

	it('does not turn the logo into a link to #', () => {
		render(<LandingHeader />);
		expect(screen.getByTestId('wowsims-title').closest('a')).toBeNull();
	});
});
