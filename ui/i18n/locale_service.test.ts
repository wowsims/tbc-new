import { withoutStorage } from '@testing/blocked_storage';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getLang, setLang } from './locale_service';

afterEach(() => {
	vi.restoreAllMocks();
	localStorage.clear();
});

describe('the language', () => {
	it('is the stored one, or English for one the site does not have', () => {
		expect(getLang()).toBe('en');
		localStorage.setItem('lang', 'xx');
		expect(getLang()).toBe('en');
		setLang('en');
		expect(localStorage.getItem('lang')).toBe('en');
	});

	it.each(withoutStorage)('is English where the browser $name', ({ block }) => {
		block();
		expect(getLang()).toBe('en');
		expect(() => setLang('en')).not.toThrow();
	});
});
