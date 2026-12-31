import { vi } from 'vitest';

const localStorageGives = (get: () => Storage) => vi.spyOn(window, 'localStorage', 'get').mockImplementation(get);

/** The ways a browser blocks localStorage. `vi.restoreAllMocks` gives it back. */
export const withoutStorage = [
	{ name: 'hands out null for its storage', block: () => localStorageGives(() => null as unknown as Storage) },
	{
		name: 'refuses to hand out its storage',
		block: () =>
			localStorageGives(() => {
				throw new DOMException('Access is denied for this document.', 'SecurityError');
			}),
	},
];
