import i18n from '@i18n/config';
import { RELEASE, withRelease } from '@testing/build_info';
import { render, screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../assets/locales/en/translation.json';
import { ReleaseInfo } from './ReleaseInfo';

beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

describe('ReleaseInfo', () => {
	it('leaves out what the build could not read', () => {
		withRelease({ ...RELEASE, commit: '' });
		render(<ReleaseInfo />);
		expect(screen.getByRole('paragraph').textContent).toBe('Built 2026-12-18');
		expect(screen.queryByRole('link')).toBeNull();
	});
});
