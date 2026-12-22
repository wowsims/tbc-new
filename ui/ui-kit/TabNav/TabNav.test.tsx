import { Tabs } from '@base-ui/react/tabs';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TabNav } from './TabNav';

describe('TabNav', () => {
	it('marks only the open tab active', () => {
		const { getByText } = render(
			<Tabs.Root defaultValue="a">
				<TabNav
					tabs={[
						{ id: 'a', label: 'A' },
						{ id: 'b', label: 'B' },
					]}
				/>
			</Tabs.Root>,
		);
		expect(getByText('A').hasAttribute('data-active')).toBe(true);
		expect(getByText('B').hasAttribute('data-active')).toBe(false);
	});

	it('carries per-tab id, aria-controls and data-label', () => {
		const { getByText } = render(
			<Tabs.Root defaultValue="a">
				<TabNav tabs={[{ id: 'a', label: 'A', tabId: 'a-nav', ariaControls: 'a-pane', dataLabel: 'A' }]} />
			</Tabs.Root>,
		);
		const tab = getByText('A');
		expect(tab.getAttribute('id')).toBe('a-nav');
		expect(tab.getAttribute('aria-controls')).toBe('a-pane');
		expect(tab.getAttribute('data-label')).toBe('A');
	});
});
