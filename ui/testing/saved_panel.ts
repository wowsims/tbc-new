import type { UnitStats } from '@generated/proto/common';
import { CURRENT_API_VERSION } from '@sim/constants/other';
import { renderWithHost } from '@testing/react';
import type { FakeHostParts } from '@testing/sim/fake_host';
import { act } from '@testing-library/react';
import type { ReactElement } from 'react';

/**
 * One subscription source for a Saved* panel test. `vi.mock` is hoisted above the imports, so the
 * factory reaches it lazily.
 */
const listeners = new Set<() => void>();
export const source = {
	listeners,
	subscribe: (onChange: () => void) => {
		listeners.add(onChange);
		return () => listeners.delete(onChange);
	},
	notify: () => listeners.forEach(listener => listener()),
};

// The presets and the stored sets both land on `waitForInit`, so every assertion about a chip has to
// come after that microtask.
export const renderReady = async (ui: ReactElement, host: FakeHostParts) => {
	const result = renderWithHost(ui, host);
	await act(async () => {});
	return result;
};

// Unit stats in the form an older save holds: one pseudo stat fewer, at the given version.
export const olderUnitStats = (unitStats: UnitStats, apiVersion = CURRENT_API_VERSION - 1): UnitStats => ({
	...unitStats,
	apiVersion,
	pseudoStats: unitStats.pseudoStats.slice(0, -1),
});

export const nameInput = () => document.querySelector<HTMLInputElement>('[data-testid="saved-data-save-input"]')!;
export const saveButton = () => document.querySelector<HTMLButtonElement>('[data-testid="saved-data-save-button"]')!;
export const chips = (section: 'presets' | 'custom') => [
	...document.querySelectorAll(`[data-testid="saved-data-${section}"] [data-testid="saved-data-set-chip"]`),
];
export const chipNamed = (name: string) =>
	[...document.querySelectorAll('[data-testid="saved-data-set-chip"]')].find(chip => chip.textContent?.startsWith(name))!;
export const readStored = (key: string) => JSON.parse(window.localStorage.getItem(key) ?? 'null');
