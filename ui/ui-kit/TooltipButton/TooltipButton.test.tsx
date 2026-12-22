import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TooltipButton } from './TooltipButton';

describe('TooltipButton', () => {
	it('renders the vanilla button, with the extra classes the callers pass', () => {
		render(<TooltipButton tooltip="What this does" className="ml-2" />);
		const button = screen.getByRole('button');
		expect(Array.from(button.classList).filter(name => name.startsWith('ui-'))).toEqual(['ui-button-link']);
		expect(button.classList.contains('ml-2')).toBe(true);
		for (const token of ['flex', 'items-center', 'justify-center']) expect(button.classList.contains(token)).toBe(true);
		expect(button.getAttribute('data-testid')).toBe('tooltip-button');
		expect(button.getAttribute('type')).toBe('button');
		// `Icon` normalises the FA5 spelling `question-circle` into its FA6 name.
		expect(button.querySelector('svg')!.dataset).toMatchObject({ icon: 'circle-question', prefix: 'far' });
	});

	it('takes its accessible name from a string tooltip, or from the label a rich tooltip comes with', () => {
		render(
			<>
				<TooltipButton tooltip="What this does" />
				<TooltipButton tooltip={<b>Rich</b>} label="Help" />
			</>,
		);
		expect(screen.getByRole('button', { name: 'What this does' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Help' })).toBeTruthy();
	});

	it('takes another glyph, which the vanilla component hardcodes', () => {
		render(<TooltipButton tooltip="Warning" icon="triangle-exclamation" iconStyle="solid" />);
		expect(screen.getByRole('button').querySelector('svg')!.dataset).toMatchObject({ icon: 'triangle-exclamation', prefix: 'fas' });
	});

	it('shows its tooltip on hover and nothing before', () => {
		render(<TooltipButton tooltip="What this does" />);
		expect(screen.queryByText('What this does')).toBeNull();

		fireEvent.mouseEnter(screen.getByRole('button'));
		expect(screen.getByText('What this does')).toBeTruthy();
	});

	it('gives each button its own tooltip', () => {
		render(
			<>
				<TooltipButton tooltip="First" />
				<TooltipButton tooltip="Second" />
			</>,
		);
		const [first, second] = screen.getAllByRole('button');
		expect(first.dataset.tooltipId).not.toBe(second.dataset.tooltipId);

		fireEvent.mouseEnter(second);
		expect(screen.getByText('Second')).toBeTruthy();
		expect(screen.queryByText('First')).toBeNull();
	});
});
