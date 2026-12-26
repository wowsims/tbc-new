import i18n from '@i18n/config';
import { WOWSIMS_URL } from '@sim/constants/other';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LandingHeader } from './LandingHeader';

describe('LandingHeader', () => {
	it('names the nav links, the image ones by their picture, and opens them in a new tab', () => {
		render(<LandingHeader />);
		for (const name of [
			i18n.t('landing.header.discord'),
			i18n.t('landing.header.github'),
			i18n.t('landing.header.addon'),
			i18n.t('landing.header.patreon'),
		]) {
			expect(screen.getByRole('link', { name }).getAttribute('target')).toBe('_blank');
		}
	});

	it('links the logo to the WoWSims home page, where the other versions are', () => {
		render(<LandingHeader />);
		expect(screen.getByTestId('wowsims-title').closest('a')!.getAttribute('href')).toBe(WOWSIMS_URL);
	});
});
