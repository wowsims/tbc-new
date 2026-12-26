import i18n from '@i18n/config';
import { render, screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../assets/locales/en/translation.json';
import { LandingHero } from './LandingHero';

beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

describe('LandingHero', () => {
	it('heads the page with the expansion name and renders the welcome text without its markup tags', () => {
		render(<LandingHero />);
		expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Burning Crusade Simulations');
		const blurb = document.getElementById('description');
		expect(blurb?.textContent).toMatch(/^Welcome to WoWSims - The Burning Crusade! This is a community-driven project/);
		expect(blurb?.textContent).not.toMatch(/<\w+>/);
	});
});
