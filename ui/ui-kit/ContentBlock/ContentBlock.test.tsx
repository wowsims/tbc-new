import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ContentBlock, type ContentBlockHeaderProps } from './ContentBlock';

describe('ContentBlock', () => {
	it.each([
		['absent', {}],
		['an empty object', { header: {} as ContentBlockHeaderProps }],
	])('renders no header when config.header is %s', (_, config) => {
		render(<ContentBlock className="mt-2" config={config} />);
		expect(screen.queryByTestId('content-block-header')).toBeNull();
	});

	// Five of the eight shipped header tooltips are translation strings carrying <strong> or <br>.
	it('renders a header tooltip as HTML, not as escaped text', () => {
		render(<ContentBlock className="mt-2" config={{ header: { title: 'Raid Buffs', tooltip: 'Buffs by <strong>other</strong> members' } }} />);
		fireEvent.mouseEnter(screen.getByRole('button'));
		expect(screen.getByText('other').tagName).toBe('STRONG');
	});

	it('reports a header click and drops the body while collapsed', () => {
		const onToggle = vi.fn();
		const block = (expanded: boolean) => (
			<ContentBlock config={{ header: { title: 'Presets', collapsible: { expanded, onToggle } } }}>
				<p>Preset builds</p>
			</ContentBlock>
		);
		const { rerender } = render(block(true));
		const trigger = screen.getByRole('button', { name: 'Presets' });
		expect(trigger.getAttribute('aria-expanded')).toBe('true');

		fireEvent.click(trigger);
		expect(onToggle).toHaveBeenCalledOnce();

		rerender(block(false));
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		expect(screen.queryByText('Preset builds')).toBeNull();
	});
});
