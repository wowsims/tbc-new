// The browser implementation of the domain's `Env` adapter (domain/state/env.ts).
// Every access is lazy so importing this module never touches a global.
import type { Env } from '@sim/state/env';
import { notifyStorageWrite, readKey } from '@ui-kit/hooks/useTypedLocalStorage';

// The model layer writes through here, so announcing each write is what lets a React reader of the
// same key see it. Where the browser blocks storage (Safari hands out null, others throw) it holds nothing. A write to a
// full storage still throws, so the caller can make room.
const notifyingStorage: Env['storage'] = {
	getItem: readKey,
	setItem: (key, value) => {
		try {
			window.localStorage.setItem(key, value);
		} catch (error) {
			if (error instanceof DOMException && error.name === 'QuotaExceededError') throw error;
		}
		notifyStorageWrite(key);
	},
	removeItem: key => {
		try {
			window.localStorage.removeItem(key);
		} catch {
			// Nothing is stored.
		}
		notifyStorageWrite(key);
	},
};

export const browserEnv: Env = {
	get storage() {
		return notifyingStorage;
	},
	location: {
		get hash() {
			return window.location.hash;
		},
		get search() {
			return window.location.search;
		},
		get href() {
			return window.location.href;
		},
		get hostname() {
			return window.location.hostname;
		},
		setHash(hash: string) {
			// An empty `location.hash` still leaves a bare `#` in the address.
			if (hash === '') window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
			else window.location.hash = hash;
		},
	},
	get hardwareConcurrency() {
		return navigator.hardwareConcurrency;
	},
	onPageHide(fn: () => void) {
		window.addEventListener('pagehide', fn);
		return () => window.removeEventListener('pagehide', fn);
	},
};
