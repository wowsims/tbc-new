import { vi } from 'vitest';

/**
 * Stubs `matchMedia`: `query`, or every query when it is left out, answers `matches` until `set` changes it and tells its
 * listeners. Any other query keeps happy-dom's answer. `vi.unstubAllGlobals()` undoes it.
 */
export const stubMatchMedia = (matches: boolean, query?: string) => {
	const real = window.matchMedia.bind(window);
	const listeners = new Set<() => void>();
	let current = matches;
	vi.stubGlobal('matchMedia', (asked: string) =>
		query === undefined || asked === query
			? {
					get matches() {
						return current;
					},
					addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
					removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
				}
			: real(asked),
	);
	return {
		set: (next: boolean) => {
			current = next;
			listeners.forEach(listener => listener());
		},
	};
};
