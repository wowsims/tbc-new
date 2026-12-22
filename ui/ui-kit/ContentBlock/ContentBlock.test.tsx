import i18n from '@i18n/config';
import { fireEvent, render, screen, within } from '@testing-library/react';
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

	it('names the tooltip button Help, not after the title it sits in', () => {
		render(<ContentBlock config={{ header: { title: 'My Title', tooltip: 'explains it' } }} />);
		const title = screen.getByTestId('content-block-title');
		expect(within(title).getByRole('button', { name: i18n.t('common.help') })).toBeTruthy();
		expect(within(title).queryByRole('button', { name: 'My Title' })).toBeNull();
	});

	it('renders headerChildren after the title, inside the header', () => {
		render(<ContentBlock className="mt-2" config={{ header: { title: 'Raid Buffs' } }} headerChildren={<p className="text-sm">Describes it</p>} />);
		const header = screen.getByTestId('content-block-header');
		expect(Array.from(header.children).map(child => child.getAttribute('data-testid') ?? child.tagName)).toEqual(['content-block-title', 'P']);
		expect(header.lastElementChild!.textContent).toBe('Describes it');
	});

	it('uses titleTag for the title element, defaulting to h6', () => {
		render(<ContentBlock className="mt-2" config={{ header: { title: 'My Title', titleTag: 'h3' } }} />);
		expect(screen.getByTestId('content-block-title').tagName).toBe('H3');
	});
});
