import { fireEvent, within } from '@testing-library/react';
import { expect } from 'vitest';

export const tabStrip = (container: HTMLElement) => within(within(container).getByTestId('upgrades-results-subtabs'));
export const tabLabels = (container: HTMLElement) =>
	tabStrip(container)
		.getAllByRole('tab')
		.map(tab => tab.textContent);
export const clickTab = (container: HTMLElement, label: string) => fireEvent.click(tabStrip(container).getByRole('tab', { name: new RegExp(`^${label}`) }));

export const activePane = (container: HTMLElement) => {
	const panes = [...container.querySelectorAll<HTMLElement>('[data-testid="tab-pane"]')].filter(pane => !pane.hidden && !pane.hasAttribute('inert'));
	expect(panes).toHaveLength(1);
	return panes[0]!;
};
export const namesIn = (root: HTMLElement) =>
	within(root)
		.queryAllByTestId('upgrades-item-name')
		.map(name => name.textContent);

export const exportedIds = (root: HTMLElement = document.body) => {
	const payload: { items: Array<{ id: number }> } = JSON.parse(within(root).getByTestId<HTMLTextAreaElement>('upgrades-export-area').value);
	return payload.items.map(item => item.id);
};
export const upgradeIdsShown = (root: HTMLElement) =>
	within(root)
		.getAllByTestId('upgrades-result-row')
		.filter(row => row.dataset.worn !== 'true' && row.dataset.notUpgrade !== 'true')
		.map(row => Number(row.dataset.itemId));
