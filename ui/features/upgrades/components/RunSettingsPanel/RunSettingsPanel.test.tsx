import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { UpgradesSettings } from '../../hooks/useUpgradesSettings';
import { createUpgradesStore } from '../../model/upgrades_store';

vi.mock('../PhaseSelector', () => ({ PhaseSelector: () => null }));

const { RunSettingsPanel } = await import('./RunSettingsPanel');

loadEnglishBundles();

const settingsWith = (toggleExcludedSource: UpgradesSettings['toggleExcludedSource']): UpgradesSettings => ({
	sources: { raids: [{ key: 'Black Temple', count: 3 }], other: [] },
	bisHeadingsOf: () => [],
	selectedGearSets: [],
	selectedKeys: [],
	chips: { thisPhase: [], otherPhases: [] },
	runSettings: { iterations: 500 },
	excludedSources: [],
	prune: false,
	eligibleCount: 3,
	store: createUpgradesStore({ iterations: 500 }),
	toggleExcludedSource,
	toggleGearSet: () => {},
	setPrune: () => {},
	setIterations: () => {},
});

const mount = () => {
	const onStart = vi.fn();
	const toggleExcludedSource = vi.fn();
	render(<RunSettingsPanel settings={settingsWith(toggleExcludedSource)} ready running={false} onStart={onStart} />);
	return { onStart, toggleExcludedSource };
};

const classes = (element: HTMLElement) => element.className.split(' ');

describe('RunSettingsPanel', () => {
	it('keeps the settings behind a summary button below xl, with the count and Run outside it', () => {
		mount();
		const summary = screen.getByRole('button', { name: 'Run settings' });
		const body = screen.getByTestId('upgrades-run-settings-body');
		expect(summary.getAttribute('aria-expanded')).toBe('false');
		expect(summary.getAttribute('aria-controls')).toBe(body.id);
		expect(body.dataset.open).toBeUndefined();
		expect(classes(summary)).toContain('xl:hidden');
		expect(classes(body)).toEqual(expect.arrayContaining(['hidden', 'data-open:grid', 'xl:grid']));
		expect(body.contains(screen.getByTestId('upgrades-eligible-count'))).toBe(false);
		expect(body.contains(screen.getByRole('button', { name: 'Simulate' }))).toBe(false);

		fireEvent.click(summary);
		expect(summary.getAttribute('aria-expanded')).toBe('true');
		expect(body.dataset.open).toBe('');
	});
});
