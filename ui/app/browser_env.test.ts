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
