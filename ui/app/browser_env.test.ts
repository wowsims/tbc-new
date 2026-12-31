import { readTourOutcome } from '@features/onboarding/model/tour_steps';
import { withoutStorage } from '@testing/blocked_storage';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { browserEnv } from './browser_env';

describe('browserEnv.location.setHash', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		window.history.replaceState(null, '', '/');
	});

	// The persistence load clears a link's hash once it has applied it. A browser keeps a bare `#` in the
	// address for `location.hash = ''` (an empty fragment is still a fragment); happy-dom does not, so this
	// pins the route that leaves none: replaceState with the path and the query string.
	it('takes an empty hash out of the address and keeps the query string', () => {
		window.history.replaceState(null, '', '/tbc/mage/?i=rcmxe#abc');
		const replaceState = vi.spyOn(window.history, 'replaceState');
		browserEnv.location.setHash('');

		expect(replaceState).toHaveBeenCalledWith(window.history.state, '', '/tbc/mage/?i=rcmxe');
		expect(window.location.href.endsWith('/tbc/mage/?i=rcmxe')).toBe(true);
	});

	it('writes a non-empty hash as it is', () => {
		window.history.replaceState(null, '', '/tbc/mage/');
		browserEnv.location.setHash('xyz');

		expect(window.location.hash).toBe('#xyz');
	});
});

describe('browserEnv.storage', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		localStorage.clear();
	});

	it.each(withoutStorage)('holds nothing and throws nothing where the browser $name', ({ block }) => {
		block();
		const { storage } = browserEnv;
		expect(() => storage.setItem('key', 'value')).not.toThrow();
		expect(storage.getItem('key')).toBeNull();
		expect(() => storage.removeItem('key')).not.toThrow();
		// Else the tour would open on every page.
		expect(readTourOutcome(storage, 'tour')).toBe('skipped');
	});

	it('still throws when the storage is full, so a caller can make room', () => {
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
		});
		expect(() => browserEnv.storage.setItem('key', 'value')).toThrow('quota');
	});
});
